import {sections,project,periods,check,validate} from './model.mjs'
import '../../incident-damage.js'
export const empty={sections,enabled:false,revision:0,policy_copy:'',external_code:null}
export async function audit(tx,id,event,ref){
 await tx`insert into private.enl_client_audit(site_id,event,actor_ref) values(${id},${event},${ref})`
}
export async function activeSite(tx,id){
 const [site]=await tx`select site_id,site_name from public.enl_site_master where site_id=${id} and site_id not in ('site-hq','s33') and active is true for share`
 check(site,'site_closed',403)
 return site
}
export async function policyFor(tx,id,now){
 const [row]=await tx`select p.policy_year as year,p.revision,p.effective_date::text as effective,
 (select review_state from private.enl_policy_evidence where site_id=${id} and settings_revision=p.revision and document_kind='objectives' order by id desc limit 1)='approved' as goals
 from private.enl_policy_settings p where p.effective_date<=${now}::date
 and not exists(select from private.enl_policy_folders where site_id=${id} and deleted)
 and (select review_state from private.enl_policy_evidence where site_id=${id} and settings_revision=p.revision and document_kind='policy' order by id desc limit 1)='approved' limit 1`
 return row
}
export async function report(tx,site,c,now){
 const id=site.site_id,year=now.slice(0,4),half=year+(Number(now.slice(5,7))<=6?'-1':'-2')
 const docs={risks:[]},has=k=>c.sections.includes(k)
 if(has('organization')){
  const [org]=await tx`select period,length(trim(chart->>'lead'))>0 as lead,length(trim(chart->>'supervisor'))>0 as supervisor,
   (select count(*)::int from jsonb_array_elements(chart->'teams') t where trim(t->>'name')<>'' and (coalesce((t->>'regular')::int,0)+coalesce((t->>'daily')::int,0))>0) as teams
   from private.enl_org_charts where site_id=${id} and deleted_at is null and period=${half} and review_event='approve'
   and revision=(select max(revision) from private.enl_org_charts where site_id=${id})
   and exists(select from private.enl_org_folders where site_id=${id} and deleted is false)`
  docs.org=org
 }
 if(has('policy'))docs.policy=await policyFor(tx,id,now)
 if(has('risk')){
  const [ack]=await tx`select 1 from private.enl_risk_ack where site_id=${id} and revision=(select max(revision) from private.enl_risk_rules where decision='approve') and not exists(select from private.enl_risk_folders where site_id=${id} and deleted)`
  docs.ack=!!ack
  docs.risks=await tx`with latest as (select distinct on(kind,period,template_id) kind,period,state,content,approved_period
   from private.enl_risk_records where site_id=${id} and kind in ('initial','regular','event')
   and not exists(select from private.enl_risk_folders where site_id=${id} and deleted)
   order by kind,period,template_id,revision desc)
   select kind,(select count(*)::int from jsonb_array_elements(content->'rows') r where r->>'excluded'='false' and r->>'level' in ('상','중','하')) hazards
   from latest where state='completed' and (content->>'phase'='final' or approved_period=${half})
   and left(content->>'assessmentDate',4)=${year} and content->>'assessmentDate'<=${now}`
 }
 const rows=has('incident')||has('corrective')?await tx`select payload->>'occurredAt' as "occurredAt",payload->>'category' as category,
 jsonb_build_object('damageParty',payload#>>'{reportDetails,damageParty}','injuredName',coalesce(nullif(payload#>>'{reportDetails,injuredName}',''),payload->>'injuredName'),'job',coalesce(nullif(payload#>>'{reportDetails,job}',''),payload->>'job'),'damagedItem',coalesce(nullif(payload#>>'{reportDetails,damagedItem}',''),payload->>'damagedItem')) as "reportDetails",
 payload#>>'{corrective,status}' as "actionStatus",payload#>>'{corrective,dueDate}' as due
 from public.enl_incident_active where site_id=${id} and payload->>'status' in ('approved','closed')`:[]
 const stats=await tx`select period,stats from private.enl_client_months where site_id=${id} and period>=${periods(now)[0]}`
 return project(site,c,stats,rows,docs,now,globalThis.ENLDamage.bucket)
}
export async function admin(tx,b,now,bridgeReady){
 const actor=b.actor.id
 if(b.action==='list'){
  const sites=await tx`select s.site_id as id,s.site_name as name,s.active is true as active,coalesce(c.enabled,false) as enabled,c.external_code as code,
  c.updated_at as updated,(select max(at) from private.enl_client_audit a where a.site_id=s.site_id and a.event='view') as visited
  from public.enl_site_master s left join private.enl_client_settings c using(site_id)
  where s.site_id not in ('site-hq','s33') order by (s.active is true) desc,s.site_name,s.site_id`
  return {sites,bridgeReady,periods:periods(now),now}
 }
 const id=b.site
 check(typeof id==='string'&&id.length>0&&id.length<=160)
 if(b.action==='audit'){
  const logs=await tx`select event,at from private.enl_client_audit where site_id=${id} order by at desc,id desc limit 50`
  return {logs}
 }
 const site=await activeSite(tx,id)
 if(b.action==='save')await tx`select pg_advisory_xact_lock(hashtextextended(${id},481315))`
 const [c=empty]=await tx`select * from private.enl_client_settings where site_id=${id} for share`
 if(b.action==='preview'){
  const result=await report(tx,site,c,now)
  await audit(tx,id,'preview',actor)
  return {result}
 }
 check(['settings','save'].includes(b.action))
 const policy=await policyFor(tx,id,now)
 if(b.action==='save'){
  const d=validate(b.input,now)
  check(periods(now).includes(d.period),'invalid_period')
  check(c.revision===d.revision,'changed',409)
  check(!d.copy||(policy&&b.input.policyRevision===policy.revision),'policy_changed',409)
  const revision=d.revision+1,policyRevision=d.copy?policy.revision:null
  await tx`insert into private.enl_client_settings(site_id,external_code,enabled,sections,revision,policy_copy,policy_revision,updated_by)
   values(${id},${d.code},${d.enabled},${tx.array(d.sections)}::text[],${revision},${d.copy},${policyRevision},${actor})
   on conflict(site_id) do update set external_code=excluded.external_code,enabled=excluded.enabled,sections=excluded.sections,revision=excluded.revision,
   policy_copy=excluded.policy_copy,policy_revision=excluded.policy_revision,updated_by=excluded.updated_by,updated_at=now()`
  await tx`insert into private.enl_client_months(site_id,period,stats) values(${id},${d.period},${tx.json(d.stats)}) on conflict(site_id,period) do update set stats=excluded.stats`
  await tx`update private.enl_client_grants set revoked=true where site_id=${id} and not revoked`
  await audit(tx,id,d.enabled?'ready':'saved',actor)
  return {revision}
 }
 const monthly=await tx`select period,stats from private.enl_client_months where site_id=${id} and period>=${periods(now)[0]}`
 return {config:{code:c.external_code||'',enabled:c.enabled,sections:c.sections,revision:c.revision,
  copy:policy&&c.policy_revision===policy.revision?c.policy_copy:'',policyRevision:policy?.revision??null},monthly}
}
