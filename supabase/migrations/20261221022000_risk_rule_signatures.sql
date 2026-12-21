-- The latest approved common revision applies independently of notification and signature status.
alter table private.enl_risk_rules add column author_id text, add column reviewer_id text,
 add column document_hash text, add column approval_proof jsonb;
alter table private.enl_risk_ack add column proof jsonb;
create table private.enl_rule_notices(
 id uuid primary key default gen_random_uuid(), revision integer not null references private.enl_risk_rules,
 site_id text not null references public.enl_site_master(site_id), recipient_id text not null,
 recipient text not null, phone_hash text not null, attempt int not null check(attempt>0),
 state text not null default 'queued' check(state in ('queued','sending','cancelled','blocked','failed','accepted','unknown')),
 queued_at timestamptz not null default now(), attempted_at timestamptz, group_id text,
 unique(revision,site_id,attempt)
);
alter table private.enl_rule_notices enable row level security;
revoke all on private.enl_rule_notices from public,anon,authenticated;
grant select,insert,update(state,attempted_at,group_id) on private.enl_rule_notices to service_role;
grant update(reviewer_id,document_hash,approval_proof) on private.enl_risk_rules to service_role;
create view private.enl_rule_roster with (security_invoker=true) as
 select s.site_id,s.site_name,p.person_id,p.recipient,p.phone,
 case when f.deleted is not false then 'folder' when p.n=0 then 'missing' when p.n>1 then 'multiple'
 when not p.credential then 'account' when p.phone !~ '^010[0-9]{8}$' then 'phone' else 'ready' end as eligibility
 from public.enl_site_master s left join private.enl_risk_folders f using(site_id)
 cross join lateral (
  select count(*) n,min(personnel_id::text) person_id,min(name) recipient,
   min(regexp_replace(coalesce(phone,''),'[^0-9]','','g')) phone,
   bool_and(coalesce(pin_hash,'')<>'') credential
  from public.enl_site_personnel p where p.site_id=s.site_id and p.active and p.access_role='field' and p.job_title='현장소장' and coalesce(to_jsonb(p)->>'source','')<>'role-demonstration'
 ) p where s.active and s.site_id<>'site-hq';
revoke all on private.enl_rule_roster from public,anon,authenticated;
grant select on private.enl_rule_roster to service_role;
create function private.enl_rule_wake() returns void language plpgsql set search_path='' as $$
declare ticket text;
begin
 if not exists(select 1 from private.enl_rule_notices where state='queued' and queued_at>now()-interval '15 minutes') then return; end if;
 ticket:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 insert into private.enl_talk_wake_keys(digest) values(sha256(convert_to(ticket,'UTF8')));
 perform net.http_post(url:='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-incident-notify',
  headers:=jsonb_build_object('Content-Type','application/json','x-dispatch-key',ticket,'x-rule-delivery','1'),
  body:='{}'::jsonb,timeout_milliseconds:=45000);
end $$;
revoke all on function private.enl_rule_wake() from public,anon,authenticated;
grant execute on function private.enl_rule_wake() to service_role;
