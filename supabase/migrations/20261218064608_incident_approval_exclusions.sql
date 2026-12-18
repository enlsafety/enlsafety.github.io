-- Only affects new incident approval requests. Never change account roles or signed snapshots.
create table private.enl_incident_approval_exclusions(
 user_id text primary key references public.enl_hq_users(user_id),
 reason text not null check(length(btrim(reason)) between 1 and 500),
 created_at timestamptz not null default now()
);
alter table private.enl_incident_approval_exclusions enable row level security;
revoke all on private.enl_incident_approval_exclusions from public,anon,authenticated,service_role;
