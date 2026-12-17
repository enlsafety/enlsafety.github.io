-- The shared calendar and audit store only a full-day absence. Leave details stay private.
create table private.enl_schedule_leave (
  content_id uuid primary key references private.enl_hub_content(id),
  owner_id text not null,
  leave_type text not null check (leave_type in ('연차','오전 반차','오후 반차'))
);
alter table private.enl_schedule_leave enable row level security;
revoke all on private.enl_schedule_leave from public, anon, authenticated;
