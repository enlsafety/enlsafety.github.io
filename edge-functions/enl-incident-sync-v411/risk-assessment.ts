import "../../signature-model.js";
import "../../risk-flow.js";
const riskFlow=(globalThis as any).enlRiskFlow;
import riskTemplates from "./risk-templates.json" with { type: "json" };
const riskReviewPeriod=()=>{const d=new Date(Date.now()+9*3600000);return d.getUTCFullYear()+'-'+(d.getUTCMonth()<6?1:2)};
const isText=(value:unknown,max:number)=>typeof value==='string'&&!!value.trim()
  &&value.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(value);

export async function riskRequest(sql:any,actor:any,body:any,reply:any){
  const field=actor.role==='field';
  if(!['field','safety','manager','executive'].includes(actor.role))
    return reply({ok:false,message:'forbidden'},403);
  if(body.action==='platform_risk_list'){
    const visible=field?sql`s.site_id=${actor.siteId}`:sql`true`;
    const sites=await sql`select s.site_id,s.site_name,coalesce(f.display_name,s.site_name) as folder_name,
       f.revision as folder_revision,s.active from public.enl_site_master s
       join private.enl_risk_folders f using(site_id)
       where ${visible} and s.site_id<>'site-hq' and not f.deleted
       order by (s.active is false),s.site_name,s.site_id`;
    const candidates=actor.role==='safety'&&body.manageFolders===true
      ?await sql`select s.site_id,s.site_name,coalesce(f.revision,0) as folder_revision
        from public.enl_site_master s left join private.enl_risk_folders f using(site_id)
        where s.site_id<>'site-hq' and (f.site_id is null or f.deleted)`
      :[];
    const collator=new Intl.Collator('ko-KR',{numeric:true,sensitivity:'base'});
    sites.sort((a:any,b:any)=>collator.compare(a.folder_name,b.folder_name)||collator.compare(a.site_name,b.site_name));
    candidates.sort((a:any,b:any)=>collator.compare(a.site_name,b.site_name));
    if(body.includeTasks===true){
      const [common]=await sql`select max(revision) filter(where decision='approve') approved,max(revision) filter(where decision is null) pending,
       max(created_at) filter(where decision is null) requested,
       max(reviewed_at) filter(where decision='awaiting_release' and author_id=${actor.id}) waiting from private.enl_risk_rules`;
      const confirmed=common.approved?await sql`select site_id from private.enl_risk_ack s where ${visible} and revision=${common.approved}`:[];
      const latest=await sql`select site_id,kind,period,template_id,state,approved_period,phase,saved_at,day,
        (state<>'completed' and exists(select 1 from jsonb_array_elements(content->'rows') a
          where a->>'level' in ('상','중') and a->>'excluded'='false' and
           (coalesce(a->>'doneDate','')='' or coalesce(a->>'actual','')='' or a->>'residual' is distinct from '하'
           or coalesce(content#>>'{flow,checked}','')<a->>'doneDate' or coalesce(content#>>'{flow,checkers}','')=''))) needs_fix
        from (select distinct on(r.site_id,r.kind,r.period,r.template_id) r.site_id,r.kind,r.period,r.template_id,r.state,r.approved_period,r.content,r.content->>'phase' phase,r.saved_at,r.content->>'assessmentDate' as day
          from private.enl_risk_records r join public.enl_site_master s using(site_id)
          where ${visible}
          order by r.site_id,r.kind,r.period,r.template_id,r.revision desc) current_records`;
      for(const site of sites){
        const allRecords=latest.filter((r:any)=>r.site_id===site.site_id);
        const year=new Date(Date.now()+32400000).toISOString().slice(0,4);
        const records=allRecords.filter((r:any)=>r.kind!=='regular'||r.period===year);
        const initial=records.filter((r:any)=>r.kind==='initial');
        const kinds=['initial'];
        if(records.some((r:any)=>r.kind==='regular')||!initial.length||initial.some((r:any)=>!r.day||r.day.slice(0,4)<year))kinds.push('regular');
        if(records.some((r:any)=>r.kind==='event'))kinds.push('event');
        site.documentStates=Object.fromEntries(kinds.map(kind=>{
          const group=records.filter((r:any)=>r.kind===kind);
          return [kind,!group.length?'empty':group.every((r:any)=>r.state==='completed'&&(r.phase==='final'||r.approved_period===riskReviewPeriod()))?'approved':'progress'];
        }));
        site.needsFix=allRecords.some((r:any)=>r.needs_fix);
        site.awaitingReview=allRecords.some((r:any)=>['chief','review','president'].includes(r.phase));
        const ack=confirmed.some((r:any)=>r.site_id===site.site_id);
        site.ruleStatus=ack?'서명 완료':common.approved?'시행 중 · 서명 대기':common.waiting?'현장 배포 대기':!field&&common.pending?'사장 승인 대기':'공통규정 미등록';
        if(common.approved)site.documentStates.rules=ack?'approved':'progress';
        site.tasks=site.active===false?0:Object.values(site.documentStates).filter(s=>s!=='approved').length;
        const needed=actor.role==='safety'?'review':field&&actor.position==='현장소장'?'chief':actor.role==='executive'&&actor.position.replace(/\s/g,'')==='사장'?'president':'none';
        site.pending=allRecords.filter((r:any)=>r.phase===needed).map((r:any)=>({kind:r.kind,period:r.period,template:r.template_id,day:r.day,at:r.saved_at}));
        if(site.active&&needed==='chief'&&common.approved&&!ack)site.pending.push({kind:'rules'});
        if(needed==='president'&&common.pending&&site===sites.find((s:any)=>s.active!==false))site.pending.push({kind:'rules',common:true,day:'전자서명 요청',at:common.requested});
        if(needed==='review'&&common.waiting&&site===sites.find((s:any)=>s.active!==false))site.pending.push({kind:'rules',common:true,day:'현장 배포 대기',at:common.waiting});
      }
    }
    return reply({ok:true,sites,candidates});
  }
  if(!body.action.startsWith('platform_risk_folder_'))return evaluationRequest(sql,actor,body,reply);
  if(actor.role!=='safety')return reply({ok:false,message:'forbidden'},403);
  const action=body.action.slice('platform_risk_folder_'.length);
  const siteId=body.siteId,name=typeof body.name==='string'?body.name.trim():'';
  if(!['create','rename','delete'].includes(action)||!isText(siteId,128)
      ||!Number.isInteger(body.folderRevision)||body.folderRevision<0
      ||(action!=='delete'&&!isText(name,72)))
    return reply({ok:false,message:'invalid_folder'},400);
  return sql.begin(async(tx:any)=>{
    // This lock is scoped to risk folders and never locks the organization module.
    await tx`select pg_advisory_xact_lock(hashtextextended(${siteId},2912))`;
    const [site]=await tx`select site_name from public.enl_site_master
      where site_id=${siteId} and site_id<>'site-hq' for share`;
    if(!site)return reply({ok:false,message:'site_unavailable'},404);
    const [folder]=await tx`select deleted,revision from private.enl_risk_folders
      where site_id=${siteId} for update`;
    if((folder?.revision??0)!==body.folderRevision
       ||(action==='create'?!folder?.deleted&&!!folder:!folder||folder.deleted))
      return reply({ok:false,message:'folder_changed'},409);
    if(action==='delete'){
      await tx`update private.enl_risk_folders set deleted=true,revision=revision+1 where site_id=${siteId}`;
    }else{
      await tx`insert into private.enl_risk_folders(site_id,display_name)
        values(${siteId},${name===site.site_name?null:name})
        on conflict(site_id) do update set
          deleted=false,display_name=excluded.display_name,revision=enl_risk_folders.revision+1`;
    }
    return reply({ok:true});
  });
}

const riskText=(v:any,max=2000)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const riskDate=(v:any)=>v===''||typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const photoId=(v:any)=>v===''||typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function riskDefault(book:any){
 return {assessmentDate:'',openingDate:'',evaluator:'',target:'',notes:'',
  rows:book.sections.flatMap((s:any)=>s.rows.map((r:any)=>({...r,section:s.name}))),
  improvements:Array.from({length:3},()=>({number:'',process:'',task:'',hazard:'',measure:'',date:'',reviewer:'',beforePhoto:'',afterPhoto:''}))};
}
export function riskContent(value:any,book:any,complete:boolean,kind:string,period:string){
 if(!value||!['assessmentDate','openingDate'].every(k=>riskDate(value[k]))||!['evaluator','target','notes'].every(k=>riskText(value[k]))
   ||!Array.isArray(value.rows)||value.rows.length<1||value.rows.length>300||!Array.isArray(value.improvements)||value.improvements.length!==3)return null;
 const ids=new Set();
 for(const row of value.rows){
  if(!row||!riskText(row.id,100)||!row.id||ids.has(row.id)||!Number.isInteger(row.number)||row.number<1||row.number>9999
   ||!['section','process','task','hazard','measure','owner','excludeReason'].every(k=>riskText(row[k]))
   ||!['','상','중','하'].includes(row.level)||typeof row.excluded!=='boolean'||!riskDate(row.dueDate)||!riskDate(row.doneDate))return null;
  const fixed=book.sections.flatMap((s:any)=>s.rows.map((r:any)=>({...r,section:s.name}))).find((r:any)=>r.id===row.id);
  if(fixed?(fixed.section!==row.section||fixed.number!==row.number||fixed.process!==row.process):(!row.id.startsWith('custom-')||!book.sections.some((s:any)=>s.name===row.section)))return null;
  if(!riskText(row.actual??'')||!['','상','중','하'].includes(row.residual??''))return null;
  ids.add(row.id);
  if(complete&&(row.excluded?!row.excludeReason.trim():!row.level||!row.task.trim()||!row.hazard.trim()||(['상','중'].includes(row.level)&&(!row.measure.trim()||!row.owner.trim()||!row.dueDate))))return null;
 }
 // Base rows remain available; non-applicable work is explicitly excluded with a reason.
 if(book.sections.some((s:any)=>s.rows.some((r:any)=>!ids.has(r.id))))return null;
 for(const r of value.improvements){if(!r||!['number','process','task','hazard','measure','reviewer'].every(k=>riskText(r[k]))||!riskDate(r.date)||!photoId(r.beforePhoto)||!photoId(r.afterPhoto))return null;}
 if(complete&&(!value.assessmentDate||!value.evaluator.trim()||!value.rows.some((r:any)=>!r.excluded)))return null;
 if(kind==='regular'&&value.assessmentDate&&value.assessmentDate.slice(0,4)!==period)return null;
 // Opening date is an explicit user input; do not infer it from a current contract.
 const rowKeys=['id','number','section','process','task','hazard','level','measure','dueDate','doneDate','owner','excluded','excludeReason','actual','residual'];
 const improvementKeys=['number','process','task','hazard','measure','date','reviewer','beforePhoto','afterPhoto'];
 return {assessmentDate:value.assessmentDate,openingDate:value.openingDate,evaluator:value.evaluator,target:value.target,notes:value.notes,
  rows:value.rows.map((r:any)=>Object.fromEntries(rowKeys.map(k=>[k,r[k]]))),improvements:value.improvements.map((r:any)=>Object.fromEntries(improvementKeys.map(k=>[k,r[k]])))};
}
async function evaluationRequest(sql:any,actor:any,body:any,reply:any){
 const siteId=body.siteId,kind=body.kind,period=body.period;
 if(body.common===true&&actor.role!=='field'&&body.action.startsWith('platform_risk_rule_'))
  return riskRules(sql,actor,body,reply,body.action.slice('platform_risk_'.length),actor.role==='executive'&&actor.position.replace(/\s/g,'')==='사장');
 if(!isText(siteId,128)||actor.role==='field'&&siteId!==actor.siteId)return reply({ok:false,message:'forbidden'},403);
 const [site]=await sql`select s.site_id,s.site_name,s.active,f.revision as folder_revision from public.enl_site_master s join private.enl_risk_folders f using(site_id) where s.site_id=${siteId} and not f.deleted`;
 if(!site)return reply({ok:false,message:'site_unavailable'},404);
 const action=body.action.slice('platform_risk_'.length);
 const president=actor.role==='executive'&&actor.position.replace(/\s/g,'')==='사장';
 const canWrite=['field','safety'].includes(actor.role);
 if(action.startsWith('rule_'))return riskRules(sql,actor,body,reply,action,president);
 if(action==='overview'){
  const rows=await sql`select distinct on(kind,period,template_id) kind,period,template_id,revision,state,actor_name,saved_at,approved_period,
    content->>'phase' phase,content->>'target' target,content->>'assessmentDate' as day,content#>>'{flow,incident}' incident,
    content#>>'{flow,reason}' reason,content#>>'{flow,checked}' checked,content#>>'{flow,checkers}' checkers,content#>>'{flow,delay}' delay,
    (select jsonb_agg(jsonb_build_object('number',a->>'number','task',a->>'task','level',a->>'level','owner',a->>'owner','due',a->>'dueDate','done',a->>'doneDate','residual',a->>'residual','actual',a->>'actual')) from jsonb_array_elements(content->'rows') a where a->>'level' in ('상','중') and a->>'excluded'='false') fixes
    from private.enl_risk_records where site_id=${siteId} order by kind,period,template_id,revision desc`;
  const incidents=canWrite?await sql`select incident_id id,payload->>'occurredAt' as day,payload->>'category' category,payload->>'eventType' event,
   payload->>'status' status,payload->'pastReport' is not null past
   from public.enl_incident_active where site_id=${siteId} and payload->>'status' in ('reported','approved','closed','supplement','supplement_submitted')
   and coalesce(payload#>>'{bulkInvalidation,active}','false')<>'true' order by created_at desc`:[];
  return reply({ok:true,rows,incidents});
 }
 if(!((kind==='initial'&&period==='initial')||(kind==='regular'&&typeof period==='string'&&/^[12][0-9]{3}$/.test(period))||(kind==='event'&&riskUUID(period))))return reply({ok:false,message:'invalid_period'},400);
 const where=sql`site_id=${siteId} and kind=${kind} and period=${period}`;
 if(body.action==='platform_risk_documents'){
  const records=await sql`select distinct on (template_id) template_id,revision,state,saved_at,actor_name,approved_period,content->>'phase' phase from private.enl_risk_records where ${where} order by template_id,revision desc`;
  const years=await sql`select distinct period from private.enl_risk_records where site_id=${siteId} and kind='regular' order by period desc`;
  return reply({ok:true,site,records:records.map((r:any)=>({...r,approved:r.approved_period===riskReviewPeriod()})),years:years.map((r:any)=>r.period),templates:riskTemplates.books.map(b=>({id:b.id,name:b.name,count:b.sections.reduce((n,s)=>n+s.rows.length,0)}))});
 }
 const book=riskTemplates.books.find(b=>b.id===body.templateId);
 if(!book)return reply({ok:false,message:'invalid_template'},400);
 if(['sign_list','sign_create'].includes(action))return riskSigns(sql,actor,body,reply,action,book);
 if(body.action==='platform_risk_open'){
  const history=await sql`select revision,state,saved_at,actor_name,content->>'phase' phase from private.enl_risk_records where ${where} and template_id=${book.id} order by revision desc`;
  const revision=body.revision??history[0]?.revision??0;
  if(!Number.isInteger(revision)||revision<0)return reply({ok:false,message:'invalid_revision'},400);
  const [doc]=revision?await sql`select * from private.enl_risk_records where ${where} and template_id=${book.id} and revision=${revision}`:[];
  if(revision&&!doc)return reply({ok:false,message:'record_unavailable'},404);
  const content=doc?.content||riskDefault(book),ids=content.improvements.flatMap((r:any)=>[r.beforePhoto,r.afterPhoto]).filter(Boolean);
  const photos=ids.length?await sql`select id,mime,replace(encode(bytes,'base64'),E'\\n','') as base64 from private.enl_risk_photos where site_id=${siteId} and id in (select jsonb_array_elements_text(${sql.json(ids)}::jsonb))`:[];
  const [previous]=kind==='regular'&&!revision?await sql`select content,period from private.enl_risk_records where site_id=${siteId} and template_id=${book.id} and state='completed' and (kind='initial' or (kind='regular' and period<${period})) order by saved_at desc limit 1`:[];
  const [common]=await sql`select r.revision,a.actor,a.detail from private.enl_risk_rules r
   left join private.enl_risk_ack a on a.revision=r.revision and a.site_id=${siteId}
   where r.decision='approve' order by r.revision desc limit 1`;
  if(!doc&&common){
   content.flow??={};
   content.flow.rule='위험성평가 실시규정 제'+common.revision+'판 (본사 공통)';
  }
  const ack=common?.actor?common:null;
  return reply({ok:true,ack,activeRule:common?.revision||null,chief:actor.role==='field'&&actor.position==='현장소장',previous:previous?{period:previous.period,rows:previous.content.rows}:null,president,site,template:{id:book.id,name:book.name,version:riskTemplates.version},document:doc?{revision:doc.revision,approved:doc.approved_period===riskReviewPeriod(),state:doc.state,saved_at:doc.saved_at,actor_name:doc.actor_name,content}:{revision:0,state:'draft',content},history,photos,latestRevision:history[0]?.revision||0});
 }
 if(['approve','return','chief','reopen'].includes(action)){
  if(!['safety','executive','field'].includes(actor.role)||action==='approve'&&actor.role!=='safety'&&!president||action==='return'&&actor.role!=='safety'&&!president||action==='reopen'&&actor.role!=='safety'||action==='chief'&&!(actor.role==='field'&&actor.position==='현장소장'))return reply({ok:false,message:'forbidden'},403);
  if(!Number.isInteger(body.revision)||body.revision<1||!Number.isInteger(body.folderRevision))return reply({ok:false,message:'invalid_revision'},400);
  return sql.begin(async(tx:any)=>{
   await tx`select pg_advisory_xact_lock(hashtextextended(${siteId},2912))`;
   const [folder]=await tx`select revision,deleted from private.enl_risk_folders where site_id=${siteId} for update`;
   if(!folder||folder.deleted||folder.revision!==body.folderRevision)return reply({ok:false,message:'folder_changed'},409);
   const [last]=await tx`select * from private.enl_risk_records where ${where} and template_id=${book.id} order by revision desc limit 1`;
   if(!last||last.revision!==body.revision)return reply({ok:false,message:'record_changed'},409);
   const c=last.content,stage=c.phase,reason=body.reason||'';
   const legacy=!stage&&last.state==='completed';
   const allowed=action==='reopen'?stage==='final'||legacy:action==='chief'?stage==='chief':president?stage==='president':stage==='review'||(stage==='chief'&&action==='return');
   if(!allowed)return reply({ok:false,message:'record_changed'},409);
   const back=['return','reopen'].includes(action);
   if(back&&!isText(reason,500))return reply({ok:false,message:'reason_required'},400);
   if(!back&&riskFlow.issues(c,kind,period).some(Boolean))return reply({ok:false,message:'invalid_record'},400);
   const revision=last.revision+1;
   c.phase=back?'draft':stage==='chief'?'review':president?'final':'president';
   c.log=[...(c.log||[]),riskMark(actor,action,revision,back?reason:'')];
   const final=c.phase==='final';
   await tx`insert into private.enl_risk_records(site_id,kind,period,template_id,revision,template_version,content,state,actor_id,actor_name,approved_period)
     values(${siteId},${kind},${period},${book.id},${revision},${last.template_version},${tx.json(c)},${final?'completed':'draft'},${actor.id},${actor.name},${final?riskReviewPeriod():null})`;
   return reply({ok:true,revision});
  });
 }
 if(body.action!=='platform_risk_save')return reply({ok:false,message:'unknown_action'},400);
 if(!['field','safety'].includes(actor.role))return reply({ok:false,message:'forbidden'},403);
 if(!Number.isInteger(body.revision)||body.revision<0||!Number.isInteger(body.folderRevision)||!['draft','submit'].includes(body.state))return reply({ok:false,message:'invalid_record'},400);
 const content=riskContent(body.content,book,body.state==='submit',kind,period);
 if(!content)return reply({ok:false,message:'invalid_record'},400);
 const flow=body.content.flow||{};
 if(typeof flow!=='object'||Array.isArray(flow))return reply({ok:false,message:'invalid_record'},400);
 const c:any=content;
 c.flow={};
 for(const key of Object.keys(riskFlow.labels)){
   const v=flow[key]??'';
   if(!riskText(v)||(['plan','checked'].includes(key)&&!riskDate(v))||(['start','notice','share','restart'].includes(key)&&v&&(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)||!riskDate(v.slice(0,10)))))return reply({ok:false,message:'invalid_record'},400);
   c.flow[key]=v;
 }
 const submit=body.state==='submit';
 if(submit&&riskFlow.issues(c,kind,period).some(Boolean))return reply({ok:false,message:'invalid_record'},400);
 if(c.flow.incident){
   if(kind!=='event'||!isText(c.flow.incident,160))return reply({ok:false,message:'invalid_record'},400);
   const [related]=await sql`select 1 from public.enl_incident_active where site_id=${siteId} and incident_id=${c.flow.incident} and coalesce(payload#>>'{bulkInvalidation,active}','false')<>'true'`;
   if(!related)return reply({ok:false,message:'invalid_incident'},409);
 }
 const refs=[...new Set(content.improvements.flatMap((r:any)=>[r.beforePhoto,r.afterPhoto]).filter(Boolean))];
 const inputs=body.photos??[];if(!Array.isArray(inputs)||inputs.length>6)return reply({ok:false,message:'invalid_photo'},400);
 const photos=[];
 for(const p of inputs){
  if(!p||!refs.includes(p.id)||!['image/jpeg','image/png'].includes(p.mime)||typeof p.base64!=='string'||p.base64.length>466668||! /^[A-Za-z0-9+/]+={0,2}$/.test(p.base64))return reply({ok:false,message:'invalid_photo'},400);
  const bytes=Uint8Array.from(atob(p.base64),(c:string)=>c.charCodeAt(0));
  if(bytes.length>350000||bytes.length<24||!(p.mime==='image/png'?[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v):bytes[0]===255&&bytes[1]===216&&bytes[2]===255))return reply({ok:false,message:'invalid_photo'},400);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
  if(digest!==p.id)return reply({ok:false,message:'invalid_photo'},400);
  photos.push(p);
 }
 return sql.begin(async(tx:any)=>{
  // Same folder lock serializes document saves and folder hide/rename safely.
  await tx`select pg_advisory_xact_lock(hashtextextended(${siteId},2912))`;
  const [folder]=await tx`select revision,deleted from private.enl_risk_folders where site_id=${siteId} for update`;
  if(!folder||folder.deleted)return reply({ok:false,message:'site_unavailable'},404);
  if(folder.revision!==body.folderRevision)return reply({ok:false,message:'folder_changed'},409);
  const [last]=await tx`select revision,content,state from private.enl_risk_records where ${where} and template_id=${book.id} order by revision desc limit 1`;
  if((last?.revision||0)!==body.revision||last?.state==='completed'||last?.content.phase&&last.content.phase!=='draft')return reply({ok:false,message:'record_changed'},409);
  const existing=refs.length?await tx`select id from private.enl_risk_photos where site_id=${siteId} and id in (select jsonb_array_elements_text(${tx.json(refs)}::jsonb))`:[];
  if(refs.some(id=>!existing.some((p:any)=>p.id===id)&&!photos.some(p=>p.id===id)))return reply({ok:false,message:'invalid_photo'},400);
  for(const p of photos)await tx`insert into private.enl_risk_photos(site_id,id,mime,bytes,actor_id) values(${siteId},${p.id},${p.mime},decode(${p.base64},'base64'),${actor.id}) on conflict(site_id,id) do nothing`;
  const revision=body.revision+1;
  c.phase=submit?(actor.role==='field'&&actor.position==='현장소장'?'review':'chief'):'draft';
  c.siteName=site.site_name;c.log=last?.content?.log||[];
  if(submit)c.log=[...c.log,riskMark(actor,c.phase==='review'?'chief':'submit',revision,'')];
  await tx`insert into private.enl_risk_records(site_id,kind,period,template_id,revision,template_version,content,state,actor_id,actor_name) values(${siteId},${kind},${period},${book.id},${revision},${riskTemplates.version},${tx.json(content)},'draft',${actor.id},${actor.name})`;
  return reply({ok:true,revision});
 });
}

const riskUUID=(s:any)=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const riskMark=(a:any,action:string,revision:number,note:string)=>({action,revision,note,id:a.id,name:a.name,role:a.role,position:a.position,at:new Date().toISOString()});
// Bind approval and handwritten acknowledgment to the exact revision read.
const ruleInkConsent='이 실시규정에 직접 그리거나 본인 이름으로 선택한 서명을 전자서명으로 사용하고 문서와 함께 보관하는 데 동의합니다.';
const ruleConsent='해당 사업장의 현장소장으로서 실시규정을 읽고 적용 내용을 확인했습니다. 직접 그리거나 본인 이름으로 선택한 전자서명과 서명 시각을 이 규정의 확인 기록으로 보관하는 데 동의합니다.';
async function ruleRoster(t:any,rev:number){
 return t`select s.site_id,s.site_name,s.eligibility,
  case when s.eligibility not in ('missing','multiple') then s.recipient end recipient,
  a.actor,a.confirmed_at,a.detail,
  case when n.state in ('sending','queued') and n.queued_at<now()-interval '15 minutes' then 'unknown'
    when n.recipient_id is distinct from s.person_id and n.state is not null then 'changed'
    else n.state end delivery,n.queued_at,n.attempt
 from private.enl_rule_roster s
 left join private.enl_risk_ack a on a.site_id=s.site_id and a.revision=${rev}
 left join lateral(select * from private.enl_rule_notices j where j.revision=${rev} and j.site_id=s.site_id order by attempt desc limit 1)n on true
 order by s.site_name,s.site_id`;
}
async function queueRules(t:any,rev:number,site:string|null){
 const rows=await t`insert into private.enl_rule_notices(revision,site_id,recipient_id,recipient,phone_hash,attempt)
  select ${rev},s.site_id,s.person_id,s.recipient,encode(sha256(convert_to(s.phone,'UTF8')),'hex'),coalesce(n.attempt,0)+1
  from private.enl_rule_roster s
  left join lateral(select * from private.enl_rule_notices j where j.revision=${rev} and j.site_id=s.site_id order by attempt desc limit 1)n on true
  where s.eligibility='ready' and (${site}::text is null or s.site_id=${site})
  and not exists(select 1 from private.enl_risk_ack a where a.site_id=s.site_id and a.revision=${rev})
  and (n.id is null or n.state in ('failed','blocked','cancelled') or n.recipient_id<>s.person_id)
  on conflict do nothing returning site_id`;
 if(rows.length)await t`select private.enl_rule_wake()`;
 return rows.length;
}
async function riskRules(sql:any,a:any,b:any,reply:any,op:string,president:boolean){
 const no=()=>reply({ok:false,message:'forbidden'},403),conflict=()=>reply({ok:false,message:'record_changed'},409);
 const chief=a.role==='field'&&a.position==='현장소장',safety=a.role==='safety';
 if(op==='rule_list'){
  if((safety||president)&&!(await sql`select 1 from public.enl_hq_users h where h.user_id=${a.id} and h.active and coalesce(to_jsonb(h)->>'source','')<>'role-demonstration'`).length)return no();
  if(chief&&!(await sql`select 1 from public.enl_site_personnel p where p.personnel_id::text=${a.id} and p.site_id=${a.siteId} and p.active and coalesce(to_jsonb(p)->>'source','')<>'role-demonstration'`).length)return no();
  const rules=await sql`select revision,body,author,created_at,decision,reviewer,reviewed_at,note,document_hash,released_at,released_by,author_id=${a.id} as own,
    case when ${safety||chief||president} then author_proof->'ink' end author_ink,
    case when decision in ('approve','awaiting_release') and ${safety||chief||president} then approval_proof->'ink' end approval_ink
   from private.enl_risk_rules where ${a.role!=='field'} or decision='approve' order by revision desc`;
  const rev=rules.find((r:any)=>r.decision==='approve')?.revision||0;
  if(b.link){
   if(!chief||!rev||!isText(b.link,40)||!(await sql`select 1 from private.enl_rule_notices n where n.id::text=${b.link} and n.revision=${rev} and n.site_id=${a.siteId} and n.recipient_id=${a.id} and n.recipient=${a.name}`).length)return no();
  }
  const acks=await sql`select revision,detail,actor,confirmed_at,case when ${safety||chief||president} then proof->'ink' end ink
   from private.enl_risk_ack where site_id=${b.siteId||''}`;
  const roster=safety||president?await ruleRoster(sql,rev):[];
  const [draft]=safety?await sql`select token,saved_at,body,author_proof from private.enl_risk_rule_drafts
   where author_id=${a.id} and author=${a.name} and base_revision=${rules[0]?.revision||0}`:[];
  return reply({ok:true,rules,acks,chief,president,draft:draft||null,consent:ruleConsent,inkConsent:ruleInkConsent,roster});
 }
 if(!Number.isInteger(b.revision))return conflict();
 return sql.begin(async(t:any)=>{
  await t`select pg_advisory_xact_lock(hashtextextended('risk_rules',2912))`;
  if(a.role!=='field'&&!(await t`select 1 from public.enl_hq_users h where h.user_id=${a.id} and h.active and coalesce(to_jsonb(h)->>'source','')<>'role-demonstration' for share`).length)return no();
  const [last]=await t`select revision,decision,document_hash,author_id from private.enl_risk_rules order by revision desc limit 1`;
  if(op==='rule_ack'||op==='rule_retry'){
   if(op==='rule_ack'?!chief:!safety)return no();
   const [active]=await t`select revision,document_hash from private.enl_risk_rules where decision='approve' order by revision desc limit 1`;
   if(!active||active.revision!==b.revision||!active.document_hash||b.documentHash!==active.document_hash)return conflict();
   if(op==='rule_retry'){
    if(last?.decision==='awaiting_release'||!isText(b.target,128)||!Number.isInteger(b.attempt)||b.paid!==true)return no();
    const row=(await ruleRoster(t,b.revision)).find((r:any)=>r.site_id===b.target);
    if(!row||(row.attempt||0)!==b.attempt)return conflict();
    return await queueRules(t,b.revision,b.target)?reply({ok:true}):conflict();
   }
   if(!riskText(b.detail,1000)||!b.detail.trim()||b.consent!==ruleConsent||!(globalThis as any).ENLSignature.matches(a.name,b.signatureStyle,b.ink))return no();
   const proof={ink:b.ink,signatureStyle:b.signatureStyle??0,consent:ruleConsent,method:a.proof,documentHash:active.document_hash,position:a.position};
   const rows=await t`insert into private.enl_risk_ack(site_id,revision,actor,actor_id,detail,proof)
    select s.site_id,${b.revision},${a.name},${a.id},${b.detail.trim()},${t.json(proof)}
    from private.enl_rule_roster s where s.site_id=${a.siteId} and s.person_id=${a.id} and s.recipient=${a.name}
    and s.eligibility in ('ready','phone') on conflict do nothing returning revision`;
   return rows.length?reply({ok:true}):conflict();
  }
  if((last?.revision||0)!==b.revision)return conflict();
  if(b.ink!=null&&(!['rule_save','rule_approve'].includes(op)||b.consent!==ruleInkConsent||!(globalThis as any).ENLSignature.matches(a.name,b.signatureStyle,b.ink)))return no();
  const signed=b.ink?{ink:b.ink,signatureStyle:b.signatureStyle??0,consent:ruleInkConsent}:{};
  if(op==='rule_release'){
   if(!safety||!last||last.author_id!==a.id||b.paid!==true)return no();
   if(last.decision!=='awaiting_release'||!last.document_hash||last.document_hash!==b.documentHash)return conflict();
   const [{n}]=await t`select count(*)::int n from private.enl_rule_roster where eligibility='ready'`;
   if(n!==b.expectedReady)return conflict();
   await t`update private.enl_risk_rules set decision='approve',released_at=now(),released_by=${a.name},released_by_id=${a.id}
     where revision=${b.revision} and decision='awaiting_release'`;
   const queued=await queueRules(t,b.revision,null);
   if(queued!==n)throw Object.assign(Error('record_changed'),{httpStatus:409});
   return reply({ok:true,queued});
  }
  if(op==='rule_save'||op==='rule_submit'){
   if(!safety)return no();
   if(last&&!['approve','return'].includes(last.decision))return conflict();
   const [draft]=await t`select * from private.enl_risk_rule_drafts where author_id=${a.id} and base_revision=${b.revision} for update`;
   if((draft?.token||null)!==(b.draftToken||null))return conflict();
   if(op==='rule_submit'){
    // Only the exact saved revision may be sent to the president.
    if(!draft||draft.author!==a.name||!draft.author_proof?.ink||b.body!=null||b.ink!=null)return conflict();
    await t`insert into private.enl_risk_rules(revision,body,author,author_id,author_proof,document_hash)
      select base_revision+1,body,author,author_id,author_proof,document_hash from private.enl_risk_rule_drafts
      where token=${draft.token} and author_id=${a.id}`;
    await t`delete from private.enl_risk_rule_drafts where author_id=${a.id}`;
    return reply({ok:true});
   }
   const body:any={};
   for(const k of Object.keys(riskFlow.rules)){
    if(!riskText(b.body?.[k],4000)||!b.body[k].trim())return reply({ok:false,message:'invalid_record'},400);
    body[k]=b.body[k];
   }
   const proof=b.ink?{...signed,method:a.proof,position:a.position,signedAt:new Date().toISOString()}:null;
   const [row]=await t`insert into private.enl_risk_rule_drafts(author_id,author,base_revision,body,author_proof,document_hash)
    values(${a.id},${a.name},${b.revision},${t.json(body)},${proof?t.json(proof):null},encode(sha256(convert_to(${t.json(body)}::jsonb::text,'UTF8')),'hex'))
    on conflict(author_id) do update set author=excluded.author,base_revision=excluded.base_revision,token=gen_random_uuid(),
     saved_at=now(),body=excluded.body,author_proof=excluded.author_proof,document_hash=excluded.document_hash returning token,saved_at`;
   return reply({ok:true,...row});
  }else{
   if(!president||!['rule_approve','rule_return'].includes(op))return no();
   if(!last||last.decision||op==='rule_return'&&!isText(b.note,500))return conflict();
   const approve=op==='rule_approve';
   if(approve&&(!b.ink||!last.document_hash||b.documentHash!==last.document_hash))return conflict();
   const proof={...signed,method:a.proof,position:a.position,documentHash:last.document_hash,action:op};
   await t`update private.enl_risk_rules set decision=${approve?'awaiting_release':'return'},reviewer=${a.name},reviewer_id=${a.id},
    approval_proof=${t.json(proof)},reviewed_at=now(),note=${approve?null:b.note} where revision=${b.revision}`;
  }
  return reply({ok:true,queued:0});
 });
}
const riskHash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
async function riskSigns(sql:any,a:any,b:any,reply:any,op:string,book:any){
 const {siteId,kind,period,revision,purpose}=b;
 const site=siteId==='s16'?'s15':siteId,staff=['field','safety'].includes(a.role);
 const bad=(message='invalid_request',code=400)=>reply({ok:false,message},code);
 const where=sql`site_id=${siteId} and kind=${kind} and period=${period} and template_id=${book.id}`;
 const peopleQuery=sql`select personnel_id::text id,name,regexp_replace(coalesce(phone,''),'[^0-9]','','g') phone from public.enl_site_personnel
  where site_id=${siteId} and active and access_role='worker' and job_title not in ('현장소장','서무','파트장') and nullif(pin_hash,'') is not null
  and coalesce(to_jsonb(enl_site_personnel)->>'source','')<>'role-demonstration' order by name,personnel_id`;
 if(op==='sign_list'){
  const people=staff?await peopleQuery:[];
  const rows=await sql`select l.revision,l.purpose,r.id,r.title,r.author_name,r.created_at,r.content,x.assigned_name,x.signed_at,case when n.state in ('queued','sending') and n.queued_at<now()-interval '15 minutes' then 'unknown' else n.state end state
   from (select * from private.enl_risk_sign where ${where}) l join private.enl_signature_requests r on r.id=l.request_id
   join private.enl_signature_recipients x on x.request_id=l.request_id left join private.enl_risk_notices n on n.request_id=l.request_id and n.worker_id=x.worker_id
   order by l.revision desc,r.created_at desc,x.assigned_name`;
  return reply({ok:true,people:people.map((u:any)=>({id:u.id,name:u.name,valid:/^010[0-9]{8}$/.test(u.phone),suffix:a.role==='safety'?u.phone.slice(-4):''})),rows});
 }
 if(!staff||b.confirm!==true||!Number.isInteger(b.folderRevision))return bad('forbidden',403);
 const labels:any={notice:'실시 일정',participate:'평가 참여',effect:'개선 효과 확인',result:'결과 공유',extra:'추가 결과 공유'};
 if(!Object.hasOwn(labels,purpose)||!Number.isInteger(revision)||revision<1||!Array.isArray(b.ids)||!b.ids.length||b.ids.length>500)return bad();
 const paid=b.confirmPaid===true;
 if(paid&&(a.role!=='safety'||b.count!==b.ids.length))return bad('forbidden',403);
 return sql.begin(async(t:any)=>{
  await t`select pg_advisory_xact_lock(hashtextextended(${siteId},2912))`;
  const [available]=await t`select 1 from private.enl_risk_folders f join public.enl_site_master m using(site_id) where f.site_id=${siteId} and not f.deleted and m.active and f.revision=${b.folderRevision} for share`;
  if(!available)return bad('folder_changed',409);
  const [doc]=await t`select revision,content from private.enl_risk_records where ${where} order by revision desc limit 1`;
  if(!doc||doc.revision!==revision)return bad('record_changed',409);
  const people=(await t`${peopleQuery} for share`).filter((u:any)=>b.ids.includes(u.id));
  if(people.length!==b.ids.length)return bad('forbidden',403);
  if(paid&&(people.some((u:any)=>!/^010[0-9]{8}$/.test(u.phone)||b.suffix?.[u.id]!==u.phone.slice(-4))||new Set(people.map((u:any)=>u.phone)).size!==people.length))return bad('invalid_phone');
  const c=doc.content,f=c.flow||{},items=c.rows.filter((r:any)=>!r.excluded);
  if(!c.target||!f.start||!items.length)return bad('invalid_record');
  const errors=riskFlow.issues(c,kind,period);
  if(purpose!=='notice'&&errors.slice(0,purpose==='participate'?4:5).some(Boolean))return bad('invalid_record');
  const title=('위험성평가 · '+riskFlow.kinds[kind]+' · '+book.name+' · '+labels[purpose]+' · '+revision+'차').slice(0,120);
  const info=[c.siteName,c.target,'실시 예정 '+f.start.replace('T',' '),'담당 '+c.evaluator];
  if(purpose!=='notice'){
   if(purpose==='participate')info.push(f.findings,f.judgment,f.planPeople);
   if(purpose==='effect')info.push(f.checkers);
   for(const r of items)info.push([r.number+'. '+r.task,r.hazard,'위험성 '+r.level,r.measure,r.actual,r.residual?'조치 후 '+r.residual:''].filter(Boolean).join(' / '));
  }
  const content=info.filter(Boolean).join('\n');
  if(content.length>16000)return bad('too_long');
  const id=crypto.randomUUID(),digest=await riskHash(JSON.stringify([id,site,'risk',title,content]));
  const duplicate=await t`select 1 from (select request_id from private.enl_risk_sign where ${where} and revision=${revision} and purpose=${purpose}) l
   join private.enl_signature_recipients x using(request_id) where x.worker_id in (select jsonb_array_elements_text(${t.json(b.ids)}::jsonb)) limit 1`;
  if(duplicate.length)return bad('duplicate_request',409);
  await t`insert into private.enl_risk_sign(request_id,site_id,kind,period,template_id,revision,purpose)
    values(${id},${siteId},${kind},${period},${book.id},${revision},${purpose})`;
  await t`insert into private.enl_signature_requests(id,site_id,category,title,content,digest,author_id,author_name,author_role)
   values(${id},${site},'risk',${title},${content},${digest},${a.id},${a.name},${a.role})`;
  for(const u of people){
   await t`insert into private.enl_signature_recipients(request_id,worker_id,assigned_name) values(${id},${u.id},${u.name})`;
   if(paid)await t`insert into private.enl_risk_notices(request_id,worker_id,phone_hash) values(${id},${u.id},${await riskHash(u.phone)})`;
  }
  if(paid)await t`select private.enl_risk_wake()`;
  return reply({ok:true,count:people.length});
 });
}
