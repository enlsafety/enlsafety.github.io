create table private.enl_signature_requests (
 id uuid primary key, site_id text not null, category text not null check(category in ('tbm','education','risk','opinion')),
 title text not null check(length(title) between 1 and 120),
 content text not null check(length(content) between 1 and 16000),
 digest text not null, author_role text not null check(author_role in ('field','safety')),
 author_id text not null, author_name text not null, created_at timestamptz not null default now()
);
create index enl_signature_site on private.enl_signature_requests(site_id,created_at desc);
create table private.enl_signature_recipients (
 request_id uuid references private.enl_signature_requests(id) not null,
 worker_id text not null, assigned_name text not null, signed_at timestamptz, signed_name text, signed_digest text,
 primary key(request_id,worker_id),
 check ((signed_at is null and signed_name is null and signed_digest is null) or
        (signed_at is not null and signed_name is not null and signed_digest is not null))
);
create index enl_signature_worker on private.enl_signature_recipients(worker_id);
alter table private.enl_signature_requests enable row level security;
alter table private.enl_signature_recipients enable row level security;
revoke all on private.enl_signature_requests,private.enl_signature_recipients from public,anon,authenticated;

create function private.enl_clear_worker_sessions() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.access_role='worker' then
  if tg_op='DELETE' or new.active is distinct from old.active or new.site_id is distinct from old.site_id
   or new.access_role is distinct from old.access_role or new.job_title is distinct from old.job_title then
   delete from private.enl_login_devices where account_key='worker:'||old.personnel_id::text;
  elsif new.pin_hash is distinct from old.pin_hash then
   delete from private.enl_device_sessions where account_key='worker:'||old.personnel_id::text;
   delete from private.enl_email_enrollment_attempts where account_key='worker:'||old.personnel_id::text;
  end if;
 end if;
 return null;
end $$;
revoke all on function private.enl_clear_worker_sessions() from public,anon,authenticated;
create trigger enl_clear_worker_sessions after update or delete on public.enl_site_personnel
 for each row execute function private.enl_clear_worker_sessions();
delete from private.enl_device_sessions s using public.enl_site_personnel p
 where s.account_key='site:'||p.personnel_id::text and p.access_role='worker';
