import {createBriefHandler} from './briefs.ts';
import postgres from 'npm:postgres@3.4.5';
const env=(name:string)=>Deno.env.get(name)||'';
const encoder=new TextEncoder();
const hash=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
async function solapi(path:string,body?:unknown){
 const date=new Date().toISOString(),salt=crypto.randomUUID();
 const key=await crypto.subtle.importKey('raw',encoder.encode(env('SOLAPI_API_SECRET')),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(date+salt))),b=>b.toString(16).padStart(2,'0')).join('');
 const r=await fetch('https://api.solapi.com'+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
 headers:{Authorization:'HMAC-SHA256 apiKey='+env('SOLAPI_API_KEY')+', date='+date+', salt='+salt+', signature='+sig,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 if(!r.ok)throw Error('provider_http_'+r.status);return r.json();
}
const signedUrls=['https://safety.enlife.co.kr/?sign=#{서명토큰}'];
const vars={SIGN:['성명','사업장명','서명대상','실시일','요청자','서명토큰']};
async function template(kind:'SIGN'){
 const id=env('SOLAPI_TEMPLATE_'+kind);
 if(!id||!env('SOLAPI_API_KEY')||!env('SOLAPI_API_SECRET')||!env('SOLAPI_PFID'))return {state:'MISSING_CONFIG',usable:false,variables:[]};
 try{
  const t=await solapi('/kakao/v2/templates/'+encodeURIComponent(id));
  const keys=[...new Set((JSON.stringify([t.content,t.buttons,t.emphasizeTitle,t.emphasizeSubtitle,t.header]).match(/#\{[^}]+\}/g)||[]).map(k=>k.slice(2,-1)))];
  const urls=(t.buttons||[]).flatMap((b:any)=>[b.linkMo,b.linkPc].filter(Boolean));
  const allowed=signedUrls;
  const matches=t.templateId===id&&t.channelId===env('SOLAPI_PFID')&&!t.isHidden&&!t.isDeleted&&urls.length>0&&urls.every((u:string)=>allowed.includes(u))&&keys.every(k=>vars[kind].includes(k))&&keys.includes('성명')&&(kind!=='SIGN'||['사업장명','실시일','요청자','서명토큰'].every(k=>keys.includes(k)));
  return {state:['APPROVED','PENDING','INSPECTING','REJECTED'].includes(t.status)?t.status:'UNKNOWN',usable:t.status==='APPROVED'&&matches,linkAndFieldsMatch:matches,variables:keys.filter(k=>vars[kind].includes(k))};
 }catch(e){return {state:String(e.message).match(/^provider_http_\d+$/)?.[0]||'LOOKUP_FAILED',usable:false,variables:[]};}
}
const phaseNames:Record<string,string>={author:'작성',chief:'확인',both:'작성 및 확인',safety:'검토',executive:'경영진 승인',president:'사장 최종 승인'};
async function dispatch(pool:any,spec:any){
 // Commit the claim before any paid request. An interrupted submission is never automatically replayed.
 const jobs=await pool.begin(async(t:any)=>{
  const pending=await t`select j.id,j.incident,j.stage,j.actor_key,j.recipient,j.token,j.phone_hash,
    i.payload->>'occurredAt' as day,i.payload#>>'{officialRecord,signRequest,requestedByName}' as issuer,
    m.site_name,private.enl_talk_current(i.payload,j) as eligible,
    private.enl_talk_phone(j.actor_key,j.recipient,i.site_id,j.stage) as phone
    from private.enl_talk_jobs j join public.enl_incident_active i on i.incident_id=j.incident
    join public.enl_site_master m on m.site_id=i.site_id and m.active
    where j.state='queued' order by j.queued_at limit 16 for update of j skip locked`;
  const sending=[];
  for(const j of pending){
   const state=!j.eligible?'cancelled':!spec.usable?'blocked':!j.phone||await hash(j.phone)!==j.phone_hash?'invalid':'sending';
   await t`update private.enl_talk_jobs set state=${state},attempted_at=case when ${state}::text='sending' then clock_timestamp() else null end where id=${j.id}`;
   if(state==='sending')sending.push(j);
  }
  return sending;
 });
 await Promise.all(jobs.map(async(j:any)=>{
  const vals:Record<string,string>={'성명':j.recipient,'사업장명':j.site_name,'서명대상':'사고보고 결재 · '+phaseNames[j.stage],
    '실시일':/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d\d:\d\d)$/.test(j.day)&&Number.isFinite(Date.parse(j.day))?new Date(Date.parse(j.day)+32400000).toISOString().slice(0,10):String(j.day).slice(0,10),'요청자':j.issuer,'서명토큰':'inc_'+j.token};
  const variables=Object.fromEntries(spec.variables.map((k:string)=>['#{'+k+'}',vals[k]]));
  let result='unknown',group=null;
  try{
   const res=await solapi('/messages/v4/send-many/detail',{messages:[{type:'ATA',to:j.phone,
     kakaoOptions:{pfId:env('SOLAPI_PFID'),templateId:env('SOLAPI_TEMPLATE_SIGN'),disableSms:true,variables}}]});
   group=res.groupInfo?.groupId||null;
   if(res.failedMessageList?.length)result='failed';
   else if(group&&Array.isArray(res.failedMessageList))result='accepted';
  }catch(e){if(/^provider_http_4(00|01|03|04|22)$/.test(e.message))result='failed'}
  await pool`update private.enl_talk_jobs set state=${result},group_id=${group} where id=${j.id} and state='sending'`;
 }));
 return jobs.length;
}
async function dispatchRisk(pool:any,spec:any){
 const jobs=await pool.begin(async(t:any)=>{
  const rows=await t`select j.request_id,j.worker_id,j.phone_hash,l.purpose,r.author_name issuer,
    a.assigned_name recipient,m.site_name,regexp_replace(coalesce(p.phone,''),'[^0-9]','','g') phone,
    d.content#>>'{flow,start}' as day, (a.signed_at is null and p.active and p.access_role='worker' and p.site_id=l.site_id and p.name=a.assigned_name and m.active) eligible
    from private.enl_risk_notices j join private.enl_risk_sign l using(request_id)
    join private.enl_signature_requests r on r.id=j.request_id
    join private.enl_signature_recipients a on a.request_id=j.request_id and a.worker_id=j.worker_id
    join private.enl_risk_records d on (d.site_id,d.kind,d.period,d.template_id,d.revision)=(l.site_id,l.kind,l.period,l.template_id,l.revision)
    join public.enl_site_master m on m.site_id=l.site_id left join public.enl_site_personnel p on p.personnel_id::text=j.worker_id
    where j.state='queued' and j.queued_at>now()-interval '15 minutes' order by j.queued_at limit 16 for update of j skip locked`;
  const sending=[];
  for(const j of rows){
   const state=!j.eligible?'cancelled':!spec.usable?'blocked':!/^010[0-9]{8}$/.test(j.phone)||await hash(j.phone)!==j.phone_hash?'invalid':'sending';
   await t`update private.enl_risk_notices set state=${state},attempted_at=clock_timestamp() where request_id=${j.request_id} and worker_id=${j.worker_id}`;
   if(state==='sending')sending.push(j);
  }
  if(rows.length===16)await t`select private.enl_risk_wake()`;
  return sending;
 });
 const kinds:Record<string,string>={notice:'일정 확인',participate:'평가 참여',effect:'개선 효과 확인',result:'결과 공유',extra:'추가 결과 공유'};
 await Promise.all(jobs.map(async(j:any)=>{
  const vals:Record<string,string>={'성명':j.recipient,'사업장명':j.site_name,'서명대상':'위험성평가 · '+kinds[j.purpose],'실시일':j.day.slice(0,10),'요청자':j.issuer,'서명토큰':'risk_'+j.request_id};
  const variables=Object.fromEntries(spec.variables.map((k:string)=>['#{'+k+'}',vals[k]]));
  let result='unknown',group=null;
  try{
   const res=await solapi('/messages/v4/send-many/detail',{messages:[{type:'ATA',to:j.phone,kakaoOptions:{pfId:env('SOLAPI_PFID'),templateId:env('SOLAPI_TEMPLATE_SIGN'),disableSms:true,variables}}]});
   group=res.groupInfo?.groupId||null;
   if(res.failedMessageList?.length)result='failed';
   else if(group&&Array.isArray(res.failedMessageList))result='accepted';
  }catch(e){if(/^provider_http_4(00|01|03|04|22)$/.test(e.message))result='failed'}
  await pool`update private.enl_risk_notices set state=${result},group_id=${group} where request_id=${j.request_id} and worker_id=${j.worker_id} and state='sending'`;
 }));
 return jobs.length;
}
async function dispatchRules(pool:any,spec:any){
 const jobs=await pool.begin(async(t:any)=>{
  const rows=await t`select n.id,n.recipient,n.revision,s.site_name,s.phone,n.phone_hash,r.author issuer,
   to_char(r.reviewed_at at time zone 'Asia/Seoul','YYYY-MM-DD') as day,
   (s.eligibility='ready' and s.person_id=n.recipient_id and s.recipient=n.recipient
    and r.revision=(select max(revision) from private.enl_risk_rules where decision='approve')
    and not exists(select 1 from private.enl_risk_ack a where a.revision=n.revision and a.site_id=n.site_id)
    and not exists(select 1 from private.enl_rule_notices newer where newer.revision=n.revision and newer.site_id=n.site_id and newer.attempt>n.attempt)) eligible
   from private.enl_rule_notices n join private.enl_risk_rules r using(revision)
   left join private.enl_rule_roster s using(site_id)
   where n.state='queued' and n.queued_at>now()-interval '15 minutes'
   order by n.queued_at,n.id limit 12 for update of n skip locked`;
  const sending=[];
  for(const j of rows){
   const state=!j.eligible||await hash(j.phone)!==j.phone_hash?'cancelled':!spec.usable?'blocked':'sending';
   await t`update private.enl_rule_notices set state=${state},attempted_at=clock_timestamp() where id=${j.id}`;
   if(state==='sending')sending.push(j);
  }
  if(rows.length===12)await t`select private.enl_rule_wake()`;
  return sending;
 });
 await Promise.all(jobs.map(async(j:any)=>{
  const vals:Record<string,string>={'성명':j.recipient,'사업장명':j.site_name,'서명대상':'위험성평가 실시규정 제'+j.revision+'판 확인','실시일':j.day,'요청자':j.issuer,'서명토큰':'rule_'+j.id};
  const variables=Object.fromEntries(spec.variables.map((k:string)=>['#{'+k+'}',vals[k]]));
  let result='unknown',group=null;
  try{
   const res=await solapi('/messages/v4/send-many/detail',{messages:[{type:'ATA',to:j.phone,kakaoOptions:{pfId:env('SOLAPI_PFID'),templateId:env('SOLAPI_TEMPLATE_SIGN'),disableSms:true,variables}}]});
   group=res.groupInfo?.groupId||null;
   if(res.failedMessageList?.length)result='failed';
   else if(group&&Array.isArray(res.failedMessageList))result='accepted';
  }catch(e){if(/^provider_http_4(00|01|03|04|22)$/.test(e.message))result='failed'}
  await pool`update private.enl_rule_notices set state=${result},group_id=${group} where id=${j.id} and state='sending'`;
 }));
 return jobs.length;
}
// A receipt ticket is scoped to a single existing job. It cannot authorize a send.
async function lookupReceipt(pool:any,id:string){
 const [j]=await pool`select group_id,phone_hash from private.enl_talk_jobs where id=${id}::uuid and state='accepted'`;
 if(!/^G[A-Za-z0-9]{10,62}$/.test(j?.group_id||''))return {state:'unavailable'};
 const results=await solapi('/messages/v4/groups/'+encodeURIComponent(j.group_id)+'/messages');
 const messages:any[]=Object.values(results.messageList||{});
 const m=messages[0];
 if(messages.length!==1||m.groupId!==j.group_id||m.type!=='ATA'||m.replacement===true||
    await hash(String(m.to||'').replace(/[^0-9]/g,''))!==j.phone_hash)return {state:'unverified'};
 const code=String(m.statusCode||'');
 if(!/^[0-9]{4}$/.test(code))return {state:'unavailable'};
 const state=code==='4000'?'delivered':code==='2000'||code==='3000'||code==='1000'?'processing':
   ['FAILED','FAIL','REJECTED'].includes(m.status)||/^[2-4]/.test(code)?'failed':'unconfirmed';
 return {state,code};
}
// A reminder reuses the assigned link and expiry. It never advances the workflow.
async function dispatchReminder(db:any,id:string,spec:any){
 const [j]=await db`select j.token,j.recipient,j.stage,j.phone_hash,i.payload->>'occurredAt' as day,
  m.site_name, h.name issuer,private.enl_talk_phone(j.actor_key,j.recipient,i.site_id,j.stage) phone
  from private.enl_talk_reminders r join private.enl_talk_jobs j on j.id=r.job
  join public.enl_incident_active i on i.incident_id=j.incident
  join public.enl_site_master m on m.site_id=i.site_id and m.active
  join public.enl_hq_users h on h.user_id=r.requested_by and h.active and h.role='safety'
  where r.id=${id}::uuid and r.state='sending' and r.requested_at>clock_timestamp()-interval '3 minutes'
   and j.queued_at>clock_timestamp()-interval '7 days'+interval '10 minutes'
   and j.state='accepted' and j.receipt_code='4000' and private.enl_talk_current(i.payload,j)
   and j.actor_key<>'hq:'||h.user_id and not exists(select 1 from private.enl_incident_approval_exclusions x where 'hq:'||x.user_id=j.actor_key)`;
 let result='cancelled',group=null;
 if(spec.usable&&j?.phone&&await hash(j.phone)===j.phone_hash){
  const vals:Record<string,string>={'성명':j.recipient,'사업장명':j.site_name,'서명대상':'사고보고 결재 재안내 · '+phaseNames[j.stage],
   '실시일':/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(j.day)&&Number.isFinite(Date.parse(j.day))?new Date(Date.parse(j.day)+32400000).toISOString().slice(0,10):String(j.day).slice(0,10),
   '요청자':j.issuer,'서명토큰':'inc_'+j.token};
  const variables=Object.fromEntries(spec.variables.map((key:string)=>['#{'+key+'}',vals[key]]));
  result='unknown';
  try{
   const res=await solapi('/messages/v4/send-many/detail',{messages:[{type:'ATA',to:j.phone,
    kakaoOptions:{pfId:env('SOLAPI_PFID'),templateId:env('SOLAPI_TEMPLATE_SIGN'),disableSms:true,variables}}]});
   group=res.groupInfo?.groupId||null;
   if(res.failedMessageList?.length)result='failed';
   else if(group&&Array.isArray(res.failedMessageList))result='accepted';
  }catch(e){if(/^provider_http_4(00|01|03|04|22)$/.test(e.message))result='failed'}
 }
 await db`update private.enl_talk_reminders set state=${result},group_id=${group} where id=${id}::uuid and state='sending'`;
 return {state:result};
}
let briefs:ReturnType<typeof createBriefHandler>;
Deno.serve(async(req:Request)=>{
 if(/\/briefs(?:\/health)?$/.test(new URL(req.url).pathname)){
  briefs??=createBriefHandler(postgres,solapi,hash,env);
  return briefs(req);
 }
 const out=(data:any,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(req.method!=='POST')return out({},405);
 if(req.headers.has('x-receipt-key')){
  const ticket=req.headers.get('x-receipt-key')||'',id=req.headers.get('x-receipt-job')||'';
  if(!/^[a-f0-9]{64}$/.test(ticket)||!/^[a-f0-9-]{36}$/.test(id))return out({},403);
  const db=postgres(env('SUPABASE_DB_URL'),{prepare:false,max:1,connect_timeout:5,idle_timeout:2});
  try{
   if(!(await db`delete from private.enl_talk_wake_keys where digest=sha256(convert_to(${'receipt:'+id+':'+ticket},'UTF8')) and expires_at>now() returning 1`).length)return out({},403);
   const result=await lookupReceipt(db,id);
   if(result.code)await db`update private.enl_talk_jobs set receipt_code=${result.code},receipt_at=now() where id=${id}::uuid and state='accepted' and receipt_code is distinct from '4000'`;
   return out(result);
  }catch(err){return out({state:'unavailable',reason:/^provider_http_\d+$/.test(err.message)?err.message:'lookup'},502)}
  finally{await db.end({timeout:1})}
 }
 if(req.headers.has('x-reminder-key')){
  const ticket=req.headers.get('x-reminder-key')||'',id=req.headers.get('x-reminder-id')||'';
  if(!/^[a-f0-9]{64}$/.test(ticket)||!/^[a-f0-9-]{36}$/.test(id))return out({},403);
  const db=postgres(env('SUPABASE_DB_URL'),{prepare:false,max:1,connect_timeout:5,idle_timeout:2});
  try{
   if(!(await db`delete from private.enl_talk_wake_keys where digest=sha256(convert_to(${'remind:'+id+':'+ticket},'UTF8')) and expires_at>now() returning 1`).length)return out({},403);
   return out(await dispatchReminder(db,id,await template('SIGN')));
  }catch{return out({state:'unknown'},500)}
  finally{await db.end({timeout:1})}
 }
 const secret=req.headers.get('x-dispatch-key')||'';
 if(!/^[0-9a-f]{64}$/.test(secret))return out({},403);
 const sql=postgres(env('SUPABASE_DB_URL'),{prepare:false,max:3,connect_timeout:5,idle_timeout:2});
 try{
  if(!(await sql`delete from private.enl_talk_wake_keys where digest=sha256(convert_to(${secret},'UTF8')) and expires_at>now() returning 1`).length)return out({},403);
  const spec=await template('SIGN');
  if(req.headers.get('x-rule-delivery')==='1')return out({processed:await dispatchRules(sql,spec)});
  if(req.headers.get('x-risk-delivery')==='1')return out({processed:await dispatchRisk(sql,spec)});
  return out({processed:await dispatch(sql,spec)});
 }catch{return out({error:'dispatcher'},500)}
 finally{await sql.end({timeout:1})}
});
