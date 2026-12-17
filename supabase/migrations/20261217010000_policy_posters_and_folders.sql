-- Source PDFs are provisioned privately, never shipped in the public Pages bundle.
create table private.enl_policy_posters (
  document_kind text primary key check (document_kind in ('policy','objectives')),
  pdf bytea not null check (octet_length(pdf) between 5 and 5242880 and substring(pdf from 1 for 5)=decode('255044462d','hex')),
  changed_at timestamptz not null default now()
);
-- A missing override keeps the existing site and its inherited display name.
create table private.enl_policy_folders (
  site_id text primary key references public.enl_site_master(site_id) on delete cascade,
  display_name text check (length(btrim(display_name)) between 1 and 72),
  deleted boolean not null default false,
  revision integer not null default 1 check (revision > 0)
);
alter table private.enl_policy_posters enable row level security;
alter table private.enl_policy_folders enable row level security;
revoke all on private.enl_policy_posters, private.enl_policy_folders from public, anon, authenticated;
