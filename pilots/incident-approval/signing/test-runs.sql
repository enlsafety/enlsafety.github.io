-- Only cases explicitly started by a safety reviewer have an owner and a delivery route.
create table enl_solo_test.test_runs (
  case_id text primary key references enl_solo_test.cases(id) on delete cascade,
  owner_id text not null, email text, phone text,
  client_id uuid not null, unique (owner_id,client_id)
);
create table enl_solo_test.test_deliveries (
  id uuid primary key default gen_random_uuid(),
  case_id text not null references enl_solo_test.test_runs(case_id) on delete cascade,
  event_key text not null, kind text not null check(kind in ('sign','notice','result')),
  task text not null, request_id uuid references enl_solo_test.requests(id) on delete cascade,
  channel text not null check(channel in ('email','kakao')),
  state text not null default 'ready' check(state in ('ready','sending','sent','unconfirmed','superseded')),
  created_at timestamptz not null default now(), unique(case_id,event_key,channel)
);
alter table enl_solo_test.test_runs enable row level security;
alter table enl_solo_test.test_deliveries enable row level security;
revoke all on enl_solo_test.test_runs,enl_solo_test.test_deliveries from public,anon,authenticated;
