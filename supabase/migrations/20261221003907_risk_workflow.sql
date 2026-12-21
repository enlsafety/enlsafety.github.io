-- Expand the document key without changing existing records or grants.
alter table private.enl_risk_records
 drop constraint enl_risk_records_kind_check, drop constraint enl_risk_records_check,
 add constraint enl_risk_records_kind_check check(kind in ('initial','regular','event')),
 add constraint enl_risk_records_check check(
   (kind='initial' and period='initial') or (kind='regular' and period ~ '^[12][0-9]{3}$')
   or (kind='event' and period ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'));
create table private.enl_risk_rules (
 revision integer primary key check(revision>0), body jsonb not null,
 author text not null, created_at timestamptz not null default now(),
 decision text check(decision in ('approve','return')), reviewer text, reviewed_at timestamptz, note text
);
create table private.enl_risk_ack (
 site_id text not null references public.enl_site_master(site_id),
 revision integer not null references private.enl_risk_rules,
 actor text not null, actor_id text not null, detail text not null, confirmed_at timestamptz not null default now(),
 primary key(site_id,revision)
);
create table private.enl_risk_sign (
 request_id uuid primary key, site_id text not null, kind text not null, period text not null,
 template_id text not null, revision integer not null, purpose text not null,
 foreign key(site_id,kind,period,template_id,revision) references private.enl_risk_records
);
create index enl_risk_sign_lookup on private.enl_risk_sign(site_id,kind,period,template_id,revision,purpose);
create table private.enl_risk_notices (
 request_id uuid not null references private.enl_risk_sign, worker_id text not null,
 phone_hash text not null, state text not null default 'queued', queued_at timestamptz not null default now(),
 attempted_at timestamptz, group_id text, primary key(request_id,worker_id)
);
alter table private.enl_risk_rules enable row level security;
alter table private.enl_risk_ack enable row level security;
alter table private.enl_risk_sign enable row level security;
alter table private.enl_risk_notices enable row level security;
revoke all on private.enl_risk_rules, private.enl_risk_ack, private.enl_risk_sign, private.enl_risk_notices from public,anon,authenticated;
grant select,insert on private.enl_risk_rules,private.enl_risk_ack,private.enl_risk_sign,private.enl_risk_notices to service_role;
grant update(decision,reviewer,reviewed_at,note) on private.enl_risk_rules to service_role;
grant update(state,attempted_at,group_id) on private.enl_risk_notices to service_role;
-- Only explicitly confirmed risk deliveries use this separate wake path.
create function private.enl_risk_wake() returns void language plpgsql set search_path='' as $$
declare ticket text;
begin
 if not exists(select 1 from private.enl_risk_notices where state='queued') then return; end if;
 ticket:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 insert into private.enl_talk_wake_keys(digest) values(sha256(convert_to(ticket,'UTF8')));
 perform net.http_post(url:='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-incident-notify',
  headers:=jsonb_build_object('Content-Type','application/json','x-dispatch-key',ticket,'x-risk-delivery','1'),
  body:='{}'::jsonb,timeout_milliseconds:=45000);
end $$;
revoke all on function private.enl_risk_wake() from public,anon,authenticated;
grant execute on function private.enl_risk_wake() to service_role;
