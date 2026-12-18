import { saveSite } from "../_shared/site-save.ts";
import { directory as Deno, isAllowedOrigin } from "../_shared/device-runtime.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.5";

const cors={"Access-Control-Allow-Origin":"https://enlsafety.github.io","Access-Control-Allow-Headers":"content-type, x-client-info, apikey, authorization, x-enl-app","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const clean=(v:any)=>String(v??"").trim();
function actorFrom(body:any){const a=body?.actor||{};return {id:clean(a.id),name:clean(a.name)||"사용자",role:clean(a.role||body?.role),position:clean(a.position),siteId:clean(a.siteId||body?.siteId)};}

const roleNorm=(v:any)=>clean(v)==='final'?'manager':clean(v);
async function verifyActor(sql:any,body:any,strong=false){
  const a=actorFrom(body);
  if(!a.id||!["worker","field","safety","manager","executive"].includes(a.role))return null;
  if(["safety","manager","executive"].includes(a.role)){
    const rows=await sql`select user_id,name,role,position,active,password_hash from public.enl_hq_users where user_id=${a.id} limit 1`,u=rows[0];
    if(!u||u.active===false||roleNorm(u.role)!==a.role)return null;
    const hash=clean(body?.actorPasswordHash),stored=clean(u.password_hash);
    if(strong&&(!stored||hash!==stored))return null;
    return {id:clean(u.user_id),name:clean(u.name),role:roleNorm(u.role),position:clean(u.position),siteId:"",hasCredential:!!stored,proof:strong?"password":"account"};
  }
  const rows=await sql`select personnel_id::text as personnel_id,site_id,name,job_title,active,access_role,pin_hash from public.enl_site_personnel where personnel_id::text=${a.id} limit 1`,u=rows[0];
  if(!u||u.active===false||clean(u.site_id)!==a.siteId||clean(u.access_role)!==a.role)return null;
  const hash=clean(body?.actorPinHash),stored=clean(u.pin_hash);
  if(strong&&a.role==="field"&&(!stored||hash!==stored))return null;
  if(strong&&stored&&hash!==stored)return null;
  return {id:clean(u.personnel_id),name:clean(u.name),role:clean(u.access_role),position:clean(u.job_title),siteId:clean(u.site_id),hasCredential:!!stored,proof:strong&&stored?"pin":"account"};
}

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return json({ok:false,message:"method_not_allowed"},405);
  const origin=req.headers.get("origin")||"";if(!isAllowedOrigin(origin))return json({ok:false,message:"origin_not_allowed"},403);
  if(req.headers.get("x-enl-app")!=="incident-report-v2")return json({ok:false,message:"invalid_client"},403);
  const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";if(!dbUrl)return json({ok:false,message:"server_not_configured"},500);
  let body:any={};try{body=await req.json();}catch(_){return json({ok:false,message:"invalid_json"},400);}
  const action=clean(body?.action),now=new Date().toISOString();let actor=actorFrom(body),role=actor.role,siteId=actor.siteId||clean(body?.siteId);
  if(!['site_directory','site_list','site_audit_pull','site_upsert'].includes(action))return json({ok:false,message:'legacy_api_retired_update_required'},410);
  const sql=postgres(dbUrl,{prepare:false,max:4,connect_timeout:5,idle_timeout:2});
  try{
    if(!['site_directory','worker_lookup','worker_resolve','manager_lookup','manager_resolve'].includes(action)){
      const verified=await verifyActor(sql,body,true);if(!verified)return json({ok:false,message:'auth_proof_required'},403);
      actor=verified;role=actor.role;siteId=actor.siteId;
    }
    if(action==="site_directory"){const rows=await sql`select site_id,site_name,region,active from public.enl_site_master where active=true order by site_name`;return json({ok:true,sites:rows});}
    if(action==="site_list"){
      if(role!=="safety")return json({ok:false,message:"forbidden"},403);const sites=await sql`select * from public.enl_site_master order by active desc,site_name`;const people=await sql`select site_id,access_role,active from public.enl_site_personnel`;const count=new Map<string,{workers:number,field:number}>();for(const p of people){if(!p.active)continue;const c=count.get(p.site_id)||{workers:0,field:0};if(p.access_role==="worker")c.workers++;if(p.access_role==="field")c.field++;count.set(p.site_id,c);}return json({ok:true,sites:sites.map((s:any)=>({...s,worker_login_count:count.get(s.site_id)?.workers||0,field_login_count:count.get(s.site_id)?.field||0}))});
    }
    if(action==='site_upsert')return await sql.begin((tx:any)=>saveSite(tx,body,json));
    if(action==="site_audit_pull"){
      if(role!=="safety")return json({ok:false,message:"forbidden"},403);const sid=clean(body?.siteId);const rows=sid?await sql`select audit_id,site_id,action,editor_id,editor_name,editor_role,editor_position,changed_at from public.enl_site_audit where site_id=${sid} order by changed_at desc limit 50`:await sql`select audit_id,site_id,action,editor_id,editor_name,editor_role,editor_position,changed_at from public.enl_site_audit order by changed_at desc limit 50`;return json({ok:true,audit:rows});
    }
    return json({ok:false,message:"invalid_action"},400);
  }catch(e:any){
    console.error('site transaction failed',e?.code||e?.name||'unknown');
    return json({ok:false,message:'site_unavailable'},503);
  }finally{await sql.end({timeout:1}).catch(()=>{})}
});
