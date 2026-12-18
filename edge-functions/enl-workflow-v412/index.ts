import { restricted as Deno, isAllowedOrigin } from "../_shared/device-runtime.ts";
import postgres from "npm:postgres@3.4.5";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ORIGIN="https://enlsafety.github.io";
const CLIENT="incident-report-v2";
const FIELD_TITLES=["현장소장","파트장","서무"];
const INQUIRY_CATEGORIES=["앱 사용법","안전 관련 문의","기타"];
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"content-type, x-enl-app","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const clean=(v:any)=>String(v??"").trim();

const roleNorm=(v:any)=>clean(v)==="final"?"manager":clean(v);
const uuid=()=>crypto.randomUUID();

let pool:ReturnType<typeof postgres>|undefined;
// Runs only after the device session and the account proof have been checked.
async function inquiries(sql:any,v:any,body:any,action:string){
  const deny=(message="forbidden",status=403)=>json({ok:false,message},status);
  const sender=["field","worker","manager","executive"].includes(v.role);
  if(action==="inquiry_create"){
    if(!sender)return deny();
    const category=INQUIRY_CATEGORIES.includes(clean(body.category))?clean(body.category):"기타";
    const subject=clean(body.subject),message=clean(body.body);
    if(!subject||!message)return deny("input_required",400);
    if(subject.length>120||message.length>3000)return deny("too_long",400);
    const [inquiry]=await sql`insert into public.enl_safety_inquiries
      (inquiry_id,sender_id,sender_name,sender_role,sender_position,site_id,category,subject,body,status,created_at,updated_at)
      values (${uuid()}::uuid,${v.id},${v.name},${v.role},${v.position},${v.siteId||null},${category},${subject},${message},'new',now(),now())
      returning *`;
    return json({ok:true,inquiry});
  }
  if(action==="inquiry_my_list"){
    if(!sender)return deny();
    const rows=await sql`select * from public.enl_safety_inquiries
      where sender_id=${v.id} and deleted_at is null order by created_at desc limit 100`;
    return json({ok:true,inquiries:rows});
  }
  if(v.role!=="safety")return deny();
  if(action==="inquiry_count"){
    const [row]=await sql`select count(*)::int as total from public.enl_safety_inquiries
      where status='new' and deleted_at is null`;
    return json({ok:true,count:row.total});
  }
  if(action==="inquiry_safety_list"){
    const deleted=body.deleted===true||clean(body.deleted)==="1";
    const status=clean(body.status);
    const filter=!deleted&&["new","read","answered","closed"].includes(status)?status:null;
    const rows=await sql`select * from public.enl_safety_inquiries
      where (deleted_at is not null)=${deleted}::boolean and (${filter}::text is null or status=${filter})
      order by created_at desc limit 200`;
    return json({ok:true,inquiries:rows});
  }
  const id=clean(body.inquiryId);
  if(!id)return deny("inquiry_required",400);
  if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))return deny("not_found",404);
  const [prev]=await sql`select status,deleted_at from public.enl_safety_inquiries where inquiry_id=${id}::uuid for update`;
  if(!prev)return deny("not_found",404);
  if(action==="inquiry_purge"){
    if(!prev.deleted_at)return deny("not_deleted_inquiry",409);
    await sql`delete from public.enl_safety_inquiries where inquiry_id=${id}::uuid and deleted_at is not null`;
    return json({ok:true,deleted:true,inquiryId:id});
  }
  if(action==="inquiry_restore"||action==="inquiry_delete"){
    const remove=action==="inquiry_delete";
    const [inquiry]=await sql`update public.enl_safety_inquiries set updated_at=now(),
      deleted_at=case when ${remove} then now() else null end,
      deleted_by_id=${remove?v.id:null},deleted_by_name=${remove?v.name:null}
      where inquiry_id=${id}::uuid returning *`;
    return json({ok:true,inquiry});
  }
  if(!["inquiry_read","inquiry_reply","inquiry_close"].includes(action))return deny("invalid_action",400);
  if(prev.deleted_at)return deny("deleted_inquiry",409);
  const reply=action==="inquiry_reply",close=action==="inquiry_close",answer=clean(body.body);
  if(reply&&!answer)return deny("reply_required",400);
  if(reply&&answer.length>3000)return deny("too_long",400);
  const status=reply?"answered":close?"closed":prev.status==="new"?"read":prev.status;
  const [inquiry]=await sql`update public.enl_safety_inquiries set updated_at=now(),status=${status},
    safety_read_at=coalesce(safety_read_at,now()),safety_read_by_id=${v.id},safety_read_by_name=${v.name},
    answer_body=case when ${reply} then ${answer} else answer_body end,
    answered_at=case when ${reply} then now() else answered_at end,
    answered_by_id=case when ${reply} then ${v.id} else answered_by_id end,
    answered_by_name=case when ${reply} then ${v.name} else answered_by_name end,
    closed_at=case when ${close} then now() else closed_at end
    where inquiry_id=${id}::uuid returning *`;
  return json({ok:true,inquiry});
}

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return json({ok:false,message:"method_not_allowed"},405);
  const origin=req.headers.get("origin")||"";
  if(!isAllowedOrigin(origin))return json({ok:false,message:"origin_not_allowed"},403);
  if(req.headers.get("x-enl-app")!==CLIENT)return json({ok:false,message:"invalid_client"},403);
  let body:any={};try{body=await req.json()}catch{return json({ok:false,message:"invalid_json"},400)}
  const action=clean(body.action),raw=body.actor||{},actor={id:clean(raw.id),role:roleNorm(raw.role),siteId:clean(raw.siteId)};


  async function verifiedActor(lookup:(hq:boolean)=>Promise<any>){
    if(!actor.id)return null;
    if(["safety","manager","executive"].includes(actor.role)){
      const data=await lookup(true);
      if(!data||data.active===false||roleNorm(data.role)!==actor.role||!clean(data.password_hash)||clean(body.actorPasswordHash)!==clean(data.password_hash))return null;
      return {id:clean(data.user_id),name:clean(data.name),role:roleNorm(data.role),position:clean(data.position),siteId:"",passwordHash:clean(data.password_hash)};
    }
    if(["field","worker"].includes(actor.role)){
      const data=await lookup(false);
      if(!data||data.active===false||((actor.role==='field'||clean(data.pin_hash))&&(!clean(data.pin_hash)||clean(body.actorPinHash)!==clean(data.pin_hash))))return null;
      const storedRole=clean(data.access_role)==="field"?"field":"worker";if(storedRole!==actor.role)return null;
      if(storedRole==="field"&&!FIELD_TITLES.includes(clean(data.job_title)))return null;
      if(actor.siteId&&clean(data.site_id)!==actor.siteId)return null;
      return {id:clean(data.personnel_id),name:clean(data.name),role:storedRole,position:clean(data.job_title)||(storedRole==="worker"?"일반근로자":"현장관리"),siteId:clean(data.site_id),passwordHash:clean(data.pin_hash)};
    }
    return null;
  }

  const uri=Deno.env.get("SUPABASE_DB_URL");
  if(!uri)return json({ok:false,message:"workflow_unavailable"},503);
  try{
    pool??=postgres(uri,{prepare:false,max:2,connect_timeout:5,idle_timeout:5});
    const result=await pool.begin(async(sql:any)=>{
      const v=await verifiedActor(async hq=>{
        const [account]=hq
          ?await sql`select user_id,name,role,position,active,password_hash from public.enl_hq_users where user_id=${actor.id}`
          :await sql`select personnel_id,site_id,name,job_title,access_role,active,pin_hash from public.enl_site_personnel where personnel_id::text=${actor.id}`;
        return account;
      });
      if(!v)return json({ok:false,message:"forbidden"},403);
      if(action.startsWith('inquiry_'))return inquiries(sql,v,body,action);
      if(action==='designate_manager')return designate(sql,v,body);
      return comments(sql,v,body,action);
    });
    // Release this transaction before the roster service obtains its own locks.
    return typeof result==='function'?await result():result;
  }catch(e:any){
    console.error('workflow transaction failed',e?.code||e?.name||'unknown');
    return json({ok:false,message:'workflow_unavailable'},503);
  }
});

// Older callers use this action. The roster service owns all changes of role.
async function designate(sql:any,v:any,body:any){
  if(v.role!=='safety')return json({ok:false,message:'role_change_safety_only'},403);
  if(clean(body.passwordHash)!==v.passwordHash)return json({ok:false,message:'invalid_password'},401);
  const p=body.person||{},siteId=clean(p.siteId||body.siteId),name=clean(p.name),jobTitle=clean(p.jobTitle),id=clean(p.personnelId);
  if(!siteId||!name||!FIELD_TITLES.includes(jobTitle))return json({ok:false,message:'invalid_personnel'},400);
  const people=await sql`select personnel_id,name,phone,updated_at from public.enl_site_personnel
    where site_id=${siteId} and active and (personnel_id::text=${id} or (${id}='' and name=${name}))`;
  if(people.length>1)return json({ok:false,message:'duplicate_personnel'},409);
  const person=people[0];
  if(id&&!person)return json({ok:false,message:'person_not_found'},404);
  const next={siteId,name,jobTitle,accessRole:'field',phone:person?.phone||clean(p.phone),
    personnelId:person?.personnel_id,expectedUpdatedAt:person?.updated_at,expectedHolder:clean(p.expectedHolder),active:p.active!==false};
  return async()=>{
    const r=await fetch(Deno.env.get('SUPABASE_URL')+'/functions/v1/enl-personnel-v434',{
    method:'POST',headers:{'Content-Type':'application/json','X-ENL-App':CLIENT},
    body:JSON.stringify({action:'personnel_upsert',actor:body.actor,actorPasswordHash:body.actorPasswordHash,
      deviceSession:body.deviceSession,siteId,person:next})
  });
    return json(await r.json(),r.status);
  };
}

async function comments(sql:any,v:any,b:any,action:string){
  const deny=(message='forbidden',status=403)=>json({ok:false,message},status);
  const id=clean(b.incidentId),text=clean(b.body),cid=clean(b.commentId);
  async function incident(key:string){
    const [row]=await sql`select incident_id,site_id,payload from public.enl_incident_active where incident_id=${key}`;
    return row;
  }
  const approved=(row:any)=>['approved','closed'].includes(row?.payload?.status)&&clean(row?.payload?.approvedAt);
  async function audit(row:any,before:any,after:any){
    await sql`insert into public.enl_incident_audit(incident_id,site_id,action,editor_id,editor_name,editor_role,editor_position,changed_at,before_payload,after_payload)
     values(${row.incident_id},${row.site_id},'update',${v.id},${v.name},${v.role},${v.position},now(),
     ${before?sql.json(before):null}::jsonb,${sql.json(after)}::jsonb)`;
  }
  if(action==='comment_list'||action==='comment_add'){
    const add=action==='comment_add',hq=['manager','executive'].includes(v.role);
    if(add&&!hq)return deny();
    if(!id||(add&&!text))return deny(add?'input_required':'incident_required',400);
    if(add&&text.length>2000)return deny('too_long',400);
    const row=await incident(id);
    if(!row)return deny('not_found',404);
    if(['field','worker'].includes(v.role)&&row.site_id!==v.siteId)return deny('site_forbidden');
    if(v.role==='worker'&&row.payload?.reporterId!==v.id)return deny();
    if(hq&&!approved(row))return deny('not_approved',409);
    if(!add){
      const comments=await sql`select * from public.enl_incident_comments where incident_id=${id} order by created_at,comment_id`;
      return json({ok:true,comments});
    }
    const [comment]=await sql`insert into public.enl_incident_comments
      (incident_id,site_id,author_id,author_name,author_role,author_position,body,safety_status,created_at,updated_at)
      values(${id},${row.site_id},${v.id},${v.name},${v.role},${v.position},${text},'new',now(),now()) returning *`;
    await audit(row,null,comment);
    return json({ok:true,comment});
  }
  if(!['comment_reply','comment_read'].includes(action))return deny('invalid_action',400);
  if(v.role!=='safety')return deny();
  if(!cid)return deny('comment_required',400);
  const reply=action==='comment_reply';
  if(reply&&!text)return deny('reply_required',400);
  if(reply&&text.length>2000)return deny('too_long',400);
  const [prev]=await sql`select * from public.enl_incident_comments where comment_id::text=${cid} for update`;
  if(!prev)return deny('not_found',404);
  const row=await incident(prev.incident_id);
  if(!row)return deny('not_found',404);
  const [comment]=await sql`update public.enl_incident_comments set
    safety_status=case when ${reply} then 'answered' when safety_status='new' then 'read' else safety_status end,
    safety_read_at=coalesce(safety_read_at,now()),safety_read_by_id=${v.id},safety_read_by_name=${v.name},updated_at=now(),
    reply_body=case when ${reply} then ${text} else reply_body end,
    replied_at=case when ${reply} then now() else replied_at end,
    replied_by_id=case when ${reply} then ${v.id} else replied_by_id end,
    replied_by_name=case when ${reply} then ${v.name} else replied_by_name end
    where comment_id=${prev.comment_id} returning *`;
  await audit(row,prev,comment);
  return json({ok:true,comment});
}
