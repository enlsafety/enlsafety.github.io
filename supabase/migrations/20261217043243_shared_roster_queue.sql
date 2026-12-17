-- Shared intake only. Workers receive a site account once their actual workplace is selected.
create table private.enl_shared_roster (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null unique,
  email text not null default '',
  updated_by_id text not null,
  updated_at timestamptz not null default now()
);
create unique index enl_shared_roster_name on private.enl_shared_roster(lower(btrim(name)));
alter table private.enl_shared_roster enable row level security;
revoke all on private.enl_shared_roster from public,anon,authenticated;
