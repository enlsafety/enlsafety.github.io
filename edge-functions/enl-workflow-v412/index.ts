import { restricted as Deno, isAllowedOrigin } from "../_shared/device-runtime.ts";
import postgres from "npm:postgres@3.4.5";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const ORIGIN="https://enlsafety.github.io";
const CLIENT="incident-report-v2";
const FIELD_TITLES=["현장소장","파트장","서무"];
const INQUIRY_CATEGORIES=["앱 사용법","안전 관련 문의","기타"];
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"content-type, x-enl-app","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const clean=(v:any)=>String(v??"").trim();
const norm=(v:any)=>clean(v).replace(/\s+/g,"").toLocaleLowerCase("ko-KR");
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
  const action=clean(body.action),raw=body.actor||{},actor={id:clean(raw.id),name:clean(raw.name),role:roleNorm(raw.role),position:clean(raw.position),siteId:clean(raw.siteId)},now=new Date().toISOString();


  // Match the DB transport used for device sessions. Only the inquiry path
  // moves off the REST gateway. Keep the same server-side credential checks.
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

  if(action.startsWith("inquiry_")){
    const uri=Deno.env.get("SUPABASE_DB_URL");
    if(!uri)return json({ok:false,message:"workflow_unavailable"},503);
    try{
      pool??=postgres(uri,{prepare:false,max:2,connect_timeout:5,idle_timeout:5});
      return await pool.begin(async(sql:any)=>{
        const v=await verifiedActor(async hq=>{
          const [account]=hq
            ?await sql`select user_id,name,role,position,active,password_hash from public.enl_hq_users where user_id=${actor.id}`
            :await sql`select personnel_id,site_id,name,job_title,access_role,active,pin_hash from public.enl_site_personnel where personnel_id::text=${actor.id}`;
          return account;
        });
        if(!v)return json({ok:false,message:"forbidden"},403);
        return inquiries(sql,v,body,action);
      });
    }catch(e:any){
      console.error("inquiry transaction failed",e?.code||e?.name||"unknown");
      return json({ok:false,message:"workflow_unavailable"},503);
    }
  }
  const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!key)return json({ok:false,message:"server_not_configured"},500);
  const db=createClient(url,key,{auth:{persistSession:false}});
  async function incidentRow(incidentId:string){
    const {data,error}=await db.from("enl_incident_active").select("incident_id,site_id,payload").eq("incident_id",incidentId).maybeSingle();if(error)throw error;return data;
  }
  async function incidentAudit(row:any,act:string,v:any,before:any=null,after:any=null){
    await db.from("enl_incident_audit").insert({incident_id:row.incident_id,site_id:row.site_id,action:act,editor_id:v.id,editor_name:v.name,editor_role:v.role,editor_position:v.position,changed_at:now,before_payload:before,after_payload:after});
  }
  function approved(row:any){return !!row&&["approved","closed"].includes(clean(row.payload?.status))&&!!clean(row.payload?.approvedAt)}

  try{
    const v=await verifiedActor(async hq=>{
      const {data,error}=hq
        ?await db.from("enl_hq_users").select("user_id,name,role,position,department,active,password_hash").eq("user_id",actor.id).maybeSingle()
        :await db.from("enl_site_personnel").select("personnel_id,site_id,name,job_title,access_role,active,pin_hash").eq("personnel_id",actor.id).maybeSingle();
      if(error)throw error;
      return data;
    });
    if(!v)return json({ok:false,message:"forbidden"},403);

    if(action==="designate_manager"){
      if(!["field","safety"].includes(v.role))return json({ok:false,message:"forbidden"},403);
      const passwordHash=clean(body.passwordHash);if(!passwordHash||passwordHash!==v.passwordHash)return json({ok:false,message:"invalid_password"},401);
      const p=body.person||{},siteId=clean(p.siteId||body.siteId),name=clean(p.name),jobTitle=clean(p.jobTitle),targetId=clean(p.personnelId);
      if(!siteId||!name||!FIELD_TITLES.includes(jobTitle))return json({ok:false,message:"invalid_personnel"},400);
      if(v.role==="field"&&v.siteId!==siteId)return json({ok:false,message:"site_forbidden"},403);
      const {data:list,error:listErr}=await db.from("enl_site_personnel").select("*").eq("site_id",siteId);if(listErr)throw listErr;
      const prev=(list||[]).find((x:any)=>targetId?clean(x.personnel_id)===targetId:norm(x.name)===norm(name));
      const {data:master,error:mErr}=await db.from("enl_site_master").select("manager_name,manager_phone,part_name,part_phone,clerk_name,clerk_phone").eq("site_id",siteId).maybeSingle();if(mErr)throw mErr;
      let masterName="",phone="";
      if(jobTitle==="현장소장"){masterName=clean(master?.manager_name);phone=clean(master?.manager_phone)}else if(jobTitle==="파트장"){masterName=clean(master?.part_name);phone=clean(master?.part_phone)}else{masterName=clean(master?.clerk_name);phone=clean(master?.clerk_phone)}
      let pinHash=clean(prev?.pin_hash);
      if(!pinHash&&masterName&&norm(masterName)===norm(name)){
        const digits=phone.replace(/\D/g,"");if(digits.length>=4){const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(digits.slice(-4)));pinHash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("")}
      }
      if(!pinHash)return json({ok:false,message:"manager_phone_required"},400);
      const row:any={site_id:siteId,name,job_title:jobTitle,access_role:"field",active:p.active!==false,pin_hash:pinHash,updated_at:now,updated_by_id:v.id,updated_by_name:v.name,updated_by_role:v.role,updated_by_position:v.position,source:prev?.source||"app-v412"};
      let saved:any;if(prev){const q=await db.from("enl_site_personnel").update(row).eq("personnel_id",prev.personnel_id).select().single();if(q.error)throw q.error;saved=q.data}else{const q=await db.from("enl_site_personnel").insert({...row,created_at:now}).select().single();if(q.error)throw q.error;saved=q.data}
      await db.from("enl_personnel_audit").insert({personnel_id:saved.personnel_id,site_id:siteId,action:prev?"update":"create",editor_id:v.id,editor_name:v.name,editor_role:v.role,editor_position:v.position,changed_at:now,before_payload:prev||null,after_payload:saved});
      return json({ok:true,person:{...saved,pin_hash:undefined}});
    }

    if(action==="comment_list"){
      const incidentId=clean(body.incidentId);if(!incidentId)return json({ok:false,message:"incident_required"},400);const row=await incidentRow(incidentId);if(!row)return json({ok:false,message:"not_found"},404);
      if(['field','worker'].includes(v.role)&&clean(row.site_id)!==v.siteId)return json({ok:false,message:'site_forbidden'},403);
      if(v.role==='worker'&&clean(row.payload?.reporterId)!==v.id)return json({ok:false,message:'forbidden'},403);
      if(["manager","executive"].includes(v.role)&&!approved(row))return json({ok:false,message:"not_approved"},409);
      const {data,error}=await db.from("enl_incident_comments").select("*").eq("incident_id",incidentId).order("created_at",{ascending:true});if(error)throw error;return json({ok:true,comments:data||[]});
    }
    if(action==="comment_add"){
      if(!["manager","executive"].includes(v.role))return json({ok:false,message:"forbidden"},403);const incidentId=clean(body.incidentId),text=clean(body.body);if(!incidentId||!text)return json({ok:false,message:"input_required"},400);if(text.length>2000)return json({ok:false,message:"too_long"},400);
      const row=await incidentRow(incidentId);if(!approved(row))return json({ok:false,message:"not_approved"},409);
      const item={comment_id:uuid(),incident_id:incidentId,site_id:clean(row.site_id),author_id:v.id,author_name:v.name,author_role:v.role,author_position:v.position,body:text,safety_status:"new",created_at:now,updated_at:now};
      const {data,error}=await db.from("enl_incident_comments").insert(item).select().single();if(error)throw error;await incidentAudit(row,"update",v,null,data);return json({ok:true,comment:data});
    }
    if(action==="comment_read"||action==="comment_reply"){
      if(v.role!=="safety")return json({ok:false,message:"forbidden"},403);const id=clean(body.commentId);if(!id)return json({ok:false,message:"comment_required"},400);
      const {data:prev,error:pErr}=await db.from("enl_incident_comments").select("*").eq("comment_id",id).maybeSingle();if(pErr)throw pErr;if(!prev)return json({ok:false,message:"not_found"},404);
      const patch:any={safety_read_at:prev.safety_read_at||now,safety_read_by_id:v.id,safety_read_by_name:v.name,updated_at:now};
      if(action==="comment_reply"){const text=clean(body.body);if(!text)return json({ok:false,message:"reply_required"},400);if(text.length>2000)return json({ok:false,message:"too_long"},400);Object.assign(patch,{safety_status:"answered",reply_body:text,replied_at:now,replied_by_id:v.id,replied_by_name:v.name})}else if(clean(prev.safety_status)==="new")patch.safety_status="read";
      const {data,error}=await db.from("enl_incident_comments").update(patch).eq("comment_id",id).select().single();if(error)throw error;const row=await incidentRow(clean(prev.incident_id));if(row)await incidentAudit(row,"update",v,prev,data);return json({ok:true,comment:data});
    }

    return json({ok:false,message:"invalid_action"},400);
  }catch(e:any){return json({ok:false,message:e?.message||"workflow_failed"},500)}
});
