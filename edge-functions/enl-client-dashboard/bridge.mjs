// Server to server only. The future same-origin customer gateway owns browser cookies.
// The course system must supply a live, authenticated membership check. No default enablement.
import {check} from './model.mjs'
import {activeSite,report,audit} from './report.mjs'
export const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('')
export const digest=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))
const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
const good=v=>typeof v==='string'&&/^[A-Za-z0-9:_-]{1,128}$/.test(v)
export const ready=env=>env('ENL_CLIENT_LIVE')==='yes'&&[env('ENL_COURSE_KEY'),env('ENL_DASHBOARD_GATEWAY_KEY'),env('ENL_MEMBERSHIP_KEY')].every(k=>k&&k.length>=40)&&new Set([env('ENL_COURSE_KEY'),env('ENL_DASHBOARD_GATEWAY_KEY'),env('ENL_MEMBERSHIP_KEY')]).size===3&&/^https:\/\//.test(env('ENL_MEMBERSHIP_URL')||'')
export async function bridge(tx,b,now,env){
 const act=b.action
 const session=good(b.session_ref)?await digest(b.session_ref):null
 const subject=good(b.user_ref)?await digest(b.user_ref):null
 if(act==='revoke'){
  check(subject||session)
  const rows=subject?await tx`update private.enl_client_grants set revoked=true where subject_ref=${subject} and not revoked returning site_id`:await tx`update private.enl_client_grants set revoked=true where origin_session=${session} and not revoked returning site_id`
  for(const id of new Set(rows.map(x=>x.site_id)))await audit(tx,id,'revoke',subject||session)
  return {}
 }
 const verify=async(g,siteCode)=>{
  const resp=await fetch(env('ENL_MEMBERSHIP_URL'),{method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),headers:{'content-type':'application/json','authorization':'Bearer '+env('ENL_MEMBERSHIP_KEY')},body:JSON.stringify({subject_hash:g.subject_ref,session_hash:g.origin_session})})
  check(resp.ok,'unavailable',503)
  const v=await resp.json()
  check(v.active===true&&v.role==='client_executive'&&v.site_code===siteCode&&v.subject_hash===g.subject_ref&&v.session_hash===g.origin_session,'denied',403)
 }
 if(act==='issue'){
  check(subject&&session&&good(b.site_code)&&b.role==='client_executive'&&good(b.request_id)&&good(b.flow_id)&&b.flow_id.length>=32&&Math.abs(Date.now()-Date.parse(b.issued_at))<60000)
  const [s]=await tx`select site_id,revision from private.enl_client_settings where external_code=${b.site_code} and enabled for share`
  check(s,'denied',403);await activeSite(tx,s.site_id)
  await verify({subject_ref:subject,origin_session:session},b.site_code)
  const [limit]=await tx`select count(*)::int n from private.enl_client_audit where actor_ref=${subject} and event='issue' and at>now()-interval '1 minute'`
  check(limit.n<10,'limited',429)
  const code=token()
  await tx`delete from private.enl_client_grants where expires_at<now()-interval '1 day'`
  const [g]=await tx`insert into private.enl_client_grants(challenge_hash,site_id,revision,origin_session,subject_ref,request_id,flow_hash,expires_at)
  values(${await digest(code)},${s.site_id},${s.revision},${session},${subject},${b.request_id},${await digest(b.flow_id)},now()+interval '60 seconds')
  on conflict do nothing returning expires_at`
  check(g,'duplicate',409);await audit(tx,s.site_id,'issue',subject)
  return {code,expires_at:g.expires_at}
 }
 const exchange=act==='exchange'
 check(exchange||act==='summary')
 const raw=exchange?b.code:b.token
 check(typeof raw==='string'&&/^[0-9a-f]{64}$/.test(raw),'denied',403)
 const hash=await digest(raw)
 const [g]=await tx`select g.*,s.external_code from private.enl_client_grants g join private.enl_client_settings s using(site_id)
  where s.enabled and g.revision=s.revision and not g.revoked and g.expires_at>clock_timestamp()
  and ${exchange?tx`g.challenge_hash=${hash} and g.token_hash is null`:tx`g.token_hash=${hash}`} for update of g for share of s`
 check(g,'denied',403)
 const site=await activeSite(tx,g.site_id)
 if(exchange)check(good(b.flow_id)&&await digest(b.flow_id)===g.flow_hash,'denied',403)
 await verify(g,g.external_code)
 if(exchange){
  const value=token()
  const [used]=await tx`update private.enl_client_grants set token_hash=${await digest(value)},expires_at=now()+interval '15 minutes' where challenge_hash=${hash} and token_hash is null and not revoked and expires_at>clock_timestamp() returning expires_at`
  check(used,'denied',403)
  await audit(tx,g.site_id,'exchange',g.subject_ref)
  return {token:value,expires_at:used.expires_at}
 }
 check(Date.parse(g.expires_at)>Date.now(),'denied',403)
 const [cfg]=await tx`select * from private.enl_client_settings where site_id=${site.site_id}`
 const result=await report(tx,site,cfg,now)
 await audit(tx,g.site_id,'view',g.subject_ref)
 return {result}
}
