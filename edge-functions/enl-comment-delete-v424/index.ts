import postgres from "npm:postgres@3.4.5";
import { hasHealth as Deno, isAllowedOrigin } from "../_shared/device-runtime.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ORIGIN="https://enlsafety.github.io";
const CLIENT="incident-report-v2";
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"content-type, x-enl-app","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const clean=(v:any)=>String(v??"").trim();
const roleNorm=(v:any)=>clean(v)==="final"?"manager":clean(v);

let pool:ReturnType<typeof postgres>|undefined;
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return json({ok:false,message:"method_not_allowed"},405);
  const origin=req.headers.get("origin")||"";
  if(!isAllowedOrigin(origin))return json({ok:false,message:"origin_not_allowed"},403);
  if(req.headers.get("x-enl-app")!==CLIENT)return json({ok:false,message:"invalid_client"},403);
  let body:any={};try{body=await req.json()}catch{return json({ok:false,message:"invalid_json"},400)}
  const action=clean(body.action);
  if(action==="health")return json({ok:true,version:"4.2.4-comment-delete1"});
  if(action!=="delete")return json({ok:false,message:"invalid_action"},400);

  const raw=body.actor||{};
  const actor={id:clean(raw.id),role:roleNorm(raw.role)};
  const commentId=clean(body.commentId);
  if(!actor.id||!commentId)return json({ok:false,message:"input_required"},400);
  if(!clean(body.actorPasswordHash)||!["manager","executive"].includes(actor.role))return json({ok:false,message:"forbidden"},403);

  try{
    pool??=postgres(Deno.env.get('SUPABASE_DB_URL')||'',{prepare:false,max:2,idle_timeout:5,connect_timeout:5});
    return await pool.begin(async(sql:any)=>{
      const [user]=await sql`select user_id,name,role,position,password_hash from public.enl_hq_users
        where user_id=${actor.id} and active for share`;
      if(!user||roleNorm(user.role)!==actor.role||user.password_hash!==body.actorPasswordHash)return json({ok:false,message:'forbidden'},403);
      const [comment]=await sql`select * from public.enl_incident_comments where comment_id::text=${commentId} for update`;
      if(!comment)return json({ok:false,message:'not_found'},404);
      if(comment.author_id!==user.user_id)return json({ok:false,message:'not_owner'},403);
      const [incident]=await sql`select incident_id,site_id,payload from public.enl_incident_active where incident_id=${comment.incident_id}`;
      if(!incident||!['approved','closed'].includes(incident.payload?.status))return json({ok:false,message:'incident_not_available'},409);
      await sql`delete from public.enl_incident_comments where comment_id=${comment.comment_id} and author_id=${user.user_id}`;
      // The audit table accepts update. Preserve the operation and the original comment together.
      await sql`insert into public.enl_incident_audit(incident_id,site_id,action,editor_id,editor_name,editor_role,editor_position,changed_at,before_payload,after_payload)
        values(${incident.incident_id},${incident.site_id},'update',${user.user_id},${user.name},${actor.role},${clean(user.position)},now(),
        ${sql.json(comment)}::jsonb,${sql.json({operation:'comment_delete',comment_id:commentId})}::jsonb)`;
      return json({ok:true,deleted:true,commentId});
    });
  }catch(e:any){
    console.error('comment_delete transaction failed',e?.code||e?.name||'unknown');
    return json({ok:false,message:'comment_delete_unavailable'},503);
  }
});
