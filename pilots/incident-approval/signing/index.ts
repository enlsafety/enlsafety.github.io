import postgres from 'npm:postgres@3.4.5';
import {hash,health,flush} from './solo-kakao.ts';
import {decide, pushOne} from './bridge.ts';

if(Deno.env.get('SUPABASE_URL')!=='https://wjelumpbjklfrdjxbesj.supabase.co')throw Error('project_mismatch');
const pool=postgres(Deno.env.get('SUPABASE_DB_URL')!,{max:2,prepare:false,connect_timeout:8,idle_timeout:5});
const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, utf8=new TextEncoder();
const key=crypto.subtle.importKey('raw',utf8.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const hex=(buf:ArrayBuffer)=>Array.from(new Uint8Array(buf),v=>v.toString(16).padStart(2,'0')).join('');
const digest=async(value:unknown)=>hex(await crypto.subtle.digest('SHA-256',utf8.encode(JSON.stringify(value))));
const fail=(status:number,message:string):never=>{throw Object.assign(new Error(message),{status})};
const text=(value:unknown,max:number)=>typeof value==='string' && value.trim().length<=max ? value.trim() : '';
const phaseName={author:'사고보고 제출',review:'사고 접수',corrective:'재발방지조치 확인',executive:'경영진 결재'};
const choices:Record<string,string[]>={author:['submit'],review:['approve','reject'],corrective:['approve','reject'],executive:['approve','reject']};
const consent:Record<string,string>={submit:'기재한 내용을 확인하고 본인 명의로 기안 제출합니다.',approve:'문서 내용을 확인하고 본인 명의로 승인합니다.',reject:'문서와 반려 사유를 확인하고 본인 명의로 반려합니다.'};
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
const closingLabels={author:'작성 · 서무',chief:'확인 · 현장소장',safety:'검토 · 안전관리자'};
function fieldStage(i:any){
 const a=i?.officialRecord?.pilotSiteSigns;
 return a?.length&&a.at(-1)?.version===i?._syncVersion?(a.length===1?'chief':'safety'):'author';
}
function canSign(c:any,i:any,a:any,phase:string){
 if(phase==='author')return c.author_id===a.id&&c.site_id===a.siteId&&['worker','field'].includes(a.role);
 if(phase==='corrective'&&fieldStage(i)!=='safety')return a.role==='field'&&a.siteId===c.site_id&&a.id===(fieldStage(i)==='author'?c.author_id:'solo-chief');
 if(phase==='review'||phase==='corrective')return a.role==='safety';
 return phase==='executive'&&a.role==='executive'&&policy.canDecide(i?.executiveApproval,a.id);
}
function canAccess(c:any,i:any,a:any){
 return a.role==='safety'||a.role==='manager'||a.id==='solo-chief'&&c.site_id===a.siteId||c.author_id===a.id&&c.site_id===a.siteId||
   a.role==='executive'&&i?.executiveApproval?.roster?.some((r:any)=>r.id===a.id);
}
function snapshot(c:any,i:any,phase:string){
 const p=i||c.draft, corr=p.corrective||{};
 return {id:c.id,site:c.site_id,occurredAt:p.occurredAt,kind:p.category,incident:phase==='author'&&i?c.draft.revisionDraft.incident:p.reportDetails?.incidentHow||p.summary,
   ...(phase==='author'&&i?{revision:c.draft.revisionDraft.serial,reviewNote:i.status==='rejected'?p.rejectionNote:p.supplement?.requestNote}:{}),
   plan:corr.planDetail||'',result:corr.actionDetail||'',actionDate:corr.actionDate||'',actionOwner:corr.actionOwner||'',
   photos:(corr.afterPhotos||[]).map((f:any)=>({name:f.name,dataUrl:f.dataUrl})),
   causeStatus:p.reportDetails?.causeAnalysisStatus||'',causeNote:p.reportDetails?.causeAnalysisNote||'',
   ...(phase==='corrective'?{closingStage:fieldStage(i),prior:fieldStage(i)==='author'?[]:i.officialRecord.pilotSiteSigns}:{}),
   phase,version:phase==='executive'?i.executiveApproval.requestedAt:Number(i?._syncVersion||0),
   round:phase==='executive'?i.executiveApproval.round:0};
}
async function tokenFor(id:string){
 return id+'.'+hex(await crypto.subtle.sign('HMAC',await key,utf8.encode('enl-solo-sign-v1:'+id)));
}
async function parseToken(value:unknown){
 if(typeof value!=='string'||!/^[a-f0-9-]{36}\.[0-9a-f]{64}$/.test(value))fail(404,'link_invalid');
 const [id,mac]=(value as string).split('.');
 const bytes=Uint8Array.from(mac.match(/../g)!,s=>parseInt(s,16));
 if(!await crypto.subtle.verify('HMAC',await key,bytes,utf8.encode('enl-solo-sign-v1:'+id)))fail(404,'link_invalid');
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
 const [row]=await tx`select id,expires_at>now() live from enl_solo_test.requests where incident_id=${c.id} and recipient=${recipient.id}
  and phase=${phase} and round=${doc.round} and digest=${hash} order by issued_at desc limit 1`;
 if(row?.live)return {name:recipient.name,token:await tokenFor(row.id)};
 const [made]=await tx`insert into enl_solo_test.requests(incident_id,recipient,phase,round,digest,snapshot,expires_at,issued_by)
 values(${c.id},${recipient.id},${phase},${doc.round},${hash},${tx.json(doc)},now()+interval '48 hours',${issuer}) returning id`;
 return {name:recipient.name,token:await tokenFor(made.id)};
}
const validDay=(v:any)=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
async function eligibleActors(tx:any,c:any,i:any,phase:string){
 if(!phase)return [];
 if(phase==='corrective'&&fieldStage(i)!=='safety')return [{id:fieldStage(i)==='author'?c.author_id:'solo-chief'}];
 if(phase==='author')return tx`select personnel_id::text id, site_id as "siteId",name,access_role role from enl_solo_test.enl_site_personnel where active and personnel_id::text=${c.author_id}`;
 const role=phase==='executive'?'executive':'safety';
 const rows=await tx`select user_id id,name,role from enl_solo_test.enl_hq_users where active and role=${role}`;
 return rows.filter((r:any)=>canSign(c,i,r,phase));
}
async function nextTasks(tx:any,c:any,i:any,run:any){
 const phase=currentPhase(i,c),ready=new Set<string>();
 if(phase==='corrective'||phase==='executive')for(const recipient of await eligibleActors(tx,c,i,phase))ready.add(recipient.id);
 if(i&&i.status!=='closed')ready.add('solo-manager');

 const ids=[...ready];
 await tx`update enl_solo_test.invitations set state='waiting' where state='ready' and attempted_at is null`;
 if(ids.length)await tx`update enl_solo_test.invitations set state='ready' where state='waiting' and attempted_at is null and account_id in ${tx(ids)}`;
}
async function refreshTasks(tx:any,c:any,run:any){
 if(!run)return;
 const [saved]=await tx`select payload from enl_solo_test.enl_incident_shared where incident_id=${c.id}`;
 return nextTasks(tx,c,saved?.payload,run);
}
async function signedTransition(tx:any,c:any,i:any,actor:any,phase:string,b:any){
 const now=new Date().toISOString();
 if(phase==='executive')return decide(tx,actor,{decision:b.decision,note:b.reason||'',expectedVersion:i._syncVersion,approvalRound:i.executiveApproval.round},i,c.site_id,now);
 const next=structuredClone(i||c.draft);
 if(phase==='corrective'&&fieldStage(i)!=='safety'){
  const stage=fieldStage(i);
  next.officialRecord??={};
  next.officialRecord.pilotSiteSigns=[...(stage==='author'?[]:i.officialRecord.pilotSiteSigns),
   {id:actor.id,name:actor.name,stage,at:now,version:Number(i._syncVersion)+1}];
  next._syncBaseVersion=i._syncVersion;next._syncMutationId=crypto.randomUUID();
  await tx`update enl_solo_test.enl_incident_shared set payload=${tx.json(next)},updated_at=now() where incident_id=${c.id}`;
  return Response.json({ok:true});
 }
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
 const tokenId=['open','sign','submit_initial'].includes(operation)?await parseToken(b.token):null;
 return pool.begin(async tx=>{
  const [member]=await tx`select cohort from enl_solo_test.members where account_id=${actor.id}`;
  if(!member&&operation==='list'&&actor.role==='safety')return {cases:[],setup:true};
  if(!member)fail(403,'pilot_members_only');
  await tx`select set_config('enl.signature_cohort',${member.cohort},true)`;
  const [req]=tokenId?await tx`select *,expires_at>now() live from enl_solo_test.requests where id=${tokenId} and recipient=${actor.id}`:[];
  if(tokenId&&!req)fail(403,'not_recipient');
  const id=req?.incident_id||text(b.id,100);
  if(actor.caseId&&actor.caseId!==id)fail(403,'forbidden');
  const [c]=await tx`select * from enl_solo_test.cases where id=${id} and cohort=${member.cohort} for update`;
  if(!c)fail(404,'missing_case');
  const [stored]=await tx`select payload from enl_solo_test.enl_incident_shared where incident_id=${id}`,i=stored?.payload;
  if(!canAccess(c,i,actor))fail(403,'forbidden');
  const [run]=await tx`select * from enl_solo_test.test_runs where case_id=${id}`;
  const owner=!!run && actor.role==='safety' && actor.id===run.owner_id;
  const phase=currentPhase(i,c);
  if(operation==='purge'){
   if(!owner)fail(403,'test_owner_required');
   if(b.confirmId!==id || b.version!==(i?._syncVersion||0))fail(409,'confirm_delete');
   if((await tx`select 1 from enl_solo_test.invitations where state='claimed' and attempted_at>now()-interval '2 minutes'`).length)fail(409,'delivery_in_progress');
   if((await tx`select 1 from enl_solo_test.test_deliveries where case_id=${id} and state='sending' and claimed_at>now()-interval '2 minutes'`).length)fail(409,'delivery_in_progress');
   await tx`delete from enl_solo_test.receipts where request_id in (select id from enl_solo_test.requests where incident_id=${id})`;
   await tx`delete from enl_solo_test.requests where incident_id=${id}`;
   await tx`delete from enl_solo_test.enl_final_documents where incident_id=${id}`;
   await tx`delete from enl_solo_test.enl_incident_audit where incident_id=${id}`;
   await tx`delete from enl_solo_test.enl_incident_shared where incident_id=${id}`;
   await tx`delete from enl_solo_test.cases where id=${id} and cohort=${member.cohort}`;
   await tx`delete from enl_solo_test.role_sessions`;
   await tx`delete from enl_solo_test.invitations`;
   await tx`delete from enl_solo_test.campaign where case_id is null`;
   return {deleted:true};
  }
  if(operation==='links'){
   if(!phase)return {links:[]};
   const targets=[actor];
   const links=[];for(const r of targets)if(canSign(c,i,r,phase))links.push(await issue(tx,c,i,r,actor.id));
   return {links};
  }
  if(operation==='receipt'){
   const [evidence]=await tx`select r.snapshot,r.phase,s.actor_name,s.actor_role,s.decision,s.reason,s.consent,s.signed_at,s.document_hash,s.strokes,s.decision_fields
     from enl_solo_test.requests r join enl_solo_test.receipts s on s.request_id=r.id where r.incident_id=${id} and r.id::text=${text(b.receiptId,40)}`;
   if(!evidence)fail(404,'missing_receipt');return {evidence};
  }
  if(operation==='status'){
   const receipts=await tx`select r.id,r.phase,r.round,r.snapshot->>'closingStage' as "closingStage" ,s.actor_name,s.decision,s.reason,s.signed_at,s.document_hash from enl_solo_test.receipts s
   join enl_solo_test.requests r on r.id=s.request_id where r.incident_id=${id} order by s.signed_at`;
   return {document:snapshot(c,i,phase),owner,managed:!!run,reviewNote:i?.status==='rejected'?i.rejectionNote:i?.supplement?.requestNote||'',phase,state:i?.status||'draft',corrective:i?.corrective?.status||'',version:i?._syncVersion||0,receipts};
  }
  if(operation==='edit_draft'){
   if(i||actor.id!==c.author_id)fail(403,'forbidden');
   const how=text(b.incident,8000);if(!how)fail(400,'draft_invalid');
   const draft={...c.draft,summary:how,reportDetails:{...c.draft.reportDetails,incidentHow:how}};
   await tx`update enl_solo_test.cases set draft=${tx.json(draft)} where id=${id}`;
   return {updated:true};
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
   await tx`update enl_solo_test.cases set draft=${tx.json(draft)} where id=${id}`;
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
    if(!['worker','field'].includes(actor.role)||actor.id!=='solo-chief'||c.site_id!==actor.siteId)fail(403,'forbidden');
    if(!text(b.result,8000)||!validDay(b.day)||b.day>new Date(Date.now()+32400000).toISOString().slice(0,10))fail(400,'invalid_result');
    if(!/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[a-zA-Z0-9+/=]+$/.test(b.photo||'')||b.photo.length>700000)fail(400,'photo_required');
    next.corrective={...next.corrective,status:'submitted',actionDetail:text(b.result,8000),actionDate:text(b.day,10),actionCompletedDate:text(b.day,10),actionOwner:actor.name,afterPhotos:[{name:'현장조치 사진',dataUrl:b.photo}]};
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
   await tx`update enl_solo_test.enl_incident_shared set payload=${tx.json(next)},updated_at=now() where incident_id=${id}`;
   await tx`insert into enl_solo_test.enl_incident_audit(incident_id,site_id,action,editor_id,editor_name,editor_role,changed_at,before_payload,after_payload)
    select ${id},${c.site_id},'approval_recall',${actor.id},${actor.name},${actor.role},now(),${tx.json(i)},payload from enl_solo_test.enl_incident_shared where incident_id=${id}`;
   await refreshTasks(tx,c,run);return {updated:true,changedCase:id};
  }
  if(!req)fail(400,'unknown_action');
  const [done]=await tx`select decision,signed_at,reason,stroke_hash,consent,decision_fields from enl_solo_test.receipts where request_id=${req.id}`;
  if(done){
   if(operation==='sign'&&(done.decision!==b.decision||done.reason!==text(b.reason,1000)||done.consent!==b.consent||
    req.digest!==b.docHash||done.stroke_hash!==await digest(ink(b.strokes))||
    (req.phase==='review'&&b.decision==='approve'&&(done.decision_fields.causeStatus!==b.causeStatus||
     done.decision_fields.causeNote!==(b.causeStatus==='analyzed'?text(b.causeNote,2000):'')))))fail(409,'request_already_completed');
   return {completed:true,decision:done.decision,signed_at:done.signed_at};
  }
  if(!req.live||req.phase!==phase||!canSign(c,i,actor,phase)||await digest(snapshot(c,i,phase))!==req.digest)fail(409,'link_stale');
  const unsigned=phase==='author'||phase==='review',stage=phase==='corrective'?fieldStage(i):null;
  const options=stage&&stage!=='safety'?['approve']:choices[phase];
  const clauses=stage?{...consent,approve:({author:'조치 결과와 증빙을 확인하고 작성자로 서명합니다.',chief:'현장조치 이행을 확인하고 현장소장으로 서명합니다.',safety:'조치 결과를 검토하고 경영진 결재를 요청합니다.'})[stage]}:consent;
  if(operation==='open')return {document:req.snapshot,docHash:req.digest,name:actor.name,phase:stage?closingLabels[stage]:phaseName[phase],choices:options,consent:clauses,unsigned};
  if(operation!==(unsigned?'submit_initial':'sign'))fail(409,'link_stale');
  if(b.docHash!==req.digest||!options?.includes(b.decision)||(!unsigned&&b.consent!==clauses[b.decision]))fail(400,'consent_required');
  const reason=text(b.reason,1000);if(b.decision==='reject'&&!reason)fail(400,'reason_required');
  if(unsigned){
   await saved(await signedTransition(tx,c,i,actor,phase,{decision:b.decision,reason,causeStatus:b.causeStatus,causeNote:b.causeNote}));
   await refreshTasks(tx,c,run);return {completed:true,unsigned,decision:b.decision,changedCase:id};
  }
  const strokes=ink(b.strokes),strokeHash=await digest(strokes);
  await saved(await signedTransition(tx,c,i,actor,phase,{decision:b.decision,reason,causeStatus:b.causeStatus,causeNote:b.causeNote}));
  const [latest]=await tx`select payload->>'_syncVersion' ver from enl_solo_test.enl_incident_shared where incident_id=${id}`;
  const fields=phase==='review'&&b.decision==='approve'?{causeStatus:b.causeStatus,causeNote:b.causeStatus==='analyzed'?text(b.causeNote,2000):''}:{};
  const [receipt]=await tx`insert into enl_solo_test.receipts(request_id,actor_id,actor_name,actor_role,decision,reason,strokes,stroke_hash,consent,document_hash,resulting_version,decision_fields)
   values(${req.id},${actor.id},${actor.name},${actor.role},${b.decision},${reason},${tx.json(strokes)},${strokeHash},${b.consent},${req.digest},${latest.ver},${tx.json({...fields,test:true,operator:actor.operator,authentication:actor.proof,accountRole:actor.accountRole})}) returning signed_at,decision`;
  await refreshTasks(tx,c,run);return {completed:true,...receipt,changedCase:id};
 });
}


const allowedActions=new Set(['links','status','receipt','open','sign','submit_initial','revise','edit_draft','recall','action','plan','request_supplement','purge']);
const validDigest=(v:any)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
async function info(invite=''){
 const accounts=await pool`select a.id,a.name,a.position,a.site_id as site,case when i.state='ready' and a.id='solo-clerk' and not exists(select 1 from enl_solo_test.enl_incident_shared x join enl_solo_test.campaign c on c.case_id=x.incident_id where x.payload#>>'{corrective,status}'='submitted') then 'waiting' else i.state end as state,exists(select 1 from enl_solo_test.assigned_reviewers r where r.account_id=a.id) as personal from enl_solo_test.accounts a join enl_solo_test.invitations i on i.account_id=a.id
 order by array_position(array['solo-clerk','solo-chief','solo-safety','solo-manager','solo-exec1','solo-exec2','solo-hq1','solo-hq2','solo-president'],a.id)`;
 const [c]=await pool`select case_id as id,config,live,max_attempts,
  (select count(*)::int from enl_solo_test.invitations where attempted_at is not null) as attempts from enl_solo_test.campaign`;
 let selected='';
 if(invite){
  const [a]=await pool`select a.id from enl_solo_test.accounts a join enl_solo_test.invitations i on i.account_id=a.id where i.attempted_at>now()-interval '48 hours' and i.opened_at is null and 'solo_'||a.invite::text=${text(invite,50)}`;
  if(!a)fail(404,'link_invalid');selected=a.id;
 }
 return {accounts,selected,maxAttempts:c?.max_attempts||0,attempts:c?.attempts||0,caseId:c?.id||null,templates:c?.config?.templates||{},live:!!c?.live};
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin'),site='https://enlsafety.github.io';
 const allowed=!origin||origin===site||origin==='https://safety.enlife.co.kr';
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':allowed&&origin?origin:site,'Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};
 const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers});
 if(!allowed){const denied=new Headers(headers);denied.delete('Access-Control-Allow-Origin');return new Response(JSON.stringify({error:'forbidden'}),{status:403,headers:denied});}
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 try{
  if(Number(req.headers.get('content-length')||0)>800000)fail(413,'too_large');
  const raw=await req.text();if(raw.length>800000)fail(413,'too_large');
  let b;try{b=JSON.parse(raw)}catch{fail(400,'invalid_json')}
  const op=req.headers.get('x-enl-solo-op');
  if(op&&!origin&&['diag','verify'].includes(b?.action)){
   const [ok]=await pool`delete from enl_solo_test.ops where digest=${await hash(op)} and action=${b.action} and expires_at>now() returning action`;
   if(!ok)fail(403,'forbidden');
   if(b.action==='diag'){
    const data=await health();await pool`update enl_solo_test.campaign set config=${pool.json(data)}`;return json(data);
   }
   return json(await info());
  }
  if(!['manager','safety'].includes(b?.actor?.role)||!text(b.actor.id,150)||!validDigest(b.deviceSession))fail(401,'login_required');
  const device=await hash(b.deviceSession);
  const [campaign]=await pool`select c.case_id,c.owner_id,h.name,h.position,h.role,r.account_id
    from enl_solo_test.campaign c join public.enl_hq_users h on h.user_id=${b.actor.id} and h.active and h.role=${b.actor.role}
    join private.enl_device_sessions d on d.account_key='hq:'||h.user_id and d.token_hash=${device} and d.expires_at>now()
    left join enl_solo_test.assigned_reviewers r on r.case_id=c.case_id and r.hq_user_id=h.user_id
    where (h.user_id=c.owner_id and h.role='safety') or (h.role='manager' and r.account_id is not null)`;
  if(!campaign)fail(403,'not_assigned');
  if(campaign.account_id){
   const id=campaign.account_id;
   if(b.action==='solo_info'){
    if(b.invite){
     const [invite]=await pool`update enl_solo_test.invitations i set opened_at=now() from enl_solo_test.accounts a
       where i.account_id=a.id and a.id=${id} and 'solo_'||a.invite::text=${text(b.invite,50)} and i.opened_at is null and i.attempted_at>now()-interval '48 hours' returning i.account_id`;
     if(!invite)fail(403,'not_recipient');
    }
    const [row]=await pool`select exists(select 1 from jsonb_array_elements(payload#>'{executiveApproval,roster}') actor where actor->>'id'=${id}) as available
      from enl_solo_test.enl_incident_shared where incident_id=${campaign.case_id}`;
    return json({direct:true,available:!!row?.available,caseId:campaign.case_id,user:{id,name:campaign.name,role:'executive'}});
   }
   if(!['status','links','open','sign','receipt'].includes(b.action)||(!['open','sign','submit_initial'].includes(b.action)&&b.id!==campaign.case_id))fail(403,'forbidden');
   const direct={id,caseId:campaign.case_id,role:'executive',accountRole:'manager',siteId:'',position:campaign.position,name:campaign.name,operator:b.actor.id,proof:'authenticated_test_approver',hasCredential:true};
   const result=await handle(b,direct);
   delete result.changedCase;
   return json(result);
  }
  if(b.action==='solo_info')return json(await info(text(b.invite,50)));
  if(b.action==='solo_login'){
   if(!validDigest(b.pinProof))fail(401,'invalid_login');
   const [a]=await pool`select id,name,role from enl_solo_test.accounts where id=${text(b.roleId,60)} and not exists(select 1 from enl_solo_test.assigned_reviewers r where r.case_id=${campaign.case_id} and r.account_id=accounts.id)
    and pin_digest=encode(sha256(convert_to(salt::text||${b.pinProof},'UTF8')),'hex')`;
   if(!a)fail(401,'invalid_login');
   const token=crypto.randomUUID()+crypto.randomUUID();
   await pool.begin(async tx=>{
    await tx`select pg_advisory_xact_lock(hashtextextended(${device},0))`;
    if(b.invite){
     const [inv]=await tx`update enl_solo_test.invitations i set opened_at=now() from enl_solo_test.accounts a
      where a.id=i.account_id and a.id=${a.id} and 'solo_'||a.invite::text=${text(b.invite,50)}
      and i.opened_at is null and i.attempted_at>now()-interval '48 hours' returning i.account_id`;
     if(!inv)fail(409,'link_stale');
    }
    await tx`delete from enl_solo_test.role_sessions where device_hash=${device} or expires_at<=now()`;
    await tx`insert into enl_solo_test.role_sessions(digest,account_id,device_hash,expires_at) values(${await hash(token)},${a.id},${device},now()+interval '12 hours')`;
   });return json({user:a,roleSession:token,caseId:campaign.case_id});
  }
  const [actor]=await pool`select a.id,a.name,a.position,a.site_id as "siteId",a.role from enl_solo_test.accounts a join enl_solo_test.role_sessions s on s.account_id=a.id
    where s.digest=${await hash(text(b.roleSession,80))} and s.device_hash=${device} and expires_at>now() and not exists(select 1 from enl_solo_test.assigned_reviewers r where r.case_id=${campaign.case_id} and r.account_id=a.id)`;
  if(!actor)fail(401,'invalid_login');
  if(b.action==='solo_send'&&actor.role==='safety'&&b.confirmPaid===true){
   const status=await health();await pool`update enl_solo_test.campaign set config=${pool.json(status)}`;await flush(pool);return json(await info());
  }
  if(!allowedActions.has(b.action)||(!['open','sign','submit_initial'].includes(b.action)&&b.id!==campaign.case_id))fail(403,'forbidden');
  const result=await handle(b,{...actor,operator:campaign.owner_id,accountRole:'safety',proof:'solo_rehearsal',hasCredential:true});
  delete result.changedCase;
  return json(result);
 }catch(e){const status=e.status||e.httpStatus||(e.code==='23505'?409:500);
 return json({error:status===500?'server_error':e.code==='23505'?'signature_already_used':e.message},status);}
});
