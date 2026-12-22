-- The safety manager confirmed this specific 37-report transfer batch.
-- Keep notice metadata separate from incident payloads and signed snapshots.
create table private.enl_preapproved_transfers (
  incident_id text primary key
);
revoke all on private.enl_preapproved_transfers from public, anon, authenticated;
alter table private.enl_preapproved_transfers enable row level security;

-- Only the confirmed production batch is seeded, never unrelated or future reports.
with candidates as (
  select incident_id from public.enl_incident_active
  where jsonb_typeof(payload->'pastReport')='object'
    and payload->>'safetyNote' like '기존에 작성된 과거 사고보고서를 앱으로 이관한 건입니다.%'
    and created_at < timestamptz '2026-12-22 00:00:00+09'
), confirmed as (
  select count(*)=37 and
    encode(sha256(convert_to(string_agg(incident_id,',' order by incident_id collate "C"),'UTF8')),'hex')
       = '127fb04c9ec118426b62a9c4498532379898ed2cd9726c64ae5484f5717ce0bd' as ok
  from candidates
)
insert into private.enl_preapproved_transfers(incident_id)
select incident_id from candidates where (select ok from confirmed);
