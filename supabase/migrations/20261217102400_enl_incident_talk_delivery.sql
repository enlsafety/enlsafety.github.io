-- Only one-time wake tickets enter the network queue. No contact or service credentials.
create table private.enl_talk_wake_keys (
 digest bytea primary key, expires_at timestamptz not null default now()+interval '90 seconds'
);
alter table private.enl_talk_wake_keys enable row level security;
revoke all on private.enl_talk_wake_keys from public,anon,authenticated;
create function private.enl_talk_wake() returns void language plpgsql set search_path='' as $$
declare ticket text;
begin
 if not exists(select 1 from private.enl_talk_jobs where state='queued') then return; end if;
 ticket:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 insert into private.enl_talk_wake_keys(digest) values(sha256(convert_to(ticket,'UTF8')));
 perform net.http_post(url:='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-incident-notify',
  headers:=jsonb_build_object('Content-Type','application/json','x-dispatch-key',ticket),
  body:='{}'::jsonb,timeout_milliseconds:=45000);
exception when others then
 -- A temporary network queue outage must not roll back a completed signature.
 raise warning 'Talk dispatch deferred until reconciliation';
end $$;
revoke all on function private.enl_talk_wake() from public,anon,authenticated;
select cron.schedule('enl-incident-talk-reconcile','* * * * *',$job$
 delete from private.enl_talk_wake_keys where expires_at<=now();
 update private.enl_talk_jobs set state='unknown' where state='sending' and attempted_at<now()-interval '3 minutes';
 update private.enl_talk_jobs set state='blocked' where state='queued' and queued_at<now()-interval '15 minutes';
 select private.enl_talk_wake();
$job$);
