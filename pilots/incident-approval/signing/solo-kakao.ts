// One permanent reservation per test identity. A timeout may mean the provider accepted
// the request, so an uncertain submission is never retried.
const env=(name:string)=>Deno.env.get(name)||'';
const encoder=new TextEncoder();
export const hash=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
async function solapi(path:string,body?:unknown){
 const date=new Date().toISOString(),salt=crypto.randomUUID();
 const key=await crypto.subtle.importKey('raw',encoder.encode(env('SOLAPI_API_SECRET')),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(date+salt))),b=>b.toString(16).padStart(2,'0')).join('');
 const r=await fetch('https://api.solapi.com'+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
 headers:{Authorization:'HMAC-SHA256 apiKey='+env('SOLAPI_API_KEY')+', date='+date+', salt='+salt+', signature='+sig,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 if(!r.ok)throw Error('provider_http_'+r.status);return r.json();
}
const registeredNames=['API_KEY','API_SECRET','PFID','TEMPLATE_SIGN','TEMPLATE_NOTICE','TEMPLATE_RESULT'];
const site='https://enlsafety.github.io/';
const signedUrls=['https://safety.enlife.co.kr/?sign=#{서명토큰}'];
const noticeUrls=[site,site+'#{업무경로}',site+'stable412.html'];
const vars:Record<string,string[]>={SIGN:['성명','사업장명','서명대상','실시일','요청자','서명토큰'],NOTICE:['성명','사업장명','업무구분','요청사항','요청일자','업무경로'],RESULT:['성명','사업장명','업무구분','처리결과','처리일자','처리자','업무경로']};
async function template(kind:string){
 const id=env('SOLAPI_TEMPLATE_'+kind);
 if(!id||!env('SOLAPI_API_KEY')||!env('SOLAPI_API_SECRET')||!env('SOLAPI_PFID'))return {state:'MISSING_CONFIG',usable:false,variables:[]};
 try{
  const t=await solapi('/kakao/v2/templates/'+encodeURIComponent(id));
  const keys=[...new Set((JSON.stringify([t.content,t.buttons,t.emphasizeTitle,t.emphasizeSubtitle,t.header]).match(/#\{[^}]+\}/g)||[]).map(k=>k.slice(2,-1)))];
  const urls=(t.buttons||[]).flatMap((b:any)=>[b.linkMo,b.linkPc].filter(Boolean));
  const allowed=kind==='SIGN'?signedUrls:noticeUrls;
  const matches=t.templateId===id&&t.channelId===env('SOLAPI_PFID')&&!t.isHidden&&!t.isDeleted&&urls.length>0&&urls.every((u:string)=>allowed.includes(u))&&keys.every(k=>vars[kind].includes(k))&&keys.includes('성명')&&(kind!=='SIGN'||['사업장명','실시일','요청자','서명토큰'].every(k=>keys.includes(k)));
  return {state:['APPROVED','PENDING','INSPECTING','REJECTED'].includes(t.status)?t.status:'UNKNOWN',usable:t.status==='APPROVED'&&matches,linkAndFieldsMatch:matches,variables:keys.filter(k=>vars[kind].includes(k))};
 }catch(e){return {state:String(e.message).match(/^provider_http_\d+$/)?.[0]||'LOOKUP_FAILED',usable:false,variables:[]};}
}
export async function health(){
 const items=await Promise.all(['SIGN','NOTICE','RESULT'].map(async k=>[k,await template(k)]));
 return {registered:Object.fromEntries(registeredNames.map(k=>[k,!!env('SOLAPI_'+k)])),templates:Object.fromEntries(items)};
}
const descriptions:Record<string,string>={'solo-clerk':'재발방지조치 작성','solo-chief':'재발방지조치 확인','solo-safety':'재발방지조치 검토','solo-manager':'사고보고 열람','solo-exec1':'경영진 결재','solo-exec2':'경영진 결재','solo-hq1':'테스트 사고 임시 결재','solo-hq2':'테스트 사고 임시 결재','solo-president':'최종 결재'};
export async function flush(sql:any){
 const jobs=await sql`select i.account_id from enl_solo_test.invitations i,enl_solo_test.campaign c where c.live and c.case_id is not null and i.state='ready' and (i.account_id<>'solo-clerk' or exists(select 1 from enl_solo_test.enl_incident_shared x where x.incident_id=c.case_id and x.payload#>>'{corrective,status}'='submitted')) order by i.account_id`;
 const lookups=new Map();
 for(const j of jobs){
  const kind=j.account_id==='solo-manager'?'NOTICE':'SIGN';
  if(!lookups.has(kind))lookups.set(kind,await template(kind));
  const spec=lookups.get(kind);if(!spec.usable)continue;
  const row=await sql.begin(async(tx:any)=>{
   const [c]=await tx`select * from enl_solo_test.campaign where live and case_id is not null for update`;if(!c)return;
   const [counts]=await tx`select count(*)::int n from enl_solo_test.invitations where attempted_at is not null`;
   if(counts.n>=Math.min(c.max_attempts,9))return;
   const [claim]=await tx`update enl_solo_test.invitations set state='claimed',attempted_at=now() where account_id=${j.account_id} and state='ready' and attempted_at is null returning account_id`;
   if(!claim)return;
   const [a]=await tx`select name,invite from enl_solo_test.accounts where id=${j.account_id}`;return {...a,to:c.recipient};
  });
  if(!row)continue;
  const token='solo_'+row.invite,task='[모의 검수] '+descriptions[j.account_id];
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
  const values:Record<string,string>={'성명':row.name,'사업장명':'테스트사업장','서명대상':task,'실시일':'2026-12-08','요청자':'테스트안전관리자','서명토큰':token,'업무구분':'사고보고 모의 검수','요청사항':task,'요청일자':day,'업무경로':'stable412.html#solo='+token};
  const variables=Object.fromEntries(spec.variables.map((k:string)=>['#{'+k+'}',values[k]]));
  let state='unconfirmed',group=null;
  try{const result=await solapi('/messages/v4/send-many/detail',{messages:[{to:row.to,type:'ATA',kakaoOptions:{pfId:env('SOLAPI_PFID'),templateId:env('SOLAPI_TEMPLATE_'+kind),disableSms:true,variables}}]});
   if(result.groupInfo?.groupId&&!result.failedMessageList?.length){state='accepted';group=result.groupInfo.groupId;}
  }catch{}
  await sql`update enl_solo_test.invitations set state=${state},group_id=${group} where account_id=${j.account_id} and state='claimed'`;
 }
}
