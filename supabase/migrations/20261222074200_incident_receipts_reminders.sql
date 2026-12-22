-- Final ATA delivery is distinct from initial provider acceptance and from app reads.
alter table private.enl_talk_jobs add column receipt_code text, add column receipt_at timestamptz,
 add column receipt_requested_at timestamptz;
create function private.enl_talk_receipt(job uuid) returns bigint language plpgsql set search_path='' as $$
declare ticket text; request_id bigint;
begin
 update private.enl_talk_jobs set receipt_requested_at=clock_timestamp()
 where id=job and state='accepted' and group_id is not null and receipt_code is distinct from '4000'
 and (receipt_requested_at is null or receipt_requested_at<now()-interval '60 seconds');
 if not found then return null;end if;
 ticket:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 insert into private.enl_talk_wake_keys(digest) values(sha256(convert_to('receipt:'||job::text||':'||ticket,'UTF8')));
 select net.http_post(url:='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-incident-notify',
  headers:=jsonb_build_object('Content-Type','application/json','x-receipt-key',ticket,'x-receipt-job',job::text),
  body:='{}'::jsonb,timeout_milliseconds:=25000) into request_id;
 return request_id;
end $$;
revoke all on function private.enl_talk_receipt(uuid) from public,anon,authenticated;

-- Reminders never replace an approval, a link, or the original provider receipt.
create table private.enl_talk_reminders(
 id uuid primary key default gen_random_uuid(),job uuid not null references private.enl_talk_jobs(id) on delete cascade,
 requested_by text not null,requested_at timestamptz not null default now(),
 state text not null check(state in ('sending','accepted','failed','unknown','cancelled')),group_id text
);
create index enl_talk_reminder_job on private.enl_talk_reminders(job,requested_at desc);
alter table private.enl_talk_reminders enable row level security;
revoke all on private.enl_talk_reminders from public,anon,authenticated;
