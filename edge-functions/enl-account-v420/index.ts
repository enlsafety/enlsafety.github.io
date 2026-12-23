import postgres from "npm:postgres@3.4.5";
import { hasHealth as Deno, hashToken, issueSession, isAllowedOrigin } from "../_shared/device-runtime.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ORIGIN="https://enlsafety.github.io";
const CLIENT="incident-report-v2";

const headers={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"content-type, x-enl-app","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
const clean=(v:any)=>String(v??"").trim();
const roleNorm=(v:any)=>clean(v)==="final"?"manager":clean(v);
const validHash=(v:any)=>/^[0-9a-f]{64}$/i.test(clean(v));

let pool:ReturnType<typeof postgres>|undefined;
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers});
  if(req.method!=="POST")return json({ok:false,message:"method_not_allowed"},405);
  const origin=req.headers.get("origin")||"";
  if(!isAllowedOrigin(origin))return json({ok:false,message:"origin_not_allowed"},403);
  if(req.headers.get("x-enl-app")!==CLIENT)return json({ok:false,message:"invalid_client"},403);
  let body:any={};try{body=await req.json()}catch{return json({ok:false,message:"invalid_json"},400)}
  const action=clean(body.action),actor=body.actor||{},actorId=clean(actor.id),actorRole=roleNorm(actor.role),actorSite=clean(actor.siteId);

  async function verifiedSafety(sql:any,proof:string){
    if(!actorId||actorRole!=="safety"||!validHash(proof))return null;
    const [data]=await sql`select user_id,name,role,position,active,password_hash from public.enl_hq_users
      where user_id=${actorId} and active and role='safety' for share`;
    if(!data||data.active===false||roleNorm(data.role)!=="safety"||clean(data.password_hash)!==proof)return null;
    return {id:clean(data.user_id),name:clean(data.name),role:"safety",position:clean(data.position)};
  }

  try{
    if(action==="health")return json({ok:true,version:"4.2.0-account1"});

    if(action==="password_change_self"){
      const currentHash=clean(body.currentPasswordHash),newHash=clean(body.newPasswordHash);
      if(!validHash(currentHash)||!validHash(newHash))return json({ok:false,message:"invalid_password_hash"},400);
      if(currentHash===newHash)return json({ok:false,message:"same_password"},409);
      const hw=actorRole==='worker'&&actorId.startsWith('hq:'),hqId=hw?actorId.slice(3):actorId;
      const hq=hw||["safety","manager","executive"].includes(actorRole),key=hw?actorId:(hq?'hq:':'site:')+actorId;
      const sql=postgres(Deno.env.get('SUPABASE_DB_URL')||'',{prepare:false,max:1,connect_timeout:5});
      try{return await sql.begin(async(tx:any)=>{
        const [u]=hq?await tx`select role,password_hash as proof from public.enl_hq_users where user_id=${hqId} and active for update`:
          await tx`select access_role as role,pin_hash as proof,site_id,job_title,phone from public.enl_site_personnel where personnel_id::text=${actorId} and active for update`;
        if(!u||roleNorm(u.role)!==(hw?'hq_worker':actorRole)||hw&&actorSite!=='hq'||!hq&&u.site_id!==actorSite)return json({ok:false,message:'forbidden'},403);
        if(u.proof!==currentHash)return json({ok:false,message:'current_password_incorrect'},401);
        const sessionKey=actorRole==='worker'?'worker:'+actorId:key;
        const [session]=await tx`select device_hash from private.enl_device_sessions where token_hash=${await hashToken(body.deviceSession)} and account_key=${sessionKey} and expires_at>now()`;
        if(!session)return json({ok:false,message:'device_session_required'},403);
        const digits=String(u.phone||'').replace(/\D/g,'');
        if(!hq&&digits.length>=4&&await hashToken(digits.slice(-4))===newHash)return json({ok:false,message:'initial_password_reused'},400);
        if(hq)await tx`update public.enl_hq_users set password_hash=${newHash},updated_at=now(),updated_by_id=${hqId},updated_by_role=${hw?'hq_worker':actorRole} where user_id=${hqId}`;
        else await tx`update public.enl_site_personnel set pin_hash=${newHash},updated_at=now(),updated_by_id=${actorId},updated_by_role=${actorRole},updated_by_position=${u.job_title} where personnel_id::text=${actorId}`;
        const [policy]=await tx`select initial,next_prompt as "nextPrompt",now() as "serverNow" from private.enl_password_schedule where account_key=${key}`;
        return json({ok:true,...await issueSession(tx,sessionKey,session.device_hash),passwordPolicy:policy});
      })}finally{await sql.end({timeout:1})}
    }

    if(action==="password_reset_safety"){
      const proof=clean(body.actorPasswordHash),newHash=clean(body.newPasswordHash),target=body.target||{},kind=clean(target.kind),targetId=clean(target.id);
      if(!validHash(proof)||!validHash(newHash)||!targetId||!["hq","site"].includes(kind))return json({ok:false,message:"invalid_input"},400);
      pool??=postgres(Deno.env.get('SUPABASE_DB_URL')||'',{prepare:false,max:2,idle_timeout:5,connect_timeout:5});
      return await pool.begin(async(sql:any)=>{
        const safety=await verifiedSafety(sql,proof);
        if(!safety)return json({ok:false,message:'safety_password_incorrect'},401);
        if(kind==='hq'){
          const [target]=await sql`update public.enl_hq_users set password_hash=${newHash},updated_at=now(),
            updated_by_id=${safety.id},updated_by_name=${safety.name},updated_by_role='safety'
            where user_id=${targetId} and active and role in ('manager','final','executive','hq_worker') returning name,role`;
          if(!target)return json({ok:false,message:'invalid_target'},404);
          return json({ok:true,target:{kind,id:targetId,name:target.name,role:roleNorm(target.role)}});
        }
        const [person]=await sql`update public.enl_site_personnel set pin_hash=${newHash},updated_at=now(),
          updated_by_id=${safety.id},updated_by_name=${safety.name},updated_by_role='safety',updated_by_position=${safety.position}
          where personnel_id::text=${targetId} and active and access_role='field' and job_title in ('현장소장','파트장','서무')
          returning name,job_title,site_id`;
        if(!person)return json({ok:false,message:'invalid_target'},404);
        return json({ok:true,target:{kind,id:targetId,name:person.name,position:person.job_title,siteId:person.site_id}});
      });
    }
    return json({ok:false,message:'invalid_action'},400);
  }catch(e:any){
    console.error('account transaction failed',e?.code||e?.name||'unknown');
    return json({ok:false,message:'account_unavailable'},503);
  }
});
