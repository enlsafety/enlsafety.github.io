import postgres from 'npm:postgres@3.4.5';
import {createSessions} from './session.mjs';
import {decide, pushOne} from './bridge.ts';

const stage='https://zgwxzfvvpqgdedyobwmg.supabase.co';
if(Deno.env.get('SUPABASE_URL')!==stage) throw Error('staging_project_required');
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
function currentPhase(i:any){
 if(!i)return 'author';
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
 return {id:c.id,site:c.site_id,occurredAt:p.occurredAt,kind:p.category,incident:p.reportDetails?.incidentHow||p.summary,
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
 const phase=currentPhase(i);
 if(!canSign(c,i,recipient,phase))fail(409,'turn_changed');
 const doc=snapshot(c,i,phase),hash=await digest(doc);
 const [row]=await tx`select id,expires_at>now() live from enl_signature_pilot.requests where incident_id=${c.id} and recipient=${recipient.id}
  and phase=${phase} and round=${doc.round} and digest=${hash} order by issued_at desc limit 1`;
 if(row?.live)return {name:recipient.name,token:await tokenFor(row.id)};
 const [made]=await tx`insert into enl_signature_pilot.requests(incident_id,recipient,phase,round,digest,snapshot,expires_at,issued_by)
 values(${c.id},${recipient.id},${phase},${doc.round},${hash},${tx.json(doc)},now()+interval '48 hours',${issuer}) returning id`;
 return {name:recipient.name,token:await tokenFor(made.id)};
}
async function signedTransition(tx:any,c:any,i:any,actor:any,phase:string,b:any){
 const now=new Date().toISOString();
 if(phase==='executive')return decide(tx,actor,{decision:b.decision,note:b.reason||'',expectedVersion:i._syncVersion,approvalRound:i.executiveApproval.round},i,c.site_id,now);
 const next=structuredClone(i||c.draft);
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
   if(!['field','worker'].includes(actor.role)||!actor.siteId)fail(403,'author_required');
   const how=text(b.incident,8000),date=text(b.date,10);
   if(!how||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)fail(400,'draft_invalid');
   const id='inc-sign-'+crypto.randomUUID();
   const draft={id,siteId:actor.siteId,status:'reported',category:b.category==='person'?'person':'property',occurredAt:date,summary:how,reportDetails:{incidentHow:how},photos:[],corrective:null};
   const [c]=await tx`insert into enl_signature_pilot.cases(id,site_id,cohort,author_id,draft) values(${id},${actor.siteId},${member.cohort},${actor.id},${tx.json(draft)}) returning *`;
   return {id,link:await issue(tx,c,null,actor,actor.id)};
  }
  const [req]=tokenId?await tx`select *,expires_at>now() live from enl_signature_pilot.requests where id=${tokenId} and recipient=${actor.id}`:[];
  if(tokenId&&!req)fail(403,'not_recipient');
  const id=req?.incident_id||text(b.id,100);
  const [c]=await tx`select * from enl_signature_pilot.cases where id=${id} and cohort=${member.cohort} for update`;
  if(!c)fail(404,'missing_case');
  const [stored]=await tx`select payload from enl_signature_pilot.enl_incident_shared where incident_id=${id}`,i=stored?.payload;
  if(!canAccess(c,i,actor))fail(403,'forbidden');
  const phase=currentPhase(i);
  if(operation==='links'){
   if(!phase)return {links:[]};
   let targets=[actor];
   if(actor.role==='safety'&&phase==='executive'){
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
   return {phase,state:i?.status||'draft',corrective:i?.corrective?.status||'',version:i?._syncVersion||0,receipts};
  }
  if(operation==='plan'||operation==='action'){
   if(!i||i.status!=='approved'||currentPhase(i)==='executive'||i._syncVersion!==b.version)fail(409,'turn_changed');
   const next=structuredClone(i);
   if(operation==='plan'){
    if(actor.role!=='safety')fail(403,'forbidden');
    next.corrective={...(next.corrective||{}),status:'planned',planDetail:text(b.plan,8000),ownerName:text(b.owner,100),dueDate:text(b.due,10)};
   }else{
    if(!['worker','field'].includes(actor.role)||c.author_id!==actor.id||c.site_id!==actor.siteId)fail(403,'forbidden');
    if(!/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[a-zA-Z0-9+/=]+$/.test(b.photo||'')||b.photo.length>700000)fail(400,'photo_required');
    next.corrective={...next.corrective,status:'submitted',actionDetail:text(b.result,8000),actionDate:text(b.day,10),actionOwner:actor.name,afterPhotos:[{name:'현장조치 사진',dataUrl:b.photo}]};
   }
   next._syncBaseVersion=i._syncVersion;next._syncMutationId=crypto.randomUUID();
   await saved(await pushOne(tx,actor,next,new Date().toISOString()));return {updated:true};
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
   return {updated:true};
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
  return {completed:true,...receipt};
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

Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 const allowed=['http://127.0.0.1:8729','http://localhost:8729','https://enl-signature-staging.sunlit-egret-8690.chatgpt.site'];
 const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':allowed.includes(origin)?origin:allowed[0],'Access-Control-Allow-Headers':'content-type, x-enl-session','Access-Control-Allow-Methods':'POST,OPTIONS'};
 const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(origin&&!allowed.includes(origin))return json({error:'origin_forbidden'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 try{
  if(Number(req.headers.get('content-length')||0)>800000)fail(413,'too_large');
  const raw=await req.text();if(raw.length>800000)fail(413,'too_large');
  let b;try{b=JSON.parse(raw)}catch{fail(400,'invalid_json')}
  if(typeof b?.action==='string'&&b.action.startsWith('account_'))return json(await account(b,req.headers.get('x-enl-session')||''));
  const actor=await sessions.verify(req.headers.get('x-enl-session')||'');if(!actor)fail(401,'login_required');
  return json(await handle(b,{...actor,proof:'staging_session',hasCredential:true}));
 }catch(e){const status=e.status||e.httpStatus||(e.code==='23505'?409:500);
  return json({error:status===500?'staging_error':e.code==='23505'?'signature_already_used':e.message},status);}
});
