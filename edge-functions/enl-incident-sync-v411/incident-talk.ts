const failTalk=(message:string,status=409):never=>{throw Object.assign(Error(message),{httpStatus:status})};
const actorKey=(p:any)=>(p.role==='field'?'site:':'hq:')+p.id;
const special=(s:string)=>['executive','president'].includes(s);
const mobile=(s:any)=>/^010[0-9]{8}$/.test(s||'');
const digestTalk=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
async function roster(t:any,i:any,p:any,choice:string){
 const people=await t`select 'site:'||personnel_id::text as key,name,job_title as position,case when job_title='서무' then 'author' else 'chief' end as stage
    from public.enl_site_personnel where site_id=${i.siteId} and access_role='field' and active and job_title in ('현장소장','서무')
    and coalesce(to_jsonb(enl_site_personnel)->>'source','')<>'role-demonstration' order by personnel_id`;
 const hq=await t`select 'hq:'||user_id as key,name,position,case when role='safety' then 'safety'
    when regexp_replace(position,'[[:space:]]','','g')='사장' then 'president' else 'executive' end as stage
    from public.enl_hq_users where active and ((role='executive' and not exists (
      select 1 from private.enl_incident_approval_exclusions x where x.user_id=enl_hq_users.user_id
    )) or (role='safety' and user_id=${p.id}))
    and coalesce(to_jsonb(enl_hq_users)->>'source','')<>'role-demonstration' order by user_id`;
 const clerks=people.filter((u:any)=>u.stage==='author'),chiefs=people.filter((u:any)=>u.stage==='chief');
 if(!hq.some((u:any)=>u.stage==='safety'))failTalk('forbidden',403);
 if(chiefs.length!==1)failTalk('chief_required');
 if(hq.filter((x:any)=>x.stage==='president').length!==1||hq.filter((x:any)=>x.stage==='executive').length!==4)failTalk('talk_roster');
 const clerk=clerks.find((x:any)=>x.key===choice)||clerks[0],chief=chiefs[0];
 const targets=[...(clerk?[clerk,chief]:[{...chief,stage:'both'}]),...hq.filter((u:any)=>u.stage==='safety'),...hq.filter((u:any)=>u.stage==='executive'),...hq.filter((u:any)=>u.stage==='president')];
 const phones=new Set();let duplicate=false;
 for(const u of targets){
  const [r]=await t`select private.enl_talk_phone(${u.key},${u.name},${i.siteId},${u.stage}) phone`;
  u.valid=mobile(r.phone);
  u.suffix=u.valid?r.phone.slice(-4):'';
  u.hash=u.valid?await digestTalk(r.phone):'';
  if(u.valid&&phones.has(u.hash))duplicate=true;
  if(u.valid)phones.add(u.hash);
 }
 const fingerprint=await digestTalk(JSON.stringify([i.id,i._syncVersion,targets]));
 return {fingerprint,duplicate,clerks,targets,author:clerk?.key||chief.key,chief:chief.key};
}
export async function advanceTalk(t:any,i:any){
 const cycle=i.officialRecord?.signRequest?.cycle;
 if(!cycle)return;
 const ready=await t`update private.enl_talk_jobs j set state='queued',queued_at=clock_timestamp()
   where j.cycle=${cycle}::uuid and j.incident=${i.id} and j.state='waiting'
   and private.enl_talk_current(${t.json(i)}::jsonb,j) returning id`;
 if(ready.length)await t`select private.enl_talk_wake()`;
}
export async function talkAction(sql:any,p:any,b:any,now:string,json:any,audit:any){
 const op=b.action,k=actorKey(p);
 if(!['safety','executive','field'].includes(p.role))failTalk('forbidden',403);
 if(op==='talk_open'){
  if(!/^[a-f0-9-]{36}$/.test(b.token||''))failTalk('talk_link',403);
  const [r]=await sql`select j.incident,j.stage from private.enl_talk_jobs j join public.enl_incident_active i on i.incident_id=j.incident
   where j.actor_key=${k} and j.token::text=${b.token} and j.recipient=${p.name}
   and j.state in ('accepted','sending','unknown') and j.queued_at>now()-interval '7 days'
   and private.enl_talk_current(i.payload,j)`;
  if(!r)failTalk('talk_link',403);
  return json({ok:true,id:r.incident,executive:special(r.stage)});
 }
 if(p.role!=='safety'||typeof b.incidentId!=='string')failTalk('forbidden',403);
 return sql.begin(async(t:any)=>{
  const [owner]=await t`select 1 from public.enl_hq_users u where user_id=${p.id} and active and role='safety' and coalesce(to_jsonb(u)->>'source','')<>'role-demonstration'`;
  if(!owner)failTalk('forbidden',403);
  const [row]=await t`select site_id,payload,private.enl_closing_step(payload,${k}) as path from public.enl_incident_active where incident_id=${b.incidentId} for update`;
  const i=row?.payload;
  if(!i||i.siteId!==row.site_id||i.id!==b.incidentId||i.bulkInvalidation?.active||i._syncVersion!==b.expectedVersion)failTalk('enl_sync_conflict_version');
  if(op==='talk_log'||op==='talk_remind'){
   const jobs=await t`select j.id,j.recipient,j.stage,j.state,j.queued_at,j.attempted_at,j.receipt_code,
     j.actor_key=${k} as self,private.enl_talk_current(i.payload,j) pending,
     j.queued_at<=now()-interval '7 days'+interval '10 minutes' as expiring,
     v.first_viewed_at viewed_at,r.state reminder,r.requested_at reminded_at,
     r.requested_at>now()-interval '24 hours' recent,
     (encode(sha256(convert_to(private.enl_talk_phone(j.actor_key,j.recipient,i.site_id,j.stage),'UTF8')),'hex')=j.phone_hash
       and not exists(select 1 from private.enl_incident_approval_exclusions x where 'hq:'||x.user_id=j.actor_key)) contact_ok
    from private.enl_talk_jobs j join public.enl_incident_active i on i.incident_id=j.incident
    left join public.enl_document_views v on v.incident_id=j.incident and v.document_type='incident_report'
     and j.actor_key='hq:'||v.viewer_id and v.viewer_name=j.recipient and v.viewer_role='executive'
    left join lateral (select state,requested_at from private.enl_talk_reminders where job=j.id order by requested_at desc limit 1) r on true
    where j.incident=${i.id} and j.cycle::text=i.payload#>>'{officialRecord,signRequest,cycle}' order by j.queued_at nulls last,j.stage,j.recipient`;
   const canRemind=(j:any)=>!!(j.pending&&!j.self&&j.state==='accepted'&&j.receipt_code==='4000'&&j.contact_ok&&!j.expiring&&!j.recent);
   if(op==='talk_log'){
    const checking=jobs.filter((j:any)=>j.state==='accepted'&&j.receipt_code!=='4000'&&(!j.receipt_code||['2000','3000','1000'].includes(j.receipt_code)));
    if(checking.length&&b.lookup!==false)await t`select private.enl_talk_receipt(j.id) from private.enl_talk_jobs j
      where j.incident=${i.id} and j.cycle::text=${i.officialRecord.signRequest.cycle} and j.state='accepted'
      and (receipt_code is null or receipt_code in ('1000','2000','3000'))`;
    return json({ok:true,checking:!!checking.length,jobs:jobs.map((j:any)=>({...j,canRemind:canRemind(j)}))});
   }
   if(b.confirmPaid!==true||b.count!==1)failTalk('talk_confirm',403);
   const selected=jobs.find((j:any)=>j.id===b.job&&j.recipient===b.recipient);
   if(!selected||!canRemind(selected))failTalk('talk_changed');
   // The enclosing incident row lock serializes concurrent clicks and sign decisions.
   const [notice]=await t`insert into private.enl_talk_reminders(job,requested_by,state) values(${selected.id},${p.id},'sending') returning id`;
   const ticket=(crypto.randomUUID()+crypto.randomUUID()).replace(/-/g,'');
   await t`insert into private.enl_talk_wake_keys(digest) values(sha256(convert_to(${'remind:'+notice.id+':'+ticket},'UTF8')))`;
   await t`select net.http_post(url:='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-incident-notify',
     headers:=jsonb_build_object('Content-Type','application/json','x-reminder-key',${ticket}::text,'x-reminder-id',${notice.id}::text),
     body:='{}'::jsonb,timeout_milliseconds:=40000)`;
   return json({ok:true,queued:true});
  }
  if(!row.path?.waiting||!row.path.ready||!row.path.hasChief)failTalk('talk_not_ready');
  const plan=await roster(t,i,p,b.clerk);
  if(op==='talk_preview')return json({ok:true,stamp:plan.fingerprint,duplicate:plan.duplicate,clerks:plan.clerks.map(({key,name}:any)=>({key,name})),targets:plan.targets.map(({hash,...x}:any)=>x)});
  if(!b.stamp||b.stamp!==plan.fingerprint)failTalk('talk_changed');
  if(op==='talk_contact'){
   const u=plan.targets.find((x:any)=>x.key===b.key&&x.key.startsWith('hq:')&&!x.valid);
   const phone=String(b.phone||'').replace(/[- ]/g,'');
   if(!u||!mobile(phone)||!b.confirm)failTalk('talk_number');
   const rows=await t`insert into private.enl_talk_contacts(user_id,person,email,phone,updated_by)
    select user_id,name,lower(trim(email)),${phone},${p.id} from public.enl_hq_users where active and user_id=${u.key.slice(3)} and name=${u.name} and email is not null
    on conflict(user_id) do update set person=excluded.person,email=excluded.email,phone=excluded.phone,updated_by=excluded.updated_by,updated_at=now()
    where (enl_talk_contacts.person,enl_talk_contacts.email) is distinct from (excluded.person,excluded.email) returning user_id`;
   if(!rows.length)failTalk('talk_number');
   return json({ok:true});
  }
  if(op!=='talk_start'||b.confirmPaid!==true||b.confirmApproval!==true||b.count!==plan.targets.length)failTalk('talk_confirm',403);
  if(plan.duplicate||plan.targets.some((u:any)=>!u.valid))failTalk('talk_number');
  const cycle=crypto.randomUUID(),next=structuredClone(i);
  next.officialRecord??={};
  next.officialRecord.siteSigns=[];
  next.officialRecord.signRequest={cycle,version:i._syncVersion+1,author:plan.author,chief:plan.chief,safety:k,
    names:{author:plan.targets.find((u:any)=>u.key===plan.author).name,chief:plan.targets.find((u:any)=>u.key===plan.chief).name,safety:p.name},
    requestedByName:p.name,requestedAt:now,approvalNote:String(b.note||'').trim().slice(0,2000),
    roster:plan.targets.filter((u:any)=>special(u.stage)).map((u:any)=>({id:u.key.slice(3),name:u.name,position:u.position}))};
  Object.assign(next,{updatedAt:now,_syncBaseVersion:i._syncVersion,_syncMutationId:'sign-request:'+cycle,lastModifiedAt:now,lastModifiedBy:p.name,lastModifiedRole:p.role,lastModifiedPosition:p.position});
  await t`select set_config('enl.actor',${JSON.stringify({id:p.id,role:p.role})},true)`;
  for(const u of plan.targets)await t`insert into private.enl_talk_jobs(cycle,incident,stage,actor_key,recipient,phone_hash)
     values (${cycle},${i.id},${u.stage},${u.key},${u.name},${u.hash})`;
  const [saved]=await t`update public.enl_incident_shared set payload=${t.json(next)}::jsonb,updated_at=${now} where incident_id=${i.id} returning payload`;
  if(saved.payload._syncVersion!==next.officialRecord.signRequest.version)failTalk('enl_sync_conflict_version');
  await advanceTalk(t,saved.payload);
  await audit(t,i.id,i.siteId,'acknowledge',p,i,saved.payload,now);
  return json({ok:true,incident:saved.payload});
 });
}
