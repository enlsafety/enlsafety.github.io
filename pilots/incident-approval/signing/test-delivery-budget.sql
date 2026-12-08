-- Anonymous daily reservations survive case deletion and include uncertain delivery attempts.
create table enl_signature_pilot.test_delivery_budget (
  day date not null, channel text not null check(channel in ('email','kakao')),
  attempts integer not null check(attempts>0), primary key(day,channel)
);
alter table enl_signature_pilot.test_delivery_budget enable row level security;
revoke all on enl_signature_pilot.test_delivery_budget from public,anon,authenticated;
