import "../../signature-model.js";
// Neither a link nor this single-purpose grant opens a general account session.
const terms='이앤엘 사고보고 전자서명 이용 동의\n본인은 통합앱 비밀번호로 본인을 확인한 뒤 문서를 검토하고 직접 그리거나 본인 이름으로 선택한 서명을 본인의 전자서명으로 사용합니다. 회사는 해당 문서, 서명자, 서명과 시각, 인증 방법 및 동의 기록을 보관합니다.';
const hashPW=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,'0')).join('');
const hexPW=(v:any)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const badPW=(message='signature_expired',status=403):never=>{throw Object.assign(Error(message),{httpStatus:status})};
const samePW=(x:string,y:string)=>{let v=0;for(let n=0;n<64;n++)v|=x.charCodeAt(n)^y.charCodeAt(n);return v===0};
export const validInk=(globalThis as any).ENLSignature.validInk;

function signDocument(d:any,hqUpload=false){
 const r=d.reportDetails||{},c=d.corrective||{},person=d.category==='person';
 const cost=(raw:any,pending:boolean)=>{
  if(pending)return '확인 중';
  const s=String(raw??'').trim().replace(/,/g,'');
  return s&&Number.isFinite(Number(s))?Number(s).toLocaleString('ko-KR')+'원':s;
 };
 const leave:Record<string,string>={none:'휴업 없음',under3:'3일 미만','3plus':'3일 이상',longterm:'장기치료·중상 가능',unknown:'확인 중',fatal:'사망'};
 const timeUnknown=d.occurrenceTimeKnown===false||d.historicalImport?.occurrenceTimeKnown===false||d.historicalTransfer?.occurredTimeKnown===false;
 const fields=[
  ['발생 일시',d.occurredAt],['사고 구분',r.damageParty==='customer'?'고객 사고':person?'대인':d.category==='property'?'대물':''],
  ['사고 유형',d.eventType],['장소',r.place],['보고자',d.historicalImport?.originalReporterName||d.historicalTransfer?.originalReporterName||d.reporterName],
  ['담당 기안자',d.pastReport?.drafterName],['담당 안전관리자',d.pastReport?.safetyManagerName],
  ...(r.damageParty==='customer'?[[person?'피해 고객 수':'파손 수량',String(r.customerCount)+(person?'명':'개')]]:[]),
  [person?'부상자':'작업자',person?r.injuredName||d.injuredName:r.workerName],['담당 업무',r.job||d.job],
  ['작업 내용',r.workAction],['사고 개요',d.summary],['사고 경위',r.incidentHow||r.incidentContent||r.generatedSummary],
  ['피해 대상',r.damagedItem],['피해 내용',r.damageDetail||r.injuryDetail],['진단명',r.diagnosis],['의사 소견',r.doctorOpinion],
  ['휴업 예상',person?leave[d.leaveEstimate||r.leaveEstimate]:''],
  ['진료비',person?cost(r.medicalCost,r.medicalCostPending):''],['진료비 상세',r.medicalCostDetail],
  ['복구 예상비',person?'':cost(r.repairCost,r.repairCostPending)],['견적 상세',r.repairCostDetail],
  ['초동 조치',d.immediateAction],['특이사항',r.specialNote],
  ['사고원인 분석',[...new Set([r.environmentCause,r.behaviorCause,r.causeAnalysisNote,r.otherCause].filter(Boolean))].join('\n')],
  ['근본 원인',(globalThis as any).ENLIncidentCause.legacy(d)||null],['최초 예방 대책',r.preventionPlan!==c.planDetail?r.preventionPlan:null],['재발방지 계획',c.planDetail],
  ['조치 기한',c.dueDate],['조치 내용',c.actionDetail],['시행일',c.actionDate],['완료일',c.actionCompletedDate||c.completedDate],
  ['조치 담당자',c.actionOwner||c.ownerName],['추가 확인사항',c.additionalNotes],['제출자',c.submittedBy],
  ['검토 의견',c.status==='approved'?c.reviewNote:null]
 ].filter(([,v])=>typeof v==='string'&&v.trim());
 const files:any[]=[];
 for(const [kind,list] of [['사고',d.photos],['조치',c.afterPhotos]]){
  for(const file of Array.isArray(list)?list:[]){
   const path=file?.path,parts=typeof path==='string'?path.split('/'):[];
   const ext=parts.at(-1)?.match(/\.(png|jpe?g|webp|gif|pdf|xlsx)$/i)?.[1]?.toLowerCase();
   const safe=ext&&parts.every((s:string)=>s&&s!=='.'&&s!=='..'&&!/[\\%?#\x00-\x1f]/.test(s));
   const digest=parts.length===4&&/^[0-9a-f]{64}$/.test(file?.sha256)&&parts[3]==='sha256-'+file.sha256+'.'+ext;
   // HQ historical uploads are bound to the original safety reporter, creation audit and file digest.
   const owner=parts[1]==='site-'+d.siteId||
     (hqUpload&&kind==='사고'&&digest&&parts[1]==='hq-'+d.reporterId&&parts[2]===d.reporterId);
   const ok=safe&&parts.length>=3&&owner&&parts[0]===(kind==='사고'?'incident':'action')&&(ext!=='xlsx'||digest);
   const inline=typeof file==='string'?file:file?.dataUrl;
   files.push({kind,name:file?.name||'첨부자료',format:ok?ext:'image',path:ok?path:null,
     url:typeof inline==='string'&&/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(inline)?inline:null});
  }
 }
 return {fields,files,timeUnknown,investigating:r.causeAnalysisStatus==='investigating'};
}
// Only evidence paths on the locked report are eligible. Never sign a path from the browser.
async function signFiles(files:any[],env:any){
 const base=env.get('SUPABASE_URL'),key=env.get('SUPABASE_SERVICE_ROLE_KEY');
 return Promise.all(files.map(async f=>{
  let url=f.url;
  if(f.path&&key&&base?.startsWith('https://'))try{
   const path=f.path.split('/').map(encodeURIComponent).join('/');
   const r=await fetch(base+'/storage/v1/object/sign/enl-incident-files/'+path,{method:'POST',
     headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
     body:JSON.stringify({expiresIn:600}),signal:AbortSignal.timeout(6000)});
   if(r.ok){
    const j=await r.json();
    if(j.signedURL?.startsWith('/object/sign/enl-incident-files/'))url=base+'/storage/v1'+j.signedURL;
   }
  }catch{}
  return {name:f.name,kind:f.kind,format:f.format,url};
 }));
}
// A reusable sample is optional and never creates a signature or consent.
async function personalInk(tx:any,b:any,key:string,name:string){
 // Resolve the live membership on every request. Only the sample is shared.
 const writer=key,writerName=name;
 if(key.startsWith('site:')){
  const members=await tx`select * from private.enl_ink_members(${key},${name}) order by member`;
  if(members.length>1){
   await tx`select pg_advisory_xact_lock(hashtextextended(${members[0].member},281))`;
   const rows=await tx`select s.account_key,s.signer from private.enl_signature_templates s
    join private.enl_ink_members(${key},${name}) m on s.account_key=m.member and s.signer=m.member_name`;
   if(rows.length>1)badPW('signature_template_conflict',409);
   if(rows.length){
    if(b.op==='save'&&b.revision===null)badPW('signature_template_conflict',409);
    key=rows[0].account_key;name=rows[0].signer;
   }
  }
 }
 const reply=(row:any)=>({template:row?{ink:row.ink,revision:row.revision}:null});
 if(b.op==='load'){
  const [row]=await tx`select ink,revision from private.enl_signature_templates where account_key=${key} and signer=${name}`;
  return reply(row);
 }
 if(!['save','delete'].includes(b.op)||b.confirm!==true||!(b.revision===null||typeof b.revision==='string'&&/^[0-9a-f-]{36}$/.test(b.revision)))badPW('signature_confirm',400);
 if(b.op==='delete'){
  const [row]=await tx`delete from private.enl_signature_templates where account_key=${key} and signer=${name} and revision::text=${b.revision} returning revision`;
  if(!row)badPW('signature_template_conflict',409);
  return reply(null);
 }
 if(!validInk(b.ink)||(globalThis as any).ENLSignature.isOutline(b.ink))badPW('signature_confirm',400);
 const [row]=b.revision===null
  ?await tx`insert into private.enl_signature_templates(account_key,signer,ink) values(${key},${name},${tx.json(b.ink)}::jsonb)
     on conflict(account_key) do update set signer=excluded.signer,ink=excluded.ink,revision=gen_random_uuid(),updated_at=now()
     where enl_signature_templates.signer<>excluded.signer returning ink,revision`
  :await tx`update private.enl_signature_templates set account_key=${writer},signer=${writerName},ink=${tx.json(b.ink)}::jsonb,revision=gen_random_uuid(),updated_at=now()
    where account_key=${key} and signer=${name} and revision::text=${b.revision} returning ink,revision`;
 if(!row)badPW('signature_template_conflict',409);
 return reply(row);
}
async function sessionInk(tx:any,b:any){
 const a=b.actor;
 if(!hexPW(b.deviceSession)||!a||typeof a.id!=='string'||!a.id||!['worker','field','safety','executive','manager','final'].includes(a.role))badPW();
 const site=a.role==='worker'||a.role==='field',key=(a.role==='worker'?'worker:':site?'site:':'hq:')+a.id;
 const [session]=await tx`select 1 from private.enl_device_sessions where token_hash=${await hashPW(b.deviceSession)}
   and account_key=${key} and expires_at>clock_timestamp() for share`;
 if(!session)badPW();
 const [u]=site
  ?await tx`select p.name from public.enl_site_personnel p join public.enl_site_master m on p.site_id=m.site_id and m.active
    where p.personnel_id::text=${a.id} and p.active and p.site_id=${a.siteId||''} and p.access_role=${a.role} for share of p`
  :await tx`select name from public.enl_hq_users where user_id=${a.id} and active
    and (case when role='final' then 'manager' else role end)=${a.role==='final'?'manager':a.role} for share`;
 if(!u||u.name!==a.name)badPW();
 return personalInk(tx,b,key,u.name);
}

export async function passwordFlow(sql:any,b:any,env:any,closing:any,executive:any,json:any){
 const accessing=b.action==='signature_access',change=b.action==='signature_change';
 const answer=await sql.begin(async(t:any)=>{
  if(b.action==='signature_template')return sessionInk(t,b);
  let grant:any,jobId:string,viaLink=false;
  if(accessing){
   if(b.hintOnly!==true&&!hexPW(b.proof)&&!(b.token===undefined&&hexPW(b.inboxCheck)))badPW();
   if(typeof b.token==='string'&&/^[a-f0-9-]{36}$/.test(b.token)){
    viaLink=true;
    const [job]=await t`select id from private.enl_talk_jobs where token::text=${b.token}`;
    if(!job)badPW();jobId=job.id;
   }else{
    if(!hexPW(b.deviceSession)||typeof b.incidentId!=='string')badPW();
    const [job]=await t`select j.id from private.enl_device_sessions s join private.enl_talk_jobs j on j.actor_key=s.account_key
      join public.enl_incident_active i on i.incident_id=j.incident and i.payload#>>'{officialRecord,signRequest,cycle}'=j.cycle::text
      where s.token_hash=${await hashPW(b.deviceSession)} and s.expires_at>now() and j.incident=${b.incidentId}`;
    if(!job)badPW();jobId=job.id;
   }
  }else{
   if(!hexPW(b.grant))badPW();
   [grant]=await t`select * from private.enl_signature_grants where digest=${await hashPW(b.grant)} and expires>clock_timestamp() for update`;
   if(!grant||grant.scope!==(change?'change':'sign'))badPW();
   jobId=grant.job;viaLink=grant.via_link;
  }
  const [job]=await t`select id,actor_key,recipient,incident,stage,cycle from private.enl_talk_jobs where id=${jobId}::uuid`;
  if(!job)badPW();
  const k=job.actor_key,id=k.slice(k.indexOf(':')+1),hq=k.startsWith('hq:');
  const [row]=await t`select site_id,payload from public.enl_incident_active where incident_id=${job.incident} for update`;
  const d=row?.payload;
  if(!d||row.site_id!==d.siteId||job.incident!==d.id||d.officialRecord?.signRequest?.cycle!==job.cycle)badPW();
  const [user]=hq?await t`select name,position,role,password_hash as proof from public.enl_hq_users where user_id=${id} and active for update`
   :await t`select name,job_title as position,access_role as role,pin_hash as proof from public.enl_site_personnel where personnel_id::text=${id} and active and site_id=${d.siteId} for update`;
  if(!user||user.name!==job.recipient||!hexPW(user.proof))badPW();
  const [current]=await t`select private.enl_talk_phone(j.actor_key,j.recipient,i.site_id,j.stage) as phone,j.phone_hash,
    private.enl_closing_step(i.payload,j.actor_key) as route,s.site_name from private.enl_talk_jobs j
    join public.enl_incident_active i on i.incident_id=j.incident join public.enl_site_master s on s.site_id=i.site_id and s.active
    where j.id=${jobId}::uuid and j.state<>'cancelled' and private.enl_talk_current(i.payload,j)
    and (not ${viaLink}::boolean or (j.state in ('accepted','sending','unknown') and j.queued_at>clock_timestamp()-interval '7 days')) for update of j`;
  if(!current||!current.phone||await hashPW(current.phone)!==current.phone_hash)badPW();
  const exec=['executive','president'].includes(job.stage),stage=exec?job.stage:current.route.stage;
  if(exec?user.role!=='executive'||!d.executiveApproval?.roster?.some((u:any)=>u.id===id&&u.name===user.name):
    !current.route.canSign||user.role!==(stage==='safety'?'safety':'field')||d.officialRecord.signRequest.names?.[stage]!==user.name)badPW();
  const actor={id,name:user.name,role:user.role,position:user.position,siteId:hq?'':d.siteId};
  const [policy]=await t`select initial,changed_at from private.enl_password_schedule where account_key=${k}`;
  const phoneInitial=user.proof===await hashPW(current.phone.slice(-4));
  // Reuse the same link, session and approval checks. No grant or attempt on a hint request.
  if(accessing&&b.hintOnly===true)return {phoneInitial};
  const initial=!!policy?.initial||phoneInitial;
  const tag=()=>hashPW(JSON.stringify([k,jobId,user.proof,policy?.changed_at]));
  if(grant&&(grant.credential_tag!==await tag()||grant.stage!==stage||initial!==change))badPW();
  let inboxCheck:string|undefined, verifiedAt=null, checkUntil=null;
  if(accessing){
   await t`insert into private.enl_signature_limits(account_key) values(${k}) on conflict do nothing`;
   const [limit]=await t`select blocked_until>clock_timestamp() as locked from private.enl_signature_limits where account_key=${k} for update`;
   if(limit.locked)return {error:'signature_locked'};
   if(!hexPW(b.proof)){
    if(viaLink||initial)badPW();
    const [check]=await t`select verified_at,expires from private.enl_inbox_verifications
     where digest=${await hashPW(b.inboxCheck)} and actor_key=${k} and session_hash=${await hashPW(b.deviceSession)}
      and expires>clock_timestamp() and credential_tag=${await hashPW(JSON.stringify([k,user.proof,policy?.changed_at]))}
      and ${jobId}::uuid=any(jobs)`;
    if(!check)badPW();
    verifiedAt=check.verified_at;checkUntil=check.expires;
   }else if(!samePW(b.proof,user.proof)){
    const [state]=await t`update private.enl_signature_limits set failures=(failures+1)%5,
      blocked_until=case when failures>=4 then clock_timestamp()+interval '15 minutes' else null end
      where account_key=${k} returning blocked_until`;
    return {error:state.blocked_until?'signature_locked':'signature_password'};
   }
   if(!verifiedAt)await t`update private.enl_signature_limits set failures=0,blocked_until=null where account_key=${k}`;
   if(!viaLink&&!initial&&!verifiedAt&&b.verifyInbox===true){
    inboxCheck=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
    const sessionHash=await hashPW(b.deviceSession);
    await t`delete from private.enl_inbox_verifications where expires<=now() or session_hash=${sessionHash}`;
    const [check]=await t`insert into private.enl_inbox_verifications(digest,session_hash,actor_key,credential_tag,jobs)
      select ${await hashPW(inboxCheck)},${sessionHash},${k},${await hashPW(JSON.stringify([k,user.proof,policy?.changed_at]))},
       array(select j.id from private.enl_talk_jobs j join public.enl_incident_active i on i.incident_id=j.incident
        where j.actor_key=${k} and j.state<>'cancelled' and private.enl_talk_current(i.payload,j))
      returning verified_at,expires`;
    verifiedAt=check.verified_at;checkUntil=check.expires;
   }
  }
  const version=grant?.source_version??d._syncVersion;
  const [source]=await t`select private.enl_talk_document(payload,${String(version)})::text as original,
    exists(select 1 from private.enl_preapproved_transfers x where x.incident_id=a.incident_id)
    and (a.payload#>>'{bulkInvalidation,active}') is distinct from 'true' as preapproved
    from public.enl_incident_active a where a.incident_id=${d.id}`;
  if(!source?.original)badPW();
  const digest=await hashPW(source.original);
  if(grant&&grant.source_hash!==digest)badPW();
  // A valid, document-bound sign grant may manage only its signer's sample.
  // Preview and template changes must not consume the single-use submit grant.
  if(b.action==='signature_template_grant')return personalInk(t,b,k,user.name);
  if(grant)await t`delete from private.enl_signature_grants where digest=${grant.digest}`;
  if(change){
   if(!hexPW(b.nextProof)||b.nextProof===user.proof||b.nextProof===await hashPW(current.phone.slice(-4)))badPW('signature_new_password',400);
   if(hq)await t`update public.enl_hq_users set password_hash=${b.nextProof},updated_at=now(),updated_by_id=${id},updated_by_role=${actor.role} where user_id=${id}`;
   else await t`update public.enl_site_personnel set pin_hash=${b.nextProof},updated_at=now(),updated_by_id=${id},updated_by_role=${actor.role},updated_by_position=${actor.position} where personnel_id::text=${id}`;
   user.proof=b.nextProof;
   const [updated]=await t`select changed_at,initial from private.enl_password_schedule where account_key=${k}`;
   if(!updated||updated.initial||!policy)badPW();
   policy.changed_at=updated.changed_at;
  }
  const fingerprint=await hashPW(terms),affiliation=hq?'본사':current.site_name;
  const [prior]=await t`select consent_id,received_at from private.enl_password_receipts
   where account_key=${k} and signer=${user.name} and fingerprint=${fingerprint} order by received_at limit 1`;
  if(accessing||change){
   const scope=initial&&!change?'change':'sign',ticket=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
   await t`delete from private.enl_signature_grants where expires<now()-interval '1 hour'`;
   await t`insert into private.enl_signature_grants(digest,job,scope,stage,source_version,source_hash,credential_tag,via_link)
    values(${await hashPW(ticket)},${jobId}::uuid,${scope},${stage},${version},${digest},${await tag()},${viaLink})`;
   if(verifiedAt)await t`update private.enl_signature_grants set verified_at=${verifiedAt},expires=${checkUntil} where digest=${await hashPW(ticket)}`;
   if(scope==='change')return {change:true,grant:ticket};
   const report=JSON.parse(source.original);
   let hqUpload=false;
   if(report.reporterId&&Array.isArray(report.photos)&&report.photos.some((f:any)=>typeof f?.path==='string'&&f.path.startsWith('incident/hq-'))){
    const [audit]=await t`select 1 as ok from public.enl_incident_audit where incident_id=${report.id}
      and site_id=${report.siteId} and action='create' and editor_role='safety' and editor_id=${report.reporterId} limit 1`;
    hqUpload=!!audit;
   }
   return {grant:ticket,inboxCheck,checkUntil,stage,substitute:!!current.route?.substitute,site:current.site_name,person:actor.name,position:actor.position,
    terms:prior?null:terms,termsId:fingerprint,document:{...signDocument(report,hqUpload),previouslyApprovedTransfer:source.preapproved===true},
    note:stage==='safety'?d.officialRecord.signRequest.approvalNote||'':''};
  }
  if(!(globalThis as any).ENLSignature.matches(user.name,b.signatureStyle,b.ink)||b.confirm!==true||b.termsId!==fingerprint||(!prior&&b.consent!==true))badPW('signature_confirm',400);
  const note=typeof b.note==='string'?b.note.trim():'',decision=b.decision;
  if(note.length>2000||exec&&(!['approve','reject'].includes(decision)||decision==='reject'&&!note)||!exec&&(decision!=='sign'||stage!=='safety'&&note))badPW('signature_confirm',400);
  const now=new Date().toISOString();
  const binding={type:exec?'executive':'closing',id:d.id,version,digest,note,cycle:job.cycle,
    ...(exec?{round:d.executiveApproval.round,decision}:{path:current.route})};
  const consent=prior?.consent_id||crypto.randomUUID(),received=prior?.received_at||now;
  const evidence={method:'password',signatureStyle:b.signatureStyle??0,channel:viaLink?'talk':'app',payload:JSON.stringify([jobId,k,'password',binding,{consent,fingerprint,received},b.ink,now,b.signatureStyle??0])};
  const inkRef=await hashPW(evidence.payload);
  await t`insert into private.enl_password_receipts(ink_ref,job,stage,account_key,signer,affiliation,verified_at,consumed_at,binding,signed_source,evidence,fingerprint,terms_text,consent_id,received_at)
    values(${inkRef},${jobId}::uuid,${stage},${k},${user.name},${affiliation},${grant.verified_at},${now},${t.json(binding)}::jsonb,
    ${source.original},${t.json(evidence)}::jsonb,${fingerprint},${terms},${consent}::uuid,${received})`;
  await t`select set_config('enl.actor',${JSON.stringify({id,role:actor.role})},true)`;
  const proof={authentication:'password',inkRef};
  const after=exec?await executive(t,d,actor,note,decision,now,proof):await closing(t,d,actor,note,current.route,digest,now,proof);
  return {finished:true,closed:after.status==='closed',next:stage==='author'&&current.route?.substitute};
 });
 if(answer.error)return json({ok:false,message:answer.error},answer.error==='signature_locked'?429:403);
 if(answer.document)answer.document.files=await signFiles(answer.document.files,env);
 return json({ok:true,...answer});
}
