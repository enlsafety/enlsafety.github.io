import postgres from 'npm:postgres@3.4.5'
import {check,today} from './model.mjs'
import {admin} from './report.mjs'
import {bridge,digest,ready} from './bridge.mjs'
const env=(k:string)=>Deno.env.get(k)
let sql:ReturnType<typeof postgres>|undefined
const allowed=['https://safety.enlife.co.kr','https://enlsafety.github.io']
Deno.serve(async (req:Request)=>{
 if(!new URL(req.url).pathname.endsWith('/enl-hq-auth/client-dashboard'))
  return Response.json({ok:false,message:"legacy_api_retired_update_required"}, {status:410,headers:{"Cache-Control":"no-store"}})
 const origin=req.headers.get('origin')||''
 const headers=new Headers({'Cache-Control':'no-store','Content-Type':'application/json','Vary':'Origin','Access-Control-Allow-Headers':'content-type, x-enl-app','Access-Control-Allow-Methods':'POST, OPTIONS'})
 if(allowed.includes(origin))headers.set('Access-Control-Allow-Origin',origin)
 const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers})
 try{
  check(!origin||allowed.includes(origin),'denied',403)
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
  check(req.method==='POST','method',405)
  check(req.headers.get('content-type')?.startsWith('application/json')&&Number(req.headers.get('content-length')||0)<16384)
  const raw=await req.text()
  check(raw.length<=16384)
  const b=JSON.parse(raw),now=today()
  const external=['issue','exchange','summary','revoke'].includes(b?.action)
  if(external){
   check(!origin&&ready(env),'integration_off',403)
   const key=env(['issue','revoke'].includes(b.action)?'ENL_COURSE_KEY':'ENL_DASHBOARD_GATEWAY_KEY')
   check(await digest(req.headers.get('authorization')||'')===await digest('Bearer '+key),'denied',403)
  }else{
   check(['list','settings','save','audit','preview'].includes(b?.action))
   check(allowed.includes(origin)&&req.headers.get('x-enl-app')==='incident-report-v2'&&b.actor?.role==='safety'&&typeof b.actor.id==='string'&&typeof b.actorPasswordHash==='string'&&b.actorPasswordHash.length>0&&typeof b.deviceSession==='string'&&/^[0-9a-f]{64}$/.test(b.deviceSession),'denied',403)
  }
  sql??=postgres(env('SUPABASE_DB_URL')!,{prepare:false,max:3,connect_timeout:6,idle_timeout:4})
  const result=await sql.begin(async tx=>{
   if(external)return await bridge(tx,b,now,env)
   const [ok]=await tx`select 1 from private.enl_device_sessions d join public.enl_hq_users u on d.account_key='hq:'||u.user_id
    where u.role='safety' and u.active is true and u.user_id=${b.actor.id} and u.password_hash=${b.actorPasswordHash}
    and d.expires_at>now() and d.token_hash=${await digest(b.deviceSession)} for share of u,d`
   check(ok,'denied',403)
   return await admin(tx,b,now,ready(env))
  })
  return json({ok:true,...result})
 }catch(e:any){
  if(e.code==='23505')return json({ok:false,message:'code_in_use'},409)
  if(e instanceof SyntaxError)return json({ok:false,message:'invalid_input'},400)
  if([400,403,405,409,429,503].includes(e.status))return json({ok:false,message:e.message},e.status)
  console.error('dashboard operation failed',String(e.code||'unknown').slice(0,12))
  return json({ok:false,message:'unavailable'},503)
 }
})
