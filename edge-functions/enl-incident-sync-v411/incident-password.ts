// Neither a link nor this single-purpose grant opens a general account session.
const terms='이앤엘 사고보고 전자서명 이용 동의\n본인은 통합앱 비밀번호로 본인을 확인한 뒤 문서를 검토하고 직접 작성한 자필서명을 본인의 전자서명으로 사용합니다. 회사는 해당 문서, 서명자, 서명과 시각, 인증 방법 및 동의 기록을 보관합니다.';
const hashPW=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,'0')).join('');
const hexPW=(v:any)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const badPW=(message='signature_expired',status=403):never=>{throw Object.assign(Error(message),{httpStatus:status})};
const samePW=(x:string,y:string)=>{let v=0;for(let n=0;n<64;n++)v|=x.charCodeAt(n)^y.charCodeAt(n);return v===0};
export function validInk(ink:any){
 if(!Array.isArray(ink)||!ink.length||ink.length>64)return false;
 let points=0,length=0,left=1000,right=0,top=460,bottom=0;
 for(const line of ink){
  if(!Array.isArray(line)||line.length<2||line.length%2||(points+=line.length/2)>3500)return false;
  for(let i=0;i<line.length;i+=2){
   const x=line[i],y=line[i+1];
   if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>1000||y<0||y>460)return false;
   if(i)length+=Math.hypot(x-line[i-2],y-line[i-1]);
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
 }
 return length>=60&&Math.max(right-left,bottom-top)>=32;
}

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
  ['발생 일시',d.occurredAt],['사고 구분',person?'대인':d.category==='property'?'대물':''],
  ['사고 유형',d.eventType],['장소',r.place],['보고자',d.historicalImport?.originalReporterName||d.historicalTransfer?.originalReporterName||d.reporterName],
  ['담당 기안자',d.pastReport?.drafterName],['담당 안전관리자',d.pastReport?.safetyManagerName],
  [person?'부상자':'작업자',person?r.injuredName||d.injuredName:r.workerName],['담당 업무',r.job||d.job],
  ['작업 내용',r.workAction],['사고 개요',d.summary],['사고 경위',r.incidentHow||r.incidentContent||r.generatedSummary],
  ['피해 대상',r.damagedItem],['피해 내용',r.damageDetail||r.injuryDetail],['진단명',r.diagnosis],['의사 소견',r.doctorOpinion],
  ['휴업 예상',person?leave[d.leaveEstimate||r.leaveEstimate]:''],
  ['진료비',person?cost(r.medicalCost,r.medicalCostPending):''],['진료비 상세',r.medicalCostDetail],
  ['복구 예상비',person?'':cost(r.repairCost,r.repairCostPending)],['견적 상세',r.repairCostDetail],
  ['초동 조치',d.immediateAction],['특이사항',r.specialNote],
  ['사고원인 분석',r.causeAnalysisNote||[r.environmentCause,r.behaviorCause,r.otherCause].filter(Boolean).join('\n')],
  ['근본 원인',c.rootCause!==r.causeAnalysisNote?c.rootCause:null],['최초 예방 대책',r.preventionPlan!==c.planDetail?r.preventionPlan:null],['재발방지 계획',c.planDetail],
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
export async function passwordFlow(sql:any,b:any,env:any,closing:any,executive:any,json:any){
 const accessing=b.action==='signature_access',change=b.action==='signature_change';
 const answer=await sql.begin(async(t:any)=>{
  let grant:any,jobId:string,viaLink=false;
  if(accessing){
   if(!hexPW(b.proof))badPW();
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
  const initial=!!policy?.initial||user.proof===await hashPW(current.phone.slice(-4));
  const tag=()=>hashPW(JSON.stringify([k,jobId,user.proof,policy?.changed_at]));
  if(grant&&(grant.credential_tag!==await tag()||grant.stage!==stage||initial!==change))badPW();
  if(accessing){
   await t`insert into private.enl_signature_limits(account_key) values(${k}) on conflict do nothing`;
   const [limit]=await t`select blocked_until>clock_timestamp() as locked from private.enl_signature_limits where account_key=${k} for update`;
   if(limit.locked)return {error:'signature_locked'};
   if(!samePW(b.proof,user.proof)){
    const [state]=await t`update private.enl_signature_limits set failures=(failures+1)%5,
      blocked_until=case when failures>=4 then clock_timestamp()+interval '15 minutes' else null end
      where account_key=${k} returning blocked_until`;
    return {error:state.blocked_until?'signature_locked':'signature_password'};
   }
   await t`update private.enl_signature_limits set failures=0,blocked_until=null where account_key=${k}`;
  }
  const version=grant?.source_version??d._syncVersion;
  const [source]=await t`select private.enl_talk_document(payload,${String(version)})::text as original from public.enl_incident_active where incident_id=${d.id}`;
  if(!source?.original)badPW();
  const digest=await hashPW(source.original);
  if(grant&&grant.source_hash!==digest)badPW();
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
   if(scope==='change')return {change:true,grant:ticket};
   const report=JSON.parse(source.original);
   let hqUpload=false;
   if(report.reporterId&&Array.isArray(report.photos)&&report.photos.some((f:any)=>typeof f?.path==='string'&&f.path.startsWith('incident/hq-'))){
    const [audit]=await t`select 1 as ok from public.enl_incident_audit where incident_id=${report.id}
      and site_id=${report.siteId} and action='create' and editor_role='safety' and editor_id=${report.reporterId} limit 1`;
    hqUpload=!!audit;
   }
   return {grant:ticket,stage,substitute:!!current.route?.substitute,site:current.site_name,person:actor.name,position:actor.position,
    terms:prior?null:terms,termsId:fingerprint,document:signDocument(report,hqUpload),
    note:stage==='safety'?d.officialRecord.signRequest.approvalNote||'':''};
  }
  if(!validInk(b.ink)||b.confirm!==true||b.termsId!==fingerprint||(!prior&&b.consent!==true))badPW('signature_confirm',400);
  const note=typeof b.note==='string'?b.note.trim():'',decision=b.decision;
  if(note.length>2000||exec&&(!['approve','reject'].includes(decision)||decision==='reject'&&!note)||!exec&&(decision!=='sign'||stage!=='safety'&&note))badPW('signature_confirm',400);
  const now=new Date().toISOString();
  const binding={type:exec?'executive':'closing',id:d.id,version,digest,note,cycle:job.cycle,
    ...(exec?{round:d.executiveApproval.round,decision}:{path:current.route})};
  const consent=prior?.consent_id||crypto.randomUUID(),received=prior?.received_at||now;
  const evidence={method:'password',channel:viaLink?'talk':'app',payload:JSON.stringify([jobId,k,'password',binding,{consent,fingerprint,received},b.ink,now])};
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
