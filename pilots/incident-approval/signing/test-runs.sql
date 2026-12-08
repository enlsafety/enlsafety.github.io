-- Only cases explicitly started by a safety reviewer have an owner and a delivery route.
create table enl_signature_pilot.test_runs (
  case_id text primary key references enl_signature_pilot.cases(id) on delete cascade,
  owner_id text not null, email text, phone text,
  client_id uuid not null, unique (owner_id,client_id)
);
create table enl_signature_pilot.test_deliveries (
  id uuid primary key default gen_random_uuid(),
  case_id text not null references enl_signature_pilot.test_runs(case_id) on delete cascade,
  event_key text not null, kind text not null check(kind in ('sign','notice','result')),
  task text not null, request_id uuid references enl_signature_pilot.requests(id) on delete cascade,
  channel text not null check(channel in ('email','kakao')),
  state text not null default 'ready' check(state in ('ready','sending','sent','unconfirmed','superseded')),
  created_at timestamptz not null default now(), unique(case_id,event_key,channel)
);
alter table enl_signature_pilot.test_runs enable row level security;
alter table enl_signature_pilot.test_deliveries enable row level security;
revoke all on enl_signature_pilot.test_runs,enl_signature_pilot.test_deliveries from public,anon,authenticated;
