import postgres from 'npm:postgres@3.4.5';
import {restricted} from './device-runtime.ts';
import {createSessions} from './session.mjs';
import {decide, pushOne} from './bridge.ts';

import {destinations,enabled,sendTestMessage} from './test-delivery.mjs';
const stagingUrl='https://zgwxzfvvpqgdedyobwmg.supabase.co';
const productionUrl='https://wjelumpbjklfrdjxbesj.supabase.co';
const stage=Deno.env.get('SUPABASE_URL');
const staging=stage===stagingUrl;
const appUrl=staging?'http://127.0.0.1:8729/stable412.html':'https://enlsafety.github.io/stable412.html';
const env=(name:string)=>Deno.env.get(name);
if(!staging && (stage!==productionUrl || env('ENL_TEST_INCIDENT_ENABLED')!=='true')) throw Error('staging_project_required');
const pool=postgres(Deno.env.get('SUPABASE_DB_URL')!,{max:2,prepare:false,connect_timeout:8,idle_timeout:5});
const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, utf8=new TextEncoder();
const key=crypto.subtle.importKey('raw',utf8.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const hex=(buf:ArrayBuffer)=>Array.from(new Uint8Array(buf),v=>v.toString(16).padStart(2,'0')).join('');
const digest=async(value:unknown)=>hex(await crypto.subtle.digest('SHA-256',utf8.encode(JSON.stringify(value))));
const fail=(status:number,message:string):never=>{throw Object.assign(new Error(message),{status})};
const text=(value:unknown,max:number)=>typeof value==='string' && value.trim().length<=max ? value.trim() : '';
const phaseName={author:'기안 제출',review:'사고 검토',corrective:'재발방지조치 확인',executive:'경영진 결재'};
const choices:Record<string,string[]>={author:['submit'],review:['approve','reject'],corrective:['approve','reject'],executive:['approve','reject']};
const consent:Record<string,string>={submit:'기재한 내용을 확인하고 본인 명의로 기안 제출합니다.',approve:'문서 내용을 확인하고 본인 명의로 승인합니다.',reject:'문서와 반려 사유를 확인하고 본인 명의로 반려합니다.'};
async function identity(id:string,role:string){
 const site=['worker','field'].includes(role);
 const [u]=site?await pool`select personnel_id::text id,name,access_role role,site_id "siteId",job_title position,active,pin_hash credential from public.enl_site_personnel where personnel_id::text=${id}`
 :await pool`select user_id id,name,role,'' as "siteId",position,active,password_hash credential from public.enl_hq_users where user_id=${id}`;
 return u;
}
const sessions=createSessions({secret,findIdentity:identity,isRevoked:async(nonce:string)=>(await pool`select 1 from private.enl_revoked_sessions where nonce=${nonce}`).length>0});
const policy=(globalThis as any).ENLExecutiveApproval;
function currentPhase(i:any,c:any){
 if(!i)return 'author';
 if(['supplement','rejected'].includes(i.status)&&c.draft.revisionDraft?.version===i._syncVersion)return 'author';
 if(['reported','supplement_submitted'].includes(i.status))return 'review';
 if(i.status!=='approved')return '';
 if(i.executiveApproval?.state==='pending'&&i.corrective?.status==='approved')return 'executive';
 if(i.corrective?.status==='submitted')return 'corrective';
 return '';
}
function canSign(c:any,i:any,a:any,phase:string){
 if(phase==='author')return c.author_id===a.id&&c.site_id===a.siteId&&['worker','field'].includes(a.role);
 if(phase==='review'||phase==='corrective')return a.role==='safety';
 return phase==='executive'&&a.role==='executive'&&policy.canDecide(i?.executiveApproval,a.id);
}
function canAccess(c:any,i:any,a:any){
 return a.role==='safety'||c.author_id===a.id&&c.site_id===a.siteId||
   a.role==='executive'&&i?.executiveApproval?.roster?.some((r:any)=>r.id===a.id);
}
function snapshot(c:any,i:any,phase:string){
 const p=i||c.draft, corr=p.corrective||{};
 return {id:c.id,site:c.site_id,occurredAt:p.occurredAt,kind:p.category,incident:phase==='author'&&i?c.draft.revisionDraft.incident:p.reportDetails?.incidentHow||p.summary,
   ...(phase==='author'&&i?{revision:c.draft.revisionDraft.serial,reviewNote:i.status==='rejected'?p.rejectionNote:p.supplement?.requestNote}:{}),
   plan:corr.planDetail||'',result:corr.actionDetail||'',actionDate:corr.actionDate||'',actionOwner:corr.actionOwner||'',
   photos:(corr.afterPhotos||[]).map((f:any)=>({name:f.name,dataUrl:f.dataUrl})),
   causeStatus:p.reportDetails?.causeAnalysisStatus||'',causeNote:p.reportDetails?.causeAnalysisNote||'',
   phase,version:phase==='executive'?i.executiveApproval.requestedAt:Number(i?._syncVersion||0),
   round:phase==='executive'?i.executiveApproval.round:0};
}
async function tokenFor(id:string){
 return id+'.'+hex(await crypto.subtle.sign('HMAC',await key,utf8.encode('enl-stage-sign-v1:'+id)));
}
async function parseToken(value:unknown){
 if(typeof value!=='string'||!/^[a-f0-9-]{36}\.[0-9a-f]{64}$/.test(value))fail(404,'link_invalid');
 const [id,mac]=(value as string).split('.');
 const bytes=Uint8Array.from(mac.match(/../g)!,s=>parseInt(s,16));
 if(!await crypto.subtle.verify('HMAC',await key,bytes,utf8.encode('enl-stage-sign-v1:'+id)))fail(404,'link_invalid');
 return id;
}
function ink(value:any){
 if(!Array.isArray(value)||!value.length||value.length>40)fail(400,'signature_required');
 let total=0,length=0;
 for(const line of value){
  if(!Array.isArray(line)||line.length<1||line.length>1500)fail(400,'signature_invalid');
  total+=line.length;
  for(let n=0;n<line.length;n++){
   const pt=line[n];
   if(!Array.isArray(pt)||pt.length!==2||!pt.every((v:any)=>Number.isInteger(v)&&v>=0&&v<=1000))fail(400,'signature_invalid');
   if(n)length+=Math.hypot(pt[0]-line[n-1][0],pt[1]-line[n-1][1]);
  }
 }
 if(total<4||total>4000||length<35)fail(400,'signature_required');
 return value;
}
async function issue(tx:any,c:any,i:any,recipient:any,issuer:string){
 const phase=currentPhase(i,c);
 if(!canSign(c,i,recipient,phase))fail(409,'turn_changed');
 const doc=snapshot(c,i,phase),hash=await digest(doc);
 const [row]=await tx`select id,expires_at>now() live from enl_signature_pilot.requests where incident_id=${c.id} and recipient=${recipient.id}
  and phase=${phase} and round=${doc.round} and digest=${hash} order by issued_at desc limit 1`;
 if(row?.live)return {name:recipient.name,token:await tokenFor(row.id)};
 const [made]=await tx`insert into enl_signature_pilot.requests(incident_id,recipient,phase,round,digest,snapshot,expires_at,issued_by)
 values(${c.id},${recipient.id},${phase},${doc.round},${hash},${tx.json(doc)},now()+interval '48 hours',${issuer}) returning id`;
 return {name:recipient.name,token:await tokenFor(made.id)};
}
const validDay=(v:any)=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const validUuid=(id:any)=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
async function eligibleActors(tx:any,c:any,i:any,phase:string){
 if(!phase)return [];
 if(phase==='author')return tx`select personnel_id::text id, site_id as "siteId",name,access_role role from enl_signature_pilot.enl_site_personnel where active and personnel_id::text=${c.author_id}`;
 const role=phase==='executive'?'executive':'safety';
 const rows=await tx`select user_id id,name,role from enl_signature_pilot.enl_hq_users where active and role=${role}`;
 return rows.filter((r:any)=>canSign(c,i,r,phase));
}
async function nextTasks(tx:any,c:any,i:any,run:any){
 const phase=currentPhase(i,c),tasks=[];
 for(const recipient of await eligibleActors(tx,c,i,phase)){
  const link=await issue(tx,c,i,recipient,run.owner_id),request=link.token.split('.')[0];
  tasks.push({key:request,request,kind:'sign',label:phaseName[phase]});
 }
 if(!phase){
  const result=i?.status==='closed'||i?.status==='rejected';
  let label='재발방지계획 등록';
  if(result)label=i.status==='closed'?'사고 종결':'사고 반려';
  else if(i.status==='supplement')label='사고경위 보완 요청';
  else if(['planned','rejected','in_progress'].includes(i.corrective?.status))label='현장조치 등록';
  tasks.push({key:'state-'+i._syncVersion,request:null,kind:result?'result':'notice',label});
 }
 const keys=tasks.map(t=>t.key);
 if(keys.length)await tx`update enl_signature_pilot.test_deliveries set state='superseded' where case_id=${c.id} and state='ready' and event_key not in ${tx(keys)}`;
 for(const t of tasks)for(const channel of ['email','kakao']){
  if(!(channel==='email'?run.email:run.phone))continue;
  await tx`insert into enl_signature_pilot.test_deliveries(case_id,event_key,kind,task,request_id,channel)
   values(${c.id},${t.key},${t.kind},${t.label},${t.request},${channel}) on conflict do nothing`;
 }
}
async function refreshTasks(tx:any,c:any,run:any){
 if(!run)return;
 const [saved]=await tx`select payload from enl_signature_pilot.enl_incident_shared where incident_id=${c.id}`;
 return nextTasks(tx,c,saved?.payload,run);
}
async function claimDelivery(tx:any,id:string,deliveryId:string,run:any){
   if(!validUuid(deliveryId))fail(400,'invalid_delivery');
   const [row]=await tx`select * from enl_signature_pilot.test_deliveries where case_id=${id} and id=${deliveryId} and state='ready' for update`;
   if(!row)fail(409,'delivery_unavailable');
   if(staging||!enabled(row.channel,env))return {preview:true,channel:row.channel};
   if(row.request_id){
    const [pending]=await tx`select 1 from enl_signature_pilot.requests r where r.id=${row.request_id} and r.expires_at>now() and not exists(select 1 from enl_signature_pilot.receipts s where s.request_id=r.id)`;
    if(!pending)fail(409,'link_stale');
   }
   const cap=Number(env(row.channel==='kakao'?'ENL_TEST_KAKAO_DAILY_LIMIT':'ENL_TEST_EMAIL_DAILY_LIMIT')||(row.channel==='kakao'?1:10));
   if(!Number.isSafeInteger(cap)||cap<1)fail(409,'daily_limit');
   const [reserved]=await tx`insert into enl_signature_pilot.test_delivery_budget(day,channel,attempts) values((now() at time zone 'Asia/Seoul')::date,${row.channel},1)
    on conflict(day,channel) do update set attempts=enl_signature_pilot.test_delivery_budget.attempts+1
    where enl_signature_pilot.test_delivery_budget.attempts<${Math.min(cap,50)} returning attempts`;
   if(!reserved)fail(409,'daily_limit');
   await tx`update enl_signature_pilot.test_deliveries set state='sending',claimed_at=now() where id=${row.id}`;
   return {dispatch:{...row,email:run.email,phone:run.phone}};
}
async function deliver(job:any){
 const link=job.request_id?appUrl+'#test-sign='+await tokenFor(job.request_id):appUrl+'#test-case='+job.case_id;
 let state='sent';try{await sendTestMessage(job,link,env);}catch{state='unconfirmed';}
 await pool`update enl_signature_pilot.test_deliveries set state=${state} where id=${job.id} and state='sending'`;
 return {state};
}
// Claim only after the incident transaction commits. A crash leaves a claimed delivery
// unverifiable, so it is never automatically retried. Remaining jobs stay in the owner's list.
async function dispatchReady(caseId:string){
 if(staging||(!enabled('email',env)&&!enabled('kakao',env)))return;
 const jobs=await pool`select id,channel from enl_signature_pilot.test_deliveries where case_id=${caseId} and state='ready' order by created_at,id`;
 for(const job of jobs.filter(j=>enabled(j.channel,env))){
  const claimed=await pool.begin(async tx=>{
   const [c]=await tx`select id from enl_signature_pilot.cases where id=${caseId} for update`;
   if(!c)return null;
   const [run]=await tx`select * from enl_signature_pilot.test_runs where case_id=${caseId}`;
   if(!run)return null;
   return claimDelivery(tx,caseId,job.id,run);
  }).catch(()=>null);
  if(claimed?.dispatch)await deliver(claimed.dispatch);
 }
}
async function signedTransition(tx:any,c:any,i:any,actor:any,phase:string,b:any){
 const now=new Date().toISOString();
 if(phase==='executive')return decide(tx,actor,{decision:b.decision,note:b.reason||'',expectedVersion:i._syncVersion,approvalRound:i.executiveApproval.round},i,c.site_id,now);
 const next=structuredClone(i||c.draft);
 if(phase==='author'&&i){
  const revision=c.draft.revisionDraft;
  if(!revision||revision.version!==i._syncVersion)fail(409,'link_stale');
  next.summary=revision.incident;next.reportDetails.incidentHow=revision.incident;
  next.status=i.status==='supplement'?'supplement_submitted':'reported';
  if(i.status==='supplement')next.supplement={...next.supplement,status:'submitted',responseNote:revision.incident,submittedBy:actor.name,submittedAt:now};
 }
 if(phase==='review'){
  next.status=b.decision==='approve'?'approved':'rejected';next.safetyNote=b.reason||'';
  if(b.decision==='reject')next.rejectionNote=b.reason;
  if(b.decision==='approve'){
   if(!['investigating','analyzed'].includes(b.causeStatus)||(b.causeStatus==='analyzed'&&!text(b.causeNote,2000)))fail(400,'cause_required');
   next.reportDetails.causeAnalysisStatus=b.causeStatus;
   if(b.causeStatus==='analyzed')next.reportDetails.causeAnalysisNote=text(b.causeNote,2000);
  }
 }else if(phase==='corrective'){next.corrective.status=b.decision==='approve'?'approved':'rejected';next.corrective.reviewNote=b.reason||'';}
 next._syncBaseVersion=i?._syncVersion||0;next._syncMutationId=crypto.randomUUID();
 return pushOne(tx,actor,next,now);
}
async function saved(response:Response){
 const data=await response.json();if(!response.ok||!data.ok)fail(response.status||409,data.message||'transition_failed');
 return data;
}
async function handle(b:any,actor:any){
 const operation=b.action;
 const tokenId=['open','sign'].includes(operation)?await parseToken(b.token):null;
 return pool.begin(async tx=>{
  if(operation==='enroll'){
   if(actor.role!=='safety')fail(403,'forbidden');
   const executiveNames=Array.isArray(b.executives)?[...new Set(b.executives.map((v:any)=>text(v,100)))]:[];
   if(!text(b.author,100)||!text(b.site,100)||!executiveNames.length||executiveNames.length>20)fail(400,'participants_invalid');
   const staff=await tx`select personnel_id::text id from public.enl_site_personnel p join public.enl_site_master s using(site_id)
     where p.active and s.active and p.name=${text(b.author,100)} and s.site_name=${text(b.site,100)} and p.access_role in ('worker','field')`;
   const hq=await tx`select user_id id,name,position from public.enl_hq_users where active and role='executive' and name in ${tx(executiveNames)}`;
   if(staff.length!==1||hq.length!==executiveNames.length||new Set(hq.map(r=>r.name)).size!==hq.length||hq.filter(r=>policy.isPresident(r)).length!==1)fail(400,'participants_invalid');
   const cohort='stage-'+crypto.randomUUID();
   for(const id of [actor.id,staff[0].id,...hq.map(r=>r.id)].sort()){
    const [m]=await tx`insert into enl_signature_pilot.members(account_id,cohort) values(${id},${cohort}) on conflict do nothing returning account_id`;
    if(!m)fail(409,'already_enrolled');
   }
   return {enrolled:true};
  }
  const [member]=await tx`select cohort from enl_signature_pilot.members where account_id=${actor.id}`;
  if(!member&&operation==='list'&&actor.role==='safety')return {cases:[],setup:true};
  if(!member)fail(403,'pilot_members_only');
  await tx`select set_config('enl.signature_cohort',${member.cohort},true)`;
  if(operation==='list'){
   const rows=await tx`select c.id,c.draft->>'occurredAt' as day,i.payload->>'status' status from enl_signature_pilot.cases c
     left join enl_signature_pilot.enl_incident_shared i on i.incident_id=c.id where c.cohort=${member.cohort}
     and (${actor.role==='safety'} or (c.author_id=${actor.id} and c.site_id=${actor.siteId}) or
      (${actor.role==='executive'} and exists(select 1 from jsonb_array_elements(i.payload#>'{executiveApproval,roster}') r where r->>'id'=${actor.id})))
     order by c.created_at desc limit 100`;
   return {cases:rows};
  }
  if(operation==='draft'){
   if(actor.role!=='safety')fail(403,'safety_required');
   const [author]=await tx`select personnel_id::text id,site_id,name,access_role role from enl_signature_pilot.enl_site_personnel where active and access_role in ('field','worker')`;
   if(!author)fail(409,'participants_invalid');
   const how=text(b.incident,8000),date=text(b.date,10),clientId=text(b.clientId,36);
   if(!how||!validDay(date)||!validUuid(clientId))fail(400,'draft_invalid');
   let dest;try{dest=destinations(b.email,b.phone);}catch{fail(400,'invalid_destination');}
   await tx`select pg_advisory_xact_lock(hashtextextended(${actor.id+clientId},0))`;
   const [existing]=await tx`select case_id from enl_signature_pilot.test_runs where owner_id=${actor.id} and client_id=${clientId}`;
   if(existing)return {id:existing.case_id};
   const id='inc-sign-'+crypto.randomUUID(),site=author.site_id;
   const draft={id,siteId:site,status:'reported',category:b.category==='person'?'person':'property',occurredAt:date,summary:how,reportDetails:{incidentHow:how},photos:[],corrective:null};
   const [c]=await tx`insert into enl_signature_pilot.cases(id,site_id,cohort,author_id,draft) values(${id},${site},${member.cohort},${author.id},${tx.json(draft)}) returning *`;
   const [run]=await tx`insert into enl_signature_pilot.test_runs(case_id,owner_id,client_id,email,phone) values(${id},${actor.id},${clientId},${dest.email},${dest.phone}) returning *`;
   await nextTasks(tx,c,null,run);
   return {id,changedCase:id};
  }
  const [req]=tokenId?await tx`select *,expires_at>now() live from enl_signature_pilot.requests where id=${tokenId} and recipient=${actor.id}`:[];
  if(tokenId&&!req)fail(403,'not_recipient');
  const id=req?.incident_id||text(b.id,100);
  const [c]=await tx`select * from enl_signature_pilot.cases where id=${id} and cohort=${member.cohort} for update`;
  if(!c)fail(404,'missing_case');
  const [stored]=await tx`select payload from enl_signature_pilot.enl_incident_shared where incident_id=${id}`,i=stored?.payload;
  if(!canAccess(c,i,actor))fail(403,'forbidden');
  const [run]=await tx`select * from enl_signature_pilot.test_runs where case_id=${id}`;
  const owner=!!run && actor.role==='safety' && actor.id===run.owner_id;
  const phase=currentPhase(i,c);
  if(operation==='purge'){
   if(!owner)fail(403,'test_owner_required');
   if(b.confirmId!==id || b.version!==(i?._syncVersion||0))fail(409,'confirm_delete');
   if((await tx`select 1 from enl_signature_pilot.test_deliveries where case_id=${id} and state='sending' and claimed_at>now()-interval '2 minutes'`).length)fail(409,'delivery_in_progress');
   await tx`delete from enl_signature_pilot.receipts where request_id in (select id from enl_signature_pilot.requests where incident_id=${id})`;
   await tx`delete from enl_signature_pilot.requests where incident_id=${id}`;
   await tx`delete from enl_signature_pilot.enl_final_documents where incident_id=${id}`;
   await tx`delete from enl_signature_pilot.enl_incident_audit where incident_id=${id}`;
   await tx`delete from enl_signature_pilot.enl_incident_shared where incident_id=${id}`;
   await tx`delete from enl_signature_pilot.cases where id=${id} and cohort=${member.cohort}`;
   return {deleted:true};
  }
  if(operation==='dispatch'){
   if(!owner)fail(403,'test_owner_required');
   if(['to','cc','bcc','email','phone','recipient'].some(k=>k in b))fail(400,'destination_locked');
   return claimDelivery(tx,id,b.deliveryId,run);
  }
  if(operation==='links'){
   if(!phase)return {links:[]};
   if(owner)await nextTasks(tx,c,i,run);
   let targets=[actor];
   if(owner)targets=await eligibleActors(tx,c,i,phase);
   else if(actor.role==='safety'&&phase==='executive'){
    const candidates=await tx`select user_id id,name,role from enl_signature_pilot.enl_hq_users where active and role='executive'`;
    targets=candidates.filter((r:any)=>canSign(c,i,r,phase));
   }
   const links=[];for(const r of targets)if(canSign(c,i,r,phase))links.push(await issue(tx,c,i,r,actor.id));
   return {links};
  }
  if(operation==='receipt'){
   const [evidence]=await tx`select r.snapshot,r.phase,s.actor_name,s.actor_role,s.decision,s.reason,s.consent,s.signed_at,s.document_hash,s.strokes,s.decision_fields
     from enl_signature_pilot.requests r join enl_signature_pilot.receipts s on s.request_id=r.id where r.incident_id=${id} and r.id::text=${text(b.receiptId,40)}`;
   if(!evidence)fail(404,'missing_receipt');return {evidence};
  }
  if(operation==='status'){
   const receipts=await tx`select r.id,r.phase,r.round,s.actor_name,s.decision,s.reason,s.signed_at,s.document_hash from enl_signature_pilot.receipts s
   join enl_signature_pilot.requests r on r.id=s.request_id where r.incident_id=${id} order by s.signed_at`;
   const deliveries=owner?await tx`select id,kind,task,channel,case when state='sending' and claimed_at<now()-interval '2 minutes' then 'unconfirmed' else state end as state from enl_signature_pilot.test_deliveries where case_id=${id} order by created_at,id`:[];
   return {owner,managed:!!run,reviewNote:i?.status==='rejected'?i.rejectionNote:i?.supplement?.requestNote||'',deliveries,destinations:owner?{email:run.email,phone:run.phone}:undefined,phase,state:i?.status||'draft',corrective:i?.corrective?.status||'',version:i?._syncVersion||0,receipts};
  }
  if(operation==='request_supplement'){
   if(actor.role!=='safety')fail(403,'forbidden');
   if(!run||phase!=='review'||b.version!==i._syncVersion)fail(409,'turn_changed');
   const note=text(b.reason,1000);if(!note)fail(400,'reason_required');
   const next=structuredClone(i);next.status='supplement';next.supplement={requestNote:note};
   next._syncBaseVersion=i._syncVersion;next._syncMutationId=crypto.randomUUID();
   await saved(await pushOne(tx,actor,next,new Date().toISOString()));await refreshTasks(tx,c,run);
   return {updated:true,changedCase:id};
  }
  if(operation==='revise'){
   if(c.author_id!==actor.id||c.site_id!==actor.siteId)fail(403,'forbidden');
   if(!run||!i||!['supplement','rejected'].includes(i.status)||b.version!==i._syncVersion)fail(409,'turn_changed');
   const incident=text(b.incident,8000);if(!incident)fail(400,'draft_invalid');
   const draft={...c.draft,revisionDraft:{version:i._syncVersion,serial:crypto.randomUUID(),incident}};
   await tx`update enl_signature_pilot.cases set draft=${tx.json(draft)} where id=${id}`;
   await nextTasks(tx,{...c,draft},i,run);
   return {updated:true,changedCase:id};
  }
  if(operation==='plan'||operation==='action'){
   if(!i||i.status!=='approved'||currentPhase(i,c)==='executive'||i._syncVersion!==b.version)fail(409,'turn_changed');
   const next=structuredClone(i);
   if(operation==='plan'){
    if(actor.role!=='safety')fail(403,'forbidden');
    if(!text(b.plan,8000)||!text(b.owner,100)||!validDay(b.due))fail(400,'invalid_plan');
    next.corrective={...(next.corrective||{}),status:'planned',planDetail:text(b.plan,8000),ownerName:text(b.owner,100),dueDate:text(b.due,10)};
   }else{
    if(!['worker','field'].includes(actor.role)||c.author_id!==actor.id||c.site_id!==actor.siteId)fail(403,'forbidden');
    if(!text(b.result,8000)||!validDay(b.day))fail(400,'invalid_result');
    if(!/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[a-zA-Z0-9+/=]+$/.test(b.photo||'')||b.photo.length>700000)fail(400,'photo_required');
    next.corrective={...next.corrective,status:'submitted',actionDetail:text(b.result,8000),actionDate:text(b.day,10),actionOwner:actor.name,afterPhotos:[{name:'현장조치 사진',dataUrl:b.photo}]};
   }
   next._syncBaseVersion=i._syncVersion;next._syncMutationId=crypto.randomUUID();
   await saved(await pushOne(tx,actor,next,new Date().toISOString()));await refreshTasks(tx,c,run);return {updated:true,changedCase:id};
  }
  if(operation==='recall'){
   if(actor.role!=='safety')fail(403,'forbidden');
   if(phase!=='executive'||i._syncVersion!==b.version)fail(409,'turn_changed');
   const reason=text(b.reason,1000);if(!reason)fail(400,'reason_required');
   const next=structuredClone(i),now=new Date().toISOString();
   next.executiveApproval={state:'recalled',round:i.executiveApproval.round,history:i.executiveApproval.history||[],recall:{id:actor.id,name:actor.name,note:reason,at:now}};
   delete next.officialRecord.safetyActionApproval;
   for(const k of ['reviewedAt','reviewedBy','reviewedById','reviewNote'])delete next.corrective[k];
   Object.assign(next,{lastModifiedAt:now,lastModifiedBy:actor.name,lastModifiedRole:'safety',updatedAt:now});
   next.corrective.status='submitted';next._syncBaseVersion=i._syncVersion;next._syncMutationId='recall:'+crypto.randomUUID();
   await tx`update enl_signature_pilot.enl_incident_shared set payload=${tx.json(next)},updated_at=now() where incident_id=${id}`;
   await tx`insert into enl_signature_pilot.enl_incident_audit(incident_id,site_id,action,editor_id,editor_name,editor_role,changed_at,before_payload,after_payload)
    select ${id},${c.site_id},'approval_recall',${actor.id},${actor.name},${actor.role},now(),${tx.json(i)},payload from enl_signature_pilot.enl_incident_shared where incident_id=${id}`;
   await refreshTasks(tx,c,run);return {updated:true,changedCase:id};
  }
  if(!req)fail(400,'unknown_action');
  const [done]=await tx`select decision,signed_at,reason,stroke_hash,consent,decision_fields from enl_signature_pilot.receipts where request_id=${req.id}`;
  if(done){
   if(operation==='sign'&&(done.decision!==b.decision||done.reason!==text(b.reason,1000)||done.consent!==b.consent||
    req.digest!==b.docHash||done.stroke_hash!==await digest(ink(b.strokes))||
    (req.phase==='review'&&b.decision==='approve'&&(done.decision_fields.causeStatus!==b.causeStatus||
     done.decision_fields.causeNote!==(b.causeStatus==='analyzed'?text(b.causeNote,2000):'')))))fail(409,'request_already_completed');
   return {completed:true,decision:done.decision,signed_at:done.signed_at};
  }
  if(!req.live||req.phase!==phase||!canSign(c,i,actor,phase)||await digest(snapshot(c,i,phase))!==req.digest)fail(409,'link_stale');
  if(operation==='open')return {document:req.snapshot,docHash:req.digest,name:actor.name,phase:phaseName[phase],choices:choices[phase],consent};
  if(b.docHash!==req.digest||!choices[phase]?.includes(b.decision)||b.consent!==consent[b.decision])fail(400,'consent_required');
  const reason=text(b.reason,1000);if(b.decision==='reject'&&!reason)fail(400,'reason_required');
  const strokes=ink(b.strokes),strokeHash=await digest(strokes);
  await saved(await signedTransition(tx,c,i,actor,phase,{decision:b.decision,reason,causeStatus:b.causeStatus,causeNote:b.causeNote}));
  const [latest]=await tx`select payload->>'_syncVersion' ver from enl_signature_pilot.enl_incident_shared where incident_id=${id}`;
  const fields=phase==='review'&&b.decision==='approve'?{causeStatus:b.causeStatus,causeNote:b.causeStatus==='analyzed'?text(b.causeNote,2000):''}:{};
  const [receipt]=await tx`insert into enl_signature_pilot.receipts(request_id,actor_id,actor_name,actor_role,decision,reason,strokes,stroke_hash,consent,document_hash,resulting_version,decision_fields)
   values(${req.id},${actor.id},${actor.name},${actor.role},${b.decision},${reason},${tx.json(strokes)},${strokeHash},${b.consent},${req.digest},${latest.ver},${tx.json(fields)}) returning signed_at,decision`;
  await refreshTasks(tx,c,run);return {completed:true,...receipt,changedCase:id};
 });
}


// Delegate login to the existing staging service. Only explicitly enrolled accounts
// can use this pilot entry. Affiliation choices and credentials never leave Supabase.
async function account(b:any,session:string){
 const action=b.action.slice(8);
 if(!['lookup','login_hq','login_site','logout'].includes(action))fail(400,'unknown_action');
 const headers={'content-type':'application/json','x-enl-app':'incident-report-v2','x-enl-session':session};
 const upstream=async(payload:any)=>{
  const r=await fetch(stage+'/functions/v1/enl-login-v411',{method:'POST',headers,body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(12000)});
  const d=await r.json();if(!r.ok||!d.ok)fail(401,'invalid_login');return d;
 };
 if(action==='logout'){await upstream({action});return {ok:true};}
 const name=text(b.name,100);if(!name)fail(400,'invalid_login');
 const accounts=await pool`select h.user_id id,'hq' kind,'' site from public.enl_hq_users h left join enl_signature_pilot.members m on m.account_id=h.user_id
  where h.active and (m.account_id is not null or h.role='safety') and h.name=${name} union all select p.personnel_id::text,'site',p.site_id from public.enl_site_personnel p
  join enl_signature_pilot.members m on m.account_id=p.personnel_id::text where p.active and p.name=${name}`;
 if(action==='lookup'){
  if(!accounts.length)return {options:[]};
  const data=await upstream({action,name});
  return {options:data.options.filter((o:any)=>accounts.some(a=>a.kind===o.kind&&(o.kind==='hq'||a.site===o.siteId)))};
 }
 if(!accounts.some(a=>action==='login_hq'?a.kind==='hq':a.kind==='site'&&a.site===b.siteId)||!/^[a-f0-9]{64}$/.test(b.passwordHash||''))fail(401,'invalid_login');
 const data=await upstream({action,name,siteId:b.siteId,affiliationId:b.affiliationId,passwordHash:b.passwordHash});
 const a=data.user||data.person;if(!accounts.some(x=>x.id===String(a?.id||a?.personnel_id))||!data.sessionToken)fail(401,'invalid_login');
 return {user:{name:a.name,role:a.role||a.access_role},sessionToken:data.sessionToken};
}

const runtime=staging?Deno:restricted;
runtime.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 const allowed=staging?['http://127.0.0.1:8729','http://localhost:8729','https://enl-signature-staging.sunlit-egret-8690.chatgpt.site']:['https://enlsafety.github.io'];
 const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':allowed.includes(origin)?origin:allowed[0],'Access-Control-Allow-Headers':'content-type, x-enl-session','Access-Control-Allow-Methods':'POST,OPTIONS'};
 const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(origin&&!allowed.includes(origin))return json({error:'origin_forbidden'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 try{
  if(Number(req.headers.get('content-length')||0)>800000)fail(413,'too_large');
  const raw=await req.text();if(raw.length>800000)fail(413,'too_large');
  let b;try{b=JSON.parse(raw)}catch{fail(400,'invalid_json')}
  if(staging&&typeof b?.action==='string'&&b.action.startsWith('account_'))return json(await account(b,req.headers.get('x-enl-session')||''));
  let actor;
  const appActor=b?.actor||(staging?b?.appActor:null);
  if(appActor){
   const a=appActor;
   if(!['safety','executive','worker','field'].includes(a.role)||!text(a.id,150))fail(401,'login_required');
   const u=await identity(a.id,a.role),proof=['worker','field'].includes(a.role)?b.actorPinHash:b.actorPasswordHash;
   if(!u?.active||u.role!==a.role||!u.credential||u.credential!==proof)fail(401,'login_required');
   actor={id:u.id,role:u.role,siteId:u.siteId,name:u.name,position:u.position,proof:'account'};
  }else if(staging)actor=await sessions.verify(req.headers.get('x-enl-session')||'');
  if(!actor)fail(401,'login_required');
  const result=await handle(b,{...actor,proof:actor.proof||'staging_session',hasCredential:true});
  if(result.dispatch)return json(await deliver(result.dispatch));
  if(result.changedCase){
   const changed=result.changedCase;delete result.changedCase;
   if(!staging)EdgeRuntime.waitUntil(dispatchReady(changed).catch(()=>{}));
  }
  return json(result);
 }catch(e){const status=e.status||e.httpStatus||(e.code==='23505'?409:500);
  return json({error:status===500?'staging_error':e.code==='23505'?'signature_already_used':e.message},status);}
});
