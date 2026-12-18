import postgres from 'npm:postgres@3.4.5';
const env=(name:string)=>Deno.env.get(name)||'';
const encoder=new TextEncoder();
const hash=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
async function solapi(path:string,body?:unknown){
 const date=new Date().toISOString(),salt=crypto.randomUUID();
 const key=await crypto.subtle.importKey('raw',encoder.encode(env('SOLAPI_API_SECRET')),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(date+salt))),b=>b.toString(16).padStart(2,'0')).join('');
 const r=await fetch('https://api.solapi.com'+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
 headers:{Authorization:'HMAC-SHA256 apiKey='+env('SOLAPI_API_KEY')+', date='+date+', salt='+salt+', signature='+sig,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 if(!r.ok)throw Error('provider_http_'+r.status);return r.json();
}
const signedUrls=['https://safety.enlife.co.kr/?sign=#{서명토큰}'];
const vars={SIGN:['성명','사업장명','서명대상','실시일','요청자','서명토큰']};
async function template(kind:'SIGN'){
 const id=env('SOLAPI_TEMPLATE_'+kind);
 if(!id||!env('SOLAPI_API_KEY')||!env('SOLAPI_API_SECRET')||!env('SOLAPI_PFID'))return {state:'MISSING_CONFIG',usable:false,variables:[]};
 try{
  const t=await solapi('/kakao/v2/templates/'+encodeURIComponent(id));
  const keys=[...new Set((JSON.stringify([t.content,t.buttons,t.emphasizeTitle,t.emphasizeSubtitle,t.header]).match(/#\{[^}]+\}/g)||[]).map(k=>k.slice(2,-1)))];
  const urls=(t.buttons||[]).flatMap((b:any)=>[b.linkMo,b.linkPc].filter(Boolean));
  const allowed=signedUrls;
  const matches=t.templateId===id&&t.channelId===env('SOLAPI_PFID')&&!t.isHidden&&!t.isDeleted&&urls.length>0&&urls.every((u:string)=>allowed.includes(u))&&keys.every(k=>vars[kind].includes(k))&&keys.includes('성명')&&(kind!=='SIGN'||['사업장명','실시일','요청자','서명토큰'].every(k=>keys.includes(k)));
  return {state:['APPROVED','PENDING','INSPECTING','REJECTED'].includes(t.status)?t.status:'UNKNOWN',usable:t.status==='APPROVED'&&matches,linkAndFieldsMatch:matches,variables:keys.filter(k=>vars[kind].includes(k))};
 }catch(e){return {state:String(e.message).match(/^provider_http_\d+$/)?.[0]||'LOOKUP_FAILED',usable:false,variables:[]};}
}
const phaseNames:Record<string,string>={author:'작성',chief:'확인',both:'작성 및 확인',safety:'검토',executive:'경영진 승인',president:'사장 최종 승인'};
async function dispatch(pool:any,spec:any){
 // Commit the claim before any paid request. An interrupted submission is never automatically replayed.
 const jobs=await pool.begin(async(t:any)=>{
  const pending=await t`select j.id,j.incident,j.stage,j.actor_key,j.recipient,j.token,j.phone_hash,
    i.payload->>'occurredAt' as day,i.payload#>>'{officialRecord,signRequest,requestedByName}' as issuer,
    m.site_name,private.enl_talk_current(i.payload,j) as eligible,
    private.enl_talk_phone(j.actor_key,j.recipient,i.site_id,j.stage) as phone
    from private.enl_talk_jobs j join public.enl_incident_active i on i.incident_id=j.incident
    join public.enl_site_master m on m.site_id=i.site_id and m.active
    where j.state='queued' order by j.queued_at limit 16 for update of j skip locked`;
  const sending=[];
  for(const j of pending){
   const state=!j.eligible?'cancelled':!spec.usable?'blocked':!j.phone||await hash(j.phone)!==j.phone_hash?'invalid':'sending';
   await t`update private.enl_talk_jobs set state=${state},attempted_at=case when ${state}::text='sending' then clock_timestamp() else null end where id=${j.id}`;
   if(state==='sending')sending.push(j);
  }
  return sending;
 });
 await Promise.all(jobs.map(async(j:any)=>{
  const vals:Record<string,string>={'성명':j.recipient,'사업장명':j.site_name,'서명대상':'사고보고 결재 · '+phaseNames[j.stage],
    '실시일':/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d\d:\d\d)$/.test(j.day)&&Number.isFinite(Date.parse(j.day))?new Date(Date.parse(j.day)+32400000).toISOString().slice(0,10):String(j.day).slice(0,10),'요청자':j.issuer,'서명토큰':'inc_'+j.token};
  const variables=Object.fromEntries(spec.variables.map((k:string)=>['#{'+k+'}',vals[k]]));
  let result='unknown',group=null;
  try{
   const res=await solapi('/messages/v4/send-many/detail',{messages:[{type:'ATA',to:j.phone,
     kakaoOptions:{pfId:env('SOLAPI_PFID'),templateId:env('SOLAPI_TEMPLATE_SIGN'),disableSms:true,variables}}]});
   group=res.groupInfo?.groupId||null;
   if(res.failedMessageList?.length)result='failed';
   else if(group&&Array.isArray(res.failedMessageList))result='accepted';
  }catch(e){if(/^provider_http_4(00|01|03|04|22)$/.test(e.message))result='failed'}
  await pool`update private.enl_talk_jobs set state=${result},group_id=${group} where id=${j.id} and state='sending'`;
 }));
 return jobs.length;
}
Deno.serve(async(req:Request)=>{
 const out=(data:any,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(req.method!=='POST')return out({},405);
 const secret=req.headers.get('x-dispatch-key')||'';
 if(!/^[0-9a-f]{64}$/.test(secret))return out({},403);
 const sql=postgres(env('SUPABASE_DB_URL'),{prepare:false,max:3,connect_timeout:5,idle_timeout:2});
 try{
  if(!(await sql`delete from private.enl_talk_wake_keys where digest=sha256(convert_to(${secret},'UTF8')) and expires_at>now() returning 1`).length)return out({},403);
  const spec=await template('SIGN');
  return out({processed:await dispatch(sql,spec)});
 }catch{return out({error:'dispatcher'},500)}
 finally{await sql.end({timeout:1})}
});
