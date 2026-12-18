import { saveSite } from "../_shared/site-save.ts";
import { restricted as Deno, isAllowedOrigin } from "../_shared/device-runtime.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.5";
const ORIGIN="https://enlsafety.github.io";
const CLIENT="incident-report-v2";
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"content-type, x-enl-app","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const clean=(v:any)=>String(v??"").trim();
let pool:ReturnType<typeof postgres>|undefined;
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({ok:false,message:"method_not_allowed"},405);
 const origin=req.headers.get("origin")||"";if(!isAllowedOrigin(origin))return json({ok:false,message:"origin_not_allowed"},403);
 if(req.headers.get("x-enl-app")!==CLIENT)return json({ok:false,message:"invalid_client"},403);
 let body:any={};try{body=await req.json()}catch{return json({ok:false,message:"invalid_json"},400)}
 if(clean(body.action)!=='site_upsert')return json({ok:false,message:'invalid_action'},400);
  try{
    pool??=postgres(Deno.env.get('SUPABASE_DB_URL')||'',{prepare:false,max:2,idle_timeout:5,connect_timeout:5});
    return await pool.begin(async(sql:any)=>{
      return saveSite(sql,body,json);
    });
  }catch(e:any){
    console.error('site transaction failed',e?.code||e?.name||'unknown');
    return json({ok:false,message:'site_unavailable'},503);
  }
});
