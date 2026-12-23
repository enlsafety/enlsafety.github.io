'use strict';
const {PGlite}=require('@electric-sql/pglite'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(f,'utf8');
function adapter(db){
 const sql=async(parts,...params)=>(await db.query(parts.reduce((a,b,i)=>a+'$'+i+b),params)).rows;
 sql.json=JSON.stringify;
 sql.begin=cb=>db.transaction(t=>cb(adapter(t)));
 return sql;
}
(async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role authenticated;create role anon;create schema private;create schema storage;
 create table storage.objects(bucket_id text,name text,metadata jsonb,created_at timestamptz default now());
 create table private.enl_device_sessions(account_key text,token_hash text,expires_at timestamptz default now()+interval '1 hour');
 create table private.enl_password_schedule(account_key text,initial boolean);
 create table public.enl_hq_users(user_id text,name text,position text,role text,email text,department text,active boolean default true,source text);
 create table public.enl_site_master(site_id text,site_name text,active boolean default true);
 create table public.enl_site_personnel(personnel_id text,name text,job_title text,phone text,site_id text,access_role text,active boolean default true,source text);
 create table private.enl_talk_contacts(user_id text,person text,email text,phone text);
 insert into public.enl_hq_users values('a','안전','과장','safety','a','본사'),('e','임원','이사','executive','e','본사'),('h','근무자','사원','hq_worker','h','관리');
 insert into private.enl_talk_contacts values('h','근무자','h','01000000001');
 insert into public.enl_site_master values('s','가상현장');
 insert into public.enl_site_personnel values('b','현장직원','사원','01000000002','s','worker'),('c','현장직원','사원','01000000002','s','worker');
 insert into private.enl_password_schedule values('site:b',false),('hq:h',false);`);
 await db.exec(read('supabase/migrations/20261223040000_safety_briefs.sql'));
 await db.exec(read('supabase/migrations/20261223090000_brief_distribution.sql'));
 const sql=adapter(db);let sends=0,state='APPROVED',lost=false,serve;
 const code=require('node:module').stripTypeScriptTypes(read('edge-functions/enl-incident-notify/index.ts').replace(/^import .*$/gm,'')+'\n'+read('edge-functions/enl-incident-notify/briefs.ts').replace('export function','function').replace('return async (req:Request)=>{','Object.assign(globalThis,{pathFor});return async (req:Request)=>{'));
 const contracts=[
  ['alert','발생일자 발생장소 사고개요','사고사례 확인'],['video','영상제목 위험요인 안전수칙 영상시간','안전영상 시청'],
  ['ppe','안내사항 검토사항','안전조치 검토하기'],['work','업무명 안내내용 요청사항 처리기한','업무 바로가기']
 ];
 let sentMessages;
 const ctx={postgres:()=>sql,crypto,TextEncoder,Response,URL,AbortSignal,Deno:{env:{get:()=> 'mock'},serve:f=>serve=f},
  fetch:async(url,o)=>{
   if(url.includes('/kakao/v2/templates/?'))return Response.json({templateList:contracts.map(([key,names,buttonName])=>({
    templateId:key,channelId:'mock',status:state,imageId:'image',content:('수신자명 '+names).split(' ').map(n=>'#{'+n+'}').join(' '),
    buttons:[{buttonType:'WL',buttonName,linkMo:'https://#{자료주소}'}]
   }))});
   if(url.includes('/kakao/v2/templates/'))return Response.json({templateId:'mock',channelId:'mock',status:state,content:'#{성명} #{사업장명} #{업무구분} #{요청사항} #{요청일자}',buttons:[{linkMo:'https://safety.enlife.co.kr/'}]});
   if(url.includes('/storage/v1/object/sign/'))return Response.json({signedURL:url.split('/storage/v1')[1]+'?temporary'});
   if(!url.endsWith('/send-many/detail'))throw Error('unexpected mock path');
   sends++;const {messages}=JSON.parse(o.body);sentMessages=messages;
   assert.ok(messages.every(m=>m.kakaoOptions.disableSms&&m.type==='ATA'));
   if(lost)throw Error('timeout');
   return Response.json({groupInfo:{groupId:'qa'},failedMessageList:messages.slice(1)});
  }};
 vm.runInNewContext(code+'\nObject.assign(globalThis,{hash})',ctx);
 const actor=(id,role,k)=>({actor:{id,role},deviceSession:k.repeat(64)});
 const a=actor('a','safety','a'),e=actor('e','executive','e'),h=actor('hq:h','worker','d'),w=actor('b','worker','b');
 for(const [x,key] of [[a,'hq:a'],[e,'hq:e'],[h,'worker:hq:h'],[w,'worker:b']])
  await sql`insert into private.enl_device_sessions(account_key,token_hash) values(${key},${await ctx.hash(x.deviceSession)})`;
 const run=async(user,action,body={})=>(await serve(new Request('https://qa.localhost/briefs',{method:'POST',body:JSON.stringify({...user,action,...body})}))).json();
 assert.equal((await serve(new Request('https://qa.localhost/notify',{method:'POST'}))).status,403);
 const demo=actor('demo','executive','c');
 assert.equal((await run(demo,'brief_count')).message,'device_session_required');
 await sql`insert into private.enl_device_sessions(account_key,token_hash) values('hq:demo',${await ctx.hash(demo.deviceSession)})`;
 for(const action of ['brief_count','brief_inbox','brief_directory','brief_send'])
  assert.equal((await run(demo,action)).message,'forbidden');
 const {rows}=await run(a,'brief_directory');assert.ok(rows&&!JSON.stringify(rows).includes('010000'));
 const people=rows.filter(p=>['worker:hq:h','worker:b'].includes(p.id));
 const id=crypto.randomUUID(),draft={id,kind:'ppe',title:'보호구 착용 안내',body:'본문 예시',media:null,confirmPaid:true,people};
 const send=(user,extra={})=>run(user,'brief_send',{...draft,...extra});
 assert.equal((await send(e)).message,'forbidden');
 assert.equal((await run(w,'brief_directory')).message,'forbidden');
 assert.equal((await send(a,{confirmPaid:false})).message,'invalid');
 assert.equal((await send(a,{people:rows.filter(p=>!p.reason)})).message,'duplicate');
 assert.equal((await send(a,{people:[{...people[0],stamp:'stale'}]})).message,'changed');
 state='PENDING';assert.equal((await send(a)).message,'template');state='APPROVED';
 assert.equal(sends,0);assert.ok((await send(a)).ok);
 assert.equal((await send(a)).message,'already');assert.equal(sends,1);
 assert.equal((await run(e,'brief_open',{id})).message,'forbidden');
 assert.equal((await run(w,'brief_count')).pending,1);
 assert.equal((await run(w,'brief_open',{id})).item.body,'본문 예시');
 assert.equal((await run(w,'brief_count')).pending,0);
 assert.equal((await run(h,'brief_inbox')).rows.length,1);
 assert.equal((await run(a,'brief_outbox')).rows[0].failed,1);
 const fileId=crypto.randomUUID(),file={id:fileId,media:'mp4',kind:'video'};
 assert.equal((await send(a,file)).message,'file');
 await sql`insert into storage.objects(bucket_id,name,metadata) values('enl-safety-briefs',${await ctx.pathFor('hq:a',fileId,'mp4')},'{"size":400,"mimetype":"video/mp4"}')`;
 lost=true;assert.ok((await send(a,file)).ok);assert.equal((await send(a,file)).message,'already');
 assert.equal((await run(a,'brief_report',{id:fileId})).rows[0].state,'unknown');
 assert.match((await run(h,'brief_open',{id:fileId})).item.url,/\.mp4\?/);
 lost=false;
 const directory=await run(a,'brief_directory',{distribution:true});
 assert.equal(Object.values(directory.templates).filter(t=>t.status==='approved').length,4);
 assert.ok(!JSON.stringify(directory).includes('010000'));
 for(const [type,keys] of contracts){
  const fields=Object.fromEntries(keys.split(' ').map(k=>[k,k+' 예시']));
  const distribution={type,fields,template:type,revision:directory.templates[type].revision},id=crypto.randomUUID();
  const entry={distribution,id,kind:type==='video'?type:type==='ppe'?type:'safety'};
  if(type==='work'){
   distribution.work='risk';
   assert.equal((await send(a,entry)).message,'invalid');continue;
  }
  if(type==='video'){
   entry.media='mp4';distribution.second='pdf';
   for(const [ext,mimetype] of [['mp4','video/mp4'],['pdf','application/pdf']]){
    assert.equal((await send(a,entry)).message,'file');
    const meta=JSON.stringify({size:400,mimetype});
    await sql`insert into storage.objects(bucket_id,name,metadata) values('enl-safety-briefs',${await ctx.pathFor('hq:a',id,ext)},${meta}::jsonb)`;
   }
  }
  state='PENDING';assert.equal((await send(a,entry)).message,'template');state='APPROVED';
  assert.equal((await send(a,{...entry,distribution:{...distribution,template:'another'}})).message,'template');
  assert.equal((await send(a,{...entry,distribution:{...distribution,revision:'stale'}})).message,'template');
  assert.ok((await send(a,entry)).ok);
  const k=sentMessages[0].kakaoOptions;
  assert.equal(k.templateId,type);
  assert.equal(k.variables['#{자료주소}'],'safety.enlife.co.kr/stable412.html?brief='+id);
  assert.ok(k.variables['#{수신자명}']);
  const opened=await run(w,'brief_open',{id});
  assert.equal(opened.item.distribution.type,type);
  if(type==='video')assert.deepEqual(opened.item.links.map(x=>x.media),['mp4','pdf']);
 }
 console.log('PASS distribution contracts, pending/changed blocks, two private files, links and worker exclusions');
 await sql`update private.enl_password_schedule set initial=true`;
 assert.equal((await run(h,'brief_count')).message,'password_change');
 console.log('PASS isolated SQL, roles, visibility, MP4, provider validation, duplicate blocking, partial failure and uncertainty');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
