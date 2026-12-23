-- Preserve already-signed/published editions and their evidence. New drafts require both approvals.
alter table private.enl_policy_editions
 add column president_required boolean not null default false,
 add column president_id text,
 add column president_name text,
 add column president_requested_at timestamptz,
 add column president_requested_by text,
 add column president_issuer text,
 add column president_template_id text,
 add column president_verified_at timestamptz,
 add column president_delivery text check(president_delivery in ('sending','accepted','failed','unknown')),
 add column president_attempt int not null default 0,
 add column president_group_id text,
 add column president_signed_at timestamptz;
update private.enl_policy_editions set president_required=true where status='draft';
alter table private.enl_policy_editions alter column president_required set default true;
alter table private.enl_policy_editions
 add constraint policy_president_first check(not president_required or status='draft' or president_signed_at is not null),
 add constraint policy_president_request_proof check(president_requested_at is null or
  (president_id is not null and president_name is not null and president_requested_by is not null and
   president_template_id is not null and president_verified_at is not null)),
 add constraint policy_president_signed_request check(president_signed_at is null or president_requested_at is not null);
alter table private.enl_policy_editions_pdf
 add column president_proof jsonb,
 add column president_signed_at timestamptz,
 add constraint policy_president_doc_proof check((president_signed_at is null)=(president_proof is null)
  and (president_proof is null or (president_proof->>'hash' is not distinct from original_hash)));
-- The approval inbox must list only the current signer, never the future turn.
create or replace view private.enl_inbox_pending with (security_invoker=true) as
with accounts as (
 select 'hq:'||h.user_id actor_key,h.name recipient,h.role,h.position,null::text home,
   private.enl_talk_phone('hq:'||h.user_id,h.name,'site-hq',case when role='safety' then 'safety' when regexp_replace(position,'[[:space:]]','','g')='사장' then 'president' else 'executive' end) phone
 from public.enl_hq_users h where h.active and role in ('executive','safety') and coalesce(to_jsonb(h)->>'source','')<>'role-demonstration'
 union all
 select 'site:'||p.personnel_id::text,p.name,p.access_role,p.job_title,p.site_id,regexp_replace(coalesce(p.phone,''),'[^0-9]','','g')
 from public.enl_site_personnel p join public.enl_site_master s using(site_id)
 where p.active and s.active and p.access_role='field' and p.job_title in ('현장소장','서무') and coalesce(to_jsonb(p)->>'source','')<>'role-demonstration'
), sites as (
 select site_id,site_name from public.enl_site_master join private.enl_risk_folders using(site_id)
 where active and not deleted and site_id<>'site-hq'
), records as (
 select distinct on (site_id,kind,period,template_id) site_id,site_name,kind,period,template_id,revision,content->>'phase' phase,saved_at
 from private.enl_risk_records join sites using(site_id)
 order by site_id,kind,period,template_id,revision desc
), tasks as (
 select a.*, 'incident' module, 'i:'||j.id::text ref, j.queued_at at_time,
  s.site_name || ' · ' || left(coalesce(nullif(i.payload->>'eventType',''),'사고보고서'),50) title,
  jsonb_build_object('incident',j.incident,'stage',j.stage,'day',left(i.payload->>'occurredAt',10)) target
 from private.enl_talk_jobs j join accounts a on a.actor_key=j.actor_key and a.recipient=j.recipient
 join public.enl_incident_active i on i.incident_id=j.incident join public.enl_site_master s on s.site_id=i.site_id
 where s.active and j.state not in ('cancelled','waiting') and private.enl_talk_current(i.payload,j)
 and (a.home is null or i.site_id=a.home) and j.phone_hash=encode(sha256(convert_to(a.phone,'UTF8')),'hex')
 and private.enl_talk_phone(j.actor_key,j.recipient,i.site_id,j.stage)=a.phone
 and not exists(select 1 from private.enl_incident_approval_exclusions x where 'hq:'||x.user_id=j.actor_key)
 union all
 select a.*, 'policy', 'p:'||e.id::text||':'||d.kind,e.requested_at,
  e.policy_year||'년 '||case when d.kind='policy' then '안전보건 경영방침' else '안전보건 경영목표' end,
  jsonb_build_object('kind',d.kind,'edition',e.id)
 from private.enl_policy_editions e join private.enl_policy_editions_pdf d on d.edition=e.id
 join accounts a on a.actor_key='hq:'||e.signer_id and a.recipient=e.signer_name and a.role='executive' and a.position='대표이사'
 where e.status='requested' and d.signed_at is null and (not e.president_required or e.president_signed_at is not null)
  and e.policy_year=(select max(policy_year) from private.enl_policy_editions)
 union all
 select a.*, 'policy', 'p:'||e.id::text||':president:'||d.kind,e.president_requested_at,
  e.policy_year||'년 '||case when d.kind='policy' then '안전보건 경영방침' else '안전보건 경영목표' end||' · 1차 결재',
  jsonb_build_object('kind',d.kind,'edition',e.id)
 from private.enl_policy_editions e join private.enl_policy_editions_pdf d on d.edition=e.id
 join accounts a on a.actor_key='hq:'||e.president_id and a.recipient=e.president_name and a.role='executive' and a.position='사장'
 where e.president_required and e.status='draft' and e.president_requested_at is not null
 and e.president_signed_at is null and d.president_signed_at is null and e.policy_year=(select max(policy_year) from private.enl_policy_editions)
 union all
 select a.*, 'risk','r:'||r.revision,r.created_at,'본사 공통 · 실시규정 제'||r.revision||'판',
  jsonb_build_object('kind','rules','common',true)
 from private.enl_risk_rules r join accounts a on a.role='executive' and regexp_replace(a.position,'[[:space:]]','','g')='사장'
 where r.decision is null and r.revision=(select max(revision) from private.enl_risk_rules)
 union all
 select a.*, 'risk','a:'||r.revision||':'||s.site_id,coalesce(r.released_at,r.reviewed_at),s.site_name||' · 실시규정 제'||r.revision||'판',
  jsonb_build_object('kind','rules','site',s.site_id)
 from private.enl_risk_rules r cross join sites s join private.enl_rule_roster x on x.site_id=s.site_id
 join accounts a on a.actor_key='site:'||x.person_id and a.home=s.site_id and a.recipient=x.recipient and a.position='현장소장'
 where x.eligibility in ('ready','phone') and r.revision=(select max(revision) from private.enl_risk_rules where decision='approve')
 and not exists(select 1 from private.enl_risk_ack ack where ack.revision=r.revision and ack.site_id=s.site_id)
 union all
 select a.*,'risk',concat_ws(':','d',r.site_id,r.kind,r.period,r.template_id,r.revision),r.saved_at,
  r.site_name||' · '||case r.kind when 'initial' then '최초' when 'regular' then '정기' else '수시' end||' 위험성평가 · '||r.period,
  jsonb_build_object('kind',r.kind,'period',r.period,'site',r.site_id,'template',r.template_id)
 from records r join accounts a on (r.phase='chief' and a.home=r.site_id and a.position='현장소장')
 or (r.phase='review' and a.role='safety') or (r.phase='president' and a.role='executive' and regexp_replace(a.position,'[[:space:]]','','g')='사장')
)
select t.* from tasks t where exists(
 select 1 from private.enl_platform_catalog c cross join lateral jsonb_array_elements(c.modules) m
 where c.singleton and m->>'key'=t.module and m->>'state'='live' and (m->>'enabled')::boolean
 and (t.role='safety' or m->'roles' ? t.role)
) and exists(
 select 1 from private.enl_platform_catalog c cross join lateral jsonb_array_elements(c.services) m
 where c.singleton and m->>'key'='approvals' and m->>'state'='live' and (m->>'enabled')::boolean
 and (t.role='safety' or m->'roles' ? t.role)
);
revoke all on private.enl_inbox_pending from public,anon,authenticated;

