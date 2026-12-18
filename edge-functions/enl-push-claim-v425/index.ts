import { assignPushOwner } from "../_shared/push-owner.ts";
import postgres from "npm:postgres@3.4.5";
import { hasHealth as Deno, isAllowedOrigin } from "../_shared/device-runtime.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ORIGIN="https://enlsafety.github.io";
const CLIENT="incident-report-v2";
const FIELD_TITLES=["현장소장","파트장","서무"];
const VERSION="4.6.0-r1";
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
  if(action==="health")return json({ok:true,version:VERSION});
  if(action!=="claim")return json({ok:false,message:"invalid_action"},400);
  const raw=body.actor||{},actor={id:clean(raw.id),role:roleNorm(raw.role),siteId:clean(raw.siteId)};
  if(!actor.id)return json({ok:false,message:"forbidden"},403);
  try{
    pool??=postgres(Deno.env.get('SUPABASE_DB_URL')||'',{prepare:false,max:2,idle_timeout:5,connect_timeout:5});
    return await pool.begin(async(sql:any)=>{
      let u:any=null;
      if(["safety","manager","executive"].includes(actor.role)){
        const [data]=await sql`select user_id,name,role,position,active,password_hash from public.enl_hq_users where user_id=${actor.id} and active for share`;
        if(!data||data.active===false||roleNorm(data.role)!==actor.role||!clean(data.password_hash)||clean(body.actorPasswordHash)!==clean(data.password_hash))return json({ok:false,message:"forbidden"},403);
        u={id:clean(data.user_id),name:clean(data.name),role:roleNorm(data.role),position:clean(data.position),siteId:""};
      }else if(["field","worker"].includes(actor.role)){
        const [data]=await sql`select personnel_id,site_id,name,job_title,access_role,active,pin_hash from public.enl_site_personnel where personnel_id::text=${actor.id} and active for share`;
        if(!data||data.active===false||((actor.role==='field'||clean(data.pin_hash))&&(!clean(data.pin_hash)||clean(body.actorPinHash)!==clean(data.pin_hash))))return json({ok:false,message:"forbidden"},403);
        const role=clean(data.access_role)==="field"?"field":"worker";
        if(role!==actor.role||role==="field"&&!FIELD_TITLES.includes(clean(data.job_title)))return json({ok:false,message:"forbidden"},403);
        if(actor.siteId&&clean(data.site_id)!==actor.siteId)return json({ok:false,message:"forbidden"},403);
        u={id:clean(data.personnel_id),name:clean(data.name),role,position:clean(data.job_title)||(role==="worker"?"일반근로자":"현장관리"),siteId:clean(data.site_id)};
      }else return json({ok:false,message:"forbidden"},403);

      return assignPushOwner(sql,u,body,json);
    });
  }catch(e:any){
    console.error('push_claim transaction failed',e?.code||e?.name||'unknown');
    return json({ok:false,message:'push_claim_unavailable'},503);
  }
});
