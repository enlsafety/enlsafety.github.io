export function createBriefHandler(postgres:any,solapi:any,hash:(s:string)=>Promise<string>,env:(s:string)=>string){
const sql=postgres(env('SUPABASE_DB_URL'),{prepare:false,max:2,idle_timeout:6,connect_timeout:5});
const kinds:Record<string,string>={video:'안전교육 영상',ppe:'보호구 도입 안내',safety:'안전작업 안내'};
const media:Record<string,string>={mp4:'video/mp4',pdf:'application/pdf',jpg:'image/jpeg',png:'image/png'};
const bucket='enl-safety-briefs',limit=50*1024*1024;
const uuid=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const fail=(message:string,status=400):never=>{throw Object.assign(new Error(message),{briefStatus:status})};
const required=['성명','사업장명','업무구분','요청사항','요청일자'];
// Match the actual registered fields and button. Never fall back to a generic paid template.
const templates:Record<string,string[]>={
 alert:['발생일자','발생장소','사고개요'], video:['영상제목','위험요인','안전수칙','영상시간'],
 ppe:['안내사항','검토사항'], work:['업무명','안내내용','요청사항','처리기한']
};
const buttonNames:Record<string,string>={alert:'사고사례확인',video:'안전영상시청',ppe:'안내자료확인',work:'업무바로가기'};
const works=['risk','policy','organization','request'];
function issue(t:any,k:string){
 const b=t.buttons?.[0];
 if(!t.imageId)return 'image';
 if(!b||t.buttons.length!==1||b.buttonType!=='WL')return 'buttons';
 // Use the registered on-site review wording, pinned by revision through confirmation.
 const label=String(b.buttonName||'').replace(/\s/g,'');
 if(k==='ppe'?!/^[가-힣]{1,22}(확인|검토|보기|열기|확인하기|검토하기|바로가기)$/.test(label):label!==buttonNames[k])return 'label';
 if(b.linkMo!=='https://#{자료주소}')return 'mobile';
 if(b.linkPc&&b.linkPc!==b.linkMo)return 'desktop';
 if(t.quickReplies?.length||t.ad||/#\{/.test(t.extra||''))return 'extra';
 return '';
}
async function inspectDistribution():Promise<Record<string,any>>{
 const channel=env('SOLAPI_PFID'),list:any[]=[];
 try{
  let next='';
  for(let page=0;page<5;page++){
   const r=await solapi('/kakao/v2/templates/?channelId='+encodeURIComponent(channel)+'&limit=50'+(next?'&startKey='+encodeURIComponent(next):''));
   list.push(...r.templateList);next=r.nextKey;if(!next)break;
  }
  if(next)throw Error('paging');
 }catch{return Object.fromEntries(Object.keys(templates).map(k=>[k,{status:'unavailable'}]))}
 return Object.fromEntries(await Promise.all(Object.entries(templates).map(async ([k,fields])=>{
  const candidates=list.filter(t=>{
   if(t.channelId!==channel||!t.templateId||t.isHidden||t.isDeleted)return false;
   const keys=new Set((String(t.content).match(/#\{[^}]+\}/g)||[]).map(v=>v.slice(2,-1)));
   return keys.size===fields.length+1&&['수신자명',...fields].every(name=>keys.has(name));
  });
  const matching=candidates.filter(t=>!issue(t,k));
  const approved=matching.filter(t=>t.status==='APPROVED');
  const item=approved.length===1?approved[0]:matching.find(t=>t.status==='PENDING'||t.status==='INSPECTING')||matching[0];
  const status=approved.length>1?'ambiguous':!item?(candidates.length?'mismatch':'missing'):
    item.status==='APPROVED'?'approved':item.status==='REJECTED'?'rejected':'pending';
  const diagnostic=status==='mismatch'?issue(candidates[0],k):'';
  if(!item||status==='ambiguous')return [k,{status,diagnostic}];
  const b=item.buttons[0];
  const revision=await hash(JSON.stringify([item.templateId,item.imageId,item.content,item.extra,b.buttonName,b.linkMo,b.linkPc]));
  return [k,{status,revision,id:item.templateId,content:item.content,extra:item.extra,button:b.buttonName}];
 })));
}
function distributionInput(b:any){
 const {type,fields,work,second,template,revision}=b.distribution||{};
 if(!Object.hasOwn(templates,type)||!fields||!template||
   b.kind!==({alert:'safety',video:'video',ppe:'ppe',work:'safety'} as Record<string,string>)[type]||
   (second!=null&&!(second==='pdf'&&b.media==='mp4'))||
   (type==='work'?(!works.includes(work)||b.media!=null):!!work))fail('invalid');
 const values:Record<string,string>={};
 for(const key of templates[type]){
  const v=fields[key];
  if(typeof v!=='string'||!v.trim()||v.length>130||/[\r\n#{}]|https?:|www\./i.test(v))fail('invalid');
  values[key]=v.trim();
 }
 return {type,fields:values,work,second,template,revision};
}
async function attachmentUrls(row:any){
 const links=[];
 for(const ext of [row.media,row.distribution?.second].filter(Boolean)){
  links.push({media:ext,url:await signed(await pathFor(row.author,row.id,ext),false)});
 }
 return {item:{...row,author:undefined,url:links[0]?.url||null,links}};
}

async function inspectTemplate(){
 const id=env('SOLAPI_TEMPLATE_NOTICE');
 if(!id||!env('SOLAPI_API_KEY')||!env('SOLAPI_API_SECRET')||!env('SOLAPI_PFID'))return {ready:false,status:'missing'};
 try{
  const t=await solapi('/kakao/v2/templates/'+encodeURIComponent(id));
  const keys=[...new Set<string>((JSON.stringify([t.content,t.buttons,t.emphasizeTitle,t.emphasizeSubtitle,t.header]).match(/#\{[^}]+\}/g)||[]).map(k=>k.slice(2,-1)))];
  const urls=(t.buttons||[]).flatMap((b:any)=>[b.linkMo,b.linkPc].filter(Boolean));
  const valid=t.templateId===id&&t.channelId===env('SOLAPI_PFID')&&!t.isHidden&&!t.isDeleted&&urls.length>0&&
    urls.every((u:string)=>/^https:\/\/(safety\.enlife\.co\.kr|enlsafety\.github\.io)\/(stable412\.html|#\{업무경로\})?$/.test(u))&&
    keys.every(k=>required.includes(k)||k==='업무경로')&&required.every(k=>keys.includes(k));
  const ready=t.status==='APPROVED'&&!!valid;
  return {ready,status:ready?'approved':t.status==='APPROVED'?'mismatch':'pending',keys,content:String(t.content||'')};
 }catch{return {ready:false,status:'unavailable'}}
}
let distributionAt=0,distributionHealth:ReturnType<typeof inspectDistribution>;
let healthTime=0,health:ReturnType<typeof inspectTemplate>;
async function configuration(){
 if(!health||healthTime<Date.now()-300000){healthTime=Date.now();health=inspectTemplate()}
 return await health;
}
async function storage(path:string,method:string,body?:any){
 const key=env('SUPABASE_SERVICE_ROLE_KEY');
 const res=await fetch(env('SUPABASE_URL')+'/storage/v1/'+path,{method,headers:{Authorization:'Bearer '+key,apikey:key,'Content-Type':'application/json'},
 body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!res.ok)fail('storage',502);
 return res.json();
}
async function signed(path:string,upload:boolean){
 if(upload){
  const get=()=>storage('bucket/'+bucket,'GET');
  let config=await get().catch(()=>null);
  if(!config){
   await storage('bucket','POST',{id:bucket,name:bucket,public:false,file_size_limit:limit,allowed_mime_types:Object.values(media)}).catch(()=>{});
   config=await get();
  }
  if(config.public!==false)fail('storage',502);
 }
 const prefix=(upload?'object/upload/sign/':'object/sign/')+bucket+'/'+path;
 const data=await storage(prefix,'POST',upload?{}:{expiresIn:1800});
 const url=upload?data.url:data.signedURL;
 if(!url?.startsWith('/'+prefix+'?'))fail('storage',502);
 return env('SUPABASE_URL')+'/storage/v1'+url;
}
const pathFor=async(author:string,id:string,ext:string)=>(await hash(author)).slice(0,24)+'/'+id+'.'+ext;
async function roster(db:any=sql){
 const rows:any[]=await db`select * from private.enl_safety_directory order by affiliation,name,account_key`;
 const groups=new Map<string,string>(),conflicts=new Set<string>();
 for(const r of rows){
  if(groups.has(r.phone)&&groups.get(r.phone)!==r.name)conflicts.add(r.phone);
  groups.set(r.phone,r.name);
 }
 return Promise.all(rows.map(async r=>{
  const reason=!/^010\d{8}$/.test(r.phone)?'휴대폰 번호 확인 필요':conflicts.has(r.phone)?'다른 이름과 번호 중복':'';
  const stamp=await hash(JSON.stringify([env('SUPABASE_SERVICE_ROLE_KEY'),r.account_key,r.name,r.affiliation,r.role,r.job,r.phone]));
  return {id:r.account_key,name:r.name,site:r.affiliation,role:r.role,job:r.job,reason,stamp,
   group:reason?null:await hash(env('SUPABASE_SERVICE_ROLE_KEY')+':phone:'+r.phone),phone:r.phone};
 }));
}
function message(t:any,p:any,k:string,title:string){
 const v:Record<string,string>={'성명':p.name,'사업장명':p.site,'업무구분':kinds[k],'요청사항':title+' · 통합앱의 안전 안내에서 확인해 주세요.',
 '요청일자':new Date(Date.now()+32400000).toISOString().slice(0,10),'업무경로':'stable412.html'};
 return {type:'ATA',to:p.phone,kakaoOptions:{pfId:env('SOLAPI_PFID'),templateId:env('SOLAPI_TEMPLATE_NOTICE'),disableSms:true,
  variables:Object.fromEntries(t.keys.map((key:string)=>['#{'+key+'}',v[key]]))}};
}
async function dispatch(id:string,people:any[],spec:any,kind:string,title:string){
 // The insert is the one-time claim. Unknown provider results are never retried automatically.
 const messages=people.map(p=>{
  if(!spec.distribution)return message(spec,p,kind,title);
  const vars={'수신자명':p.name,...spec.distribution.fields,'자료주소':'safety.enlife.co.kr/stable412.html?brief='+id};
  return {type:'ATA',to:p.phone,kakaoOptions:{pfId:env('SOLAPI_PFID'),templateId:spec.id,disableSms:true,
   variables:Object.fromEntries(Object.entries(vars).map(([key,v])=>['#{'+key+'}',v]))}};
 });
 let result:any;
 try{result=await solapi('/messages/v4/send-many/detail',{messages})}catch(e){
  if(/^provider_http_4(00|01|03|04|22)$/.test(String((e as Error).message)))result={failedMessageList:messages};
 }
 const group=result?.groupInfo?.groupId||null,errors=result?.failedMessageList;
 const failed=new Set(Array.isArray(errors)?errors.map((x:any)=>String(x.to||'').replace(/\D/g,'')):[]);
 const clear=Array.isArray(errors)&&failed.size===errors.length&&[...failed].every(n=>people.some(p=>p.phone===n));
 const changes=people.map(p=>({account_key:p.id,state:failed.has(p.phone)?'failed':group&&clear?'accepted':'unknown'}));
 await sql`update private.enl_safety_brief_targets t set state=x.state,group_id=${group}
 from jsonb_to_recordset(${sql.json(changes)}::jsonb) as x(account_key text,state text)
 where t.brief_id=${id} and t.account_key=x.account_key and t.state='sending'`;
}
async function send(a:any,b:any){
 const {id,kind,media:ext}=b,title=String(b.title||'').trim(),body=String(b.body||'').trim();
 if(!uuid(id)||!Object.hasOwn(kinds,kind)||!title||title.length>60||/[\r\n#{}]|https?:|www\./i.test(title)||!body||body.length>4000||
   (ext!==null&&!Object.hasOwn(media,ext))||(kind==='video'&&ext!=='mp4')||b.confirmPaid!==true||
   !Array.isArray(b.people)||!b.people.length||b.people.length>500)fail('invalid');
 const dist=b.distribution?distributionInput(b):null;
 let spec:any;
 if(dist){
  const lookup=await inspectDistribution(),t=lookup[dist.type];
  if(t?.status!=='approved'||t.id!==dist.template||t.revision!==dist.revision)fail('template',409);
  spec={...t,distribution:dist};
 }else{
  spec=await inspectTemplate();
  if(!spec.ready)fail('template',409);
 }
 const created=await sql.begin(async (tx:any)=>{
  for(const ext of [b.media,dist?.second].filter(Boolean)){
   const [file]=await tx`select 1 from storage.objects where bucket_id=${bucket} and name=${await pathFor(a.account_key,id,ext)}
    and metadata->>'mimetype'=${media[ext]} and (metadata->>'size')::bigint between 16 and ${limit}
    and created_at>now()-interval '2 hours'`;
   if(!file)fail('file',409);
  }
  const current=await roster(tx),byId=new Map(current.map(r=>[r.id,r] as const));
  const people=b.people.map((item:any)=>{
   const p=byId.get(item?.id);
   if(!p||p.reason||p.stamp!==item?.stamp)fail('changed',409);
   return p;
  });
  if(new Set(people.map((p:any)=>p.phone)).size!==people.length)fail('duplicate',409);
  if(dist?.type==='work'&&people.some((p:any)=>['worker','hq_worker'].includes(p.role)))fail('invalid');
  const [record]=await tx`insert into private.enl_safety_briefs(id,author,author_name,kind,title,body,media,distribution)
   values(${id},${a.account_key},${a.name},${kind},${title},${body},${ext},${dist?tx.json(dist):null}) on conflict do nothing returning id`;
  if(!record)fail('already',409);
  const recipients=people.map((p:any)=>({account_key:p.id,recipient:p.name,affiliation:p.site}));
  await tx`insert into private.enl_safety_brief_targets(brief_id,account_key,recipient,affiliation,state)
    select ${id},account_key,recipient,affiliation,'sending' from jsonb_to_recordset(${tx.json(recipients)}::jsonb)
    as x(account_key text,recipient text,affiliation text)`;
  return people;
 });
 await dispatch(id,created,spec,kind,title);
 return {id};
}

async function handle(b:any){
 if(!/^[a-f0-9]{64}$/.test(b?.deviceSession||'')||!b.actor?.id)fail('device_session_required',403);
 const [a]=await sql`select d.account_key,d.name,d.role,d.affiliation from private.enl_device_sessions s left join private.enl_safety_directory d using(account_key)
   where s.token_hash=${await hash(b.deviceSession)} and s.expires_at>now()`;
 if(!a)fail('device_session_required',403);
 // A valid session may belong to a demonstration account outside the recipient directory.
 if(!a.account_key)fail('forbidden',403);
 const role=a.role==='hq_worker'?'worker':a.role;
 const key=(role==='worker'?'worker:':role==='field'?'site:':'hq:')+b.actor.id;
 if(role!==b.actor.role||a.account_key!==key)fail('forbidden',403);
 if(role==='worker'){
  const loginKey=a.role==='hq_worker'?b.actor.id:'site:'+b.actor.id;
  const [policy]=await sql`select initial from private.enl_password_schedule where account_key=${loginKey}`;
  if(policy?.initial!==false)fail('password_change',403);
 }
 const {action,id}=b,admin=a.role==='safety';
 if(action==='brief_count'){
  const [row]=await sql`select count(*)::int pending from private.enl_safety_brief_targets where account_key=${key} and recipient=${a.name} and opened_at is null`;
  return row;
 }
 if(action==='brief_inbox')return {rows:await sql`select m.id,m.title,m.kind,m.distribution->>'type' as category,m.media,m.author_name,m.created_at,t.opened_at
    from private.enl_safety_brief_targets t join private.enl_safety_briefs m on m.id=t.brief_id
    where t.account_key=${key} and t.recipient=${a.name} order by m.created_at desc`};
 if(action==='brief_open'&&uuid(id)){
  const [row]=await sql`select m.* from private.enl_safety_briefs m join private.enl_safety_brief_targets t on t.brief_id=m.id
   where m.id=${id} and t.account_key=${key} and t.recipient=${a.name}`;
  if(!row)fail('forbidden',403);
  const opened=await attachmentUrls(row);
  await sql`update private.enl_safety_brief_targets set opened_at=now() where brief_id=${id} and account_key=${key} and opened_at is null`;
  return opened;
 }
 if(!admin)fail('forbidden',403);
 if(action==='brief_directory'){
  if(b.distribution===true){
   const [list,templates]=await Promise.all([roster(),inspectDistribution()]);
   return {rows:list.map(({phone,...r})=>r),templates};
  }
  const [list,spec]=await Promise.all([roster(),configuration()]);
  return {rows:list.map(({phone,...r})=>r),ready:spec.ready,status:spec.status,template:spec.ready?spec.content:''};
 }
 if(action==='brief_upload'&&uuid(id)&&Object.hasOwn(media,b.media)&&Number.isInteger(b.size)&&b.size>=16&&b.size<=limit){
  const [exists]=await sql`select 1 from private.enl_safety_briefs where id=${id}`;
  if(exists)fail('already',409);
  return {url:await signed(await pathFor(key,id,b.media),true)};
 }
 if(action==='brief_send')return await send(a,b);
 if(action==='brief_outbox')return {rows:await sql`select m.id,m.created_at,m.kind,m.distribution->>'type' as category,m.title,m.media,count(*)::int total,
    count(t.opened_at)::int opened,count(*) filter(where t.state='accepted')::int accepted,
    count(*) filter(where t.state='failed')::int failed
    from private.enl_safety_briefs m join private.enl_safety_brief_targets t on t.brief_id=m.id
    where m.author=${key} group by m.id order by m.created_at desc`};
 if(action==='brief_report'&&uuid(id)){
  const [item]=await sql`select * from private.enl_safety_briefs where id=${id} and author=${key}`;
  if(!item)fail('forbidden',403);
  const rows=await sql`select recipient,affiliation,state,opened_at from private.enl_safety_brief_targets where brief_id=${id} order by affiliation,recipient`;
  return {...await attachmentUrls(item),rows};
 }
 fail('invalid');
}
return async (req:Request)=>{
 const origin=req.headers.get('origin')||'';
 if(origin&&!['https://safety.enlife.co.kr','https://enlsafety.github.io'].includes(origin))return new Response(null,{status:403});
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',
 'Access-Control-Allow-Origin':origin||'https://safety.enlife.co.kr','Access-Control-Allow-Headers':'content-type,apikey,authorization,x-client-info','Access-Control-Allow-Methods':'POST,GET,OPTIONS'};
 const reply=(body:any,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method==='GET'&&new URL(req.url).pathname.endsWith('/health')){
  // Aggregate availability only. Do not expose the channel, names, IDs, content or recipient data.
  if(new URL(req.url).searchParams.get('distribution')==='1'){
   if(!distributionHealth||distributionAt<Date.now()-300000){distributionAt=Date.now();distributionHealth=inspectDistribution()}
   const summary:Record<string,number>={};
   for(const {status,diagnostic} of Object.values(await distributionHealth)){
    const key=diagnostic||status;summary[key]=(summary[key]||0)+1;
   }
   return reply({ready:summary.approved===4,summary});
  }
  const {ready,status}=await configuration();
  return reply({ready,status});
 }
 if(req.method!=='POST')return reply({ok:false},405);
 try{
  const body=await req.json();
  return reply({ok:true,...await handle(body)});
 }catch(e:any){
  return reply({ok:false,message:e?.briefStatus?e.message:'unavailable'},e?.briefStatus||503);
 }
};
}
