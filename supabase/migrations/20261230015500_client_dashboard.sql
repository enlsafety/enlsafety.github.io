-- Isolated client reporting. Nothing is granted through the public Data API.
create table private.enl_client_settings (
 site_id text primary key references public.enl_site_master(site_id),
 external_code text unique check (external_code ~ '^[A-Z0-9_-]{1,48}$'),
 enabled boolean not null default false,
 sections text[] not null, revision integer not null default 1,
 policy_copy text not null default '' check (length(policy_copy)<=300),
 policy_revision integer,
 updated_by text not null, updated_at timestamptz not null default now(),
 check (not enabled or external_code is not null)
);
create table private.enl_client_months (
 site_id text not null references private.enl_client_settings(site_id),
 period text not null check(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 stats jsonb not null, primary key(site_id,period)
);
create table private.enl_client_audit (
 id bigint generated always as identity primary key,
 site_id text not null, event text not null, actor_ref text not null,
 at timestamptz not null default now()
);
create index enl_client_audit_recent on private.enl_client_audit(site_id,at desc);
create table private.enl_client_grants (
 challenge_hash text primary key, site_id text not null references private.enl_client_settings(site_id),
 revision int not null, origin_session text not null, subject_ref text not null,
 request_id text unique not null, flow_hash text not null, expires_at timestamptz not null,
 token_hash text unique, revoked boolean not null default false
);
create index enl_client_grants_origin on private.enl_client_grants(origin_session);
create index enl_client_grants_subject on private.enl_client_grants(subject_ref);
alter table private.enl_client_settings enable row level security;
alter table private.enl_client_months enable row level security;
alter table private.enl_client_audit enable row level security;
alter table private.enl_client_grants enable row level security;
revoke all on private.enl_client_settings, private.enl_client_months, private.enl_client_audit, private.enl_client_grants from public, anon, authenticated;
