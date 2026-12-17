-- Only the server can read enrollment state and verify signature receipts.
create table private.enl_passkeys(
 id text primary key, account_key text not null, handle text not null unique, pub text not null,
 counter bigint not null, unlock text, created_at timestamptz not null default now(),
 last_used timestamptz, revoked_at timestamptz
);
create unique index enl_pk_one_active on private.enl_passkeys(account_key) where revoked_at is null;
create table private.enl_pk_codes(
 account_key text primary key, issuer text not null, session_hash text, digest text not null,
 salt text not null, failures int not null default 0, expires timestamptz not null,
 sent timestamptz not null default now(), window_start timestamptz not null default now(), sends int not null default 1
);
create table private.enl_pk_challenges(
 nonce text primary key, purpose text not null, account_key text, session_hash text,
 challenge text not null, data jsonb not null, expires timestamptz not null default now()+interval '3 minutes'
);
create index enl_pk_expiry on private.enl_pk_challenges(expires);
create table private.enl_pk_events(
 event_id uuid primary key default gen_random_uuid(), account_key text not null, event text not null,
 issuer text, cred text, created_at timestamptz not null default now()
);
create table private.enl_pk_receipts(
 id text primary key, account_key text not null, cred text not null references private.enl_passkeys(id),
 session_hash text not null, binding jsonb not null, evidence jsonb not null,
 verified_at timestamptz not null default now(), consumed_at timestamptz
);
create index enl_pk_unused on private.enl_pk_receipts(verified_at) where consumed_at is null;
alter table private.enl_passkeys enable row level security;
alter table private.enl_pk_codes enable row level security;
alter table private.enl_pk_challenges enable row level security;
alter table private.enl_pk_events enable row level security;
alter table private.enl_pk_receipts enable row level security;
revoke all on private.enl_passkeys,private.enl_pk_codes,private.enl_pk_challenges,private.enl_pk_events,private.enl_pk_receipts from public,anon,authenticated;

-- A receipt must match this actor, active session and exact reviewed document.
-- Consumed in the same transaction as the decision.
create function private.enl_pk_consume(k text, session_digest text, ticket text, details jsonb)
returns text language plpgsql set search_path='' as $$
declare c text; saved text;
begin
 select id into c from private.enl_passkeys where account_key=k and revoked_at is null for share;
 if c is null then return case when coalesce(ticket,'')='' then 'legacy' else 'deny' end; end if;
 update private.enl_pk_receipts set consumed_at=clock_timestamp()
 where id=ticket and cred=c and account_key=k and session_hash=session_digest and binding=details
 and consumed_at is null and verified_at>clock_timestamp()-interval '90 seconds'
 and exists(select 1 from private.enl_device_sessions s where s.token_hash=session_digest and s.account_key=k and s.expires_at>clock_timestamp())
 returning id into saved;
 return coalesce(saved,'deny');
end $$;
revoke all on function private.enl_pk_consume(text,text,text,jsonb) from public,anon,authenticated;

-- Do not resurrect a credential after reactivation, a role change or a staff password reset.
create function private.enl_pk_invalidate() returns trigger language plpgsql security definer set search_path='' as $$
declare k text;
begin
 if tg_table_name='enl_hq_users' then
  k:='hq:'||old.user_id;
  if tg_op='UPDATE' and new.active is not distinct from old.active and new.role is not distinct from old.role
     and new.password_hash is not distinct from old.password_hash and new.email is not distinct from old.email then return null; end if;
 else
  k:=(case when old.access_role='worker' then 'worker:' else 'site:' end)||old.personnel_id::text;
  if tg_op='UPDATE' and new.active is not distinct from old.active and new.access_role is not distinct from old.access_role
     and new.site_id is not distinct from old.site_id and new.job_title is not distinct from old.job_title
     and (old.access_role='worker' or (new.email is not distinct from old.email and new.pin_hash is not distinct from old.pin_hash)) then return null; end if;
 end if;
 update private.enl_passkeys set revoked_at=now(),unlock=null where account_key=k and revoked_at is null;
 delete from private.enl_pk_codes where account_key=k or issuer=k;
 delete from private.enl_pk_challenges where account_key=k or data->>'issuer'=k;
 return null;
end $$;
revoke all on function private.enl_pk_invalidate() from public,anon,authenticated;
create trigger enl_pk_account after update or delete on public.enl_hq_users for each row execute function private.enl_pk_invalidate();
create trigger enl_pk_person after update or delete on public.enl_site_personnel for each row execute function private.enl_pk_invalidate();
