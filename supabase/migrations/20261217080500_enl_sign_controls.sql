-- Session-only access through the passkey edge. Never expose the signed originals through the public API.
create table private.enl_sign_consent(
 id uuid primary key default gen_random_uuid(), account_key text not null unique, person text not null, affiliation text not null,
 version text not null, signed_on date not null, scan text not null check(length(scan) between 100 and 1250000),
 fingerprint text not null, collector text not null, collector_name text not null, received_at timestamptz not null default now()
);
create table private.enl_sign_recovery(
 id uuid primary key default gen_random_uuid(), account_key text not null, person text not null, affiliation text not null,
 prior text not null, operation text not null check(operation in ('replace','remove')), requester text not null, requested_by text not null,
 requested_at timestamptz not null default now(), expires timestamptz not null default now()+interval '24 hours',
 reviewer text, reviewed_by text, reviewed_at timestamptz, approved boolean, used_at timestamptz,
 check (reviewer is null or (reviewer<>requester and reviewer<>account_key))
);
create index enl_sign_recovery_key on private.enl_sign_recovery(account_key,requested_at desc);
alter table private.enl_pk_codes add column recovery_id uuid references private.enl_sign_recovery(id);
alter table private.enl_sign_consent enable row level security;
alter table private.enl_sign_recovery enable row level security;
revoke all on private.enl_sign_consent,private.enl_sign_recovery from public,anon,authenticated;
alter table private.enl_pk_receipts add column signed_source text, add column signer text, add column consent_id uuid references private.enl_sign_consent(id);
create index enl_pk_signed on private.enl_pk_receipts(consumed_at desc) where consumed_at is not null;

create or replace function private.enl_pk_consume(k text,session_digest text,ticket text,details jsonb)
returns text language plpgsql set search_path='' as $$
declare c text; saved text; consent uuid; source_text text; signer_name text;
begin
 select id into c from private.enl_passkeys where account_key=k and revoked_at is null for share;
 if c is null then return 'deny'; end if;
 select id,person into consent,signer_name from private.enl_sign_consent where account_key=k;
 if consent is null then return 'deny'; end if;
 if details->>'type'='worker' and k like 'worker:%' then
  select jsonb_build_object('id',id,'site',site_id,'category',category,'title',title,'content',content,'author',author_name,'created',created_at)::text
  into source_text from private.enl_signature_requests where id::text=details->>'id' and digest=details->>'digest';
 elsif details->>'type'='executive' and k like 'hq:%' then
  select payload::jsonb::text into source_text from public.enl_incident_active where incident_id=details->>'id';
  if encode(sha256(convert_to(source_text,'UTF8')),'hex') is distinct from details->>'digest' then return 'deny'; end if;
 else return 'deny'; end if;
 if source_text is null then return 'deny'; end if;
 update private.enl_pk_receipts set consumed_at=clock_timestamp(), signed_source=source_text, signer=signer_name,consent_id=consent
 where id=ticket and cred=c and account_key=k and session_hash=session_digest and binding=details
 and consumed_at is null and verified_at>clock_timestamp()-interval '90 seconds'
 and exists(select 1 from private.enl_device_sessions s where s.token_hash=session_digest and s.account_key=k and s.expires_at>clock_timestamp())
 returning id into saved;
 return coalesce(saved,'deny');
end $$;
