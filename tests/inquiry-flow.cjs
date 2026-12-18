'use strict';
// Exercise the deployed device guard, workflow and browser form against a local database only.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module'),{PGlite}=require('@electric-sql/pglite');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
const {chromium}=require('playwright');
const read=p=>fs.readFileSync(p,'utf8'),token='a'.repeat(64),origin='https://safety.enlife.co.kr';
const guard=process.env.WORKFLOW_RUNTIME||'edge-functions/_shared/device-runtime.ts';
async function setup(db){
 await db.exec(`
 create schema private;
 create table private.enl_device_sessions(token_hash text, account_key text,expires_at timestamptz);
 create table enl_hq_users(user_id text,name text,active bool,role text,position text,password_hash text);
 create table enl_site_personnel(personnel_id text,site_id text,name text,active bool,access_role text,job_title text,pin_hash text);
 create table enl_safety_inquiries(
 inquiry_id uuid primary key,sender_id text,sender_name text,sender_role text,sender_position text,site_id text,category text,
 subject text,body text,status text check(status in ('new','read','answered','closed')),created_at timestamptz,updated_at timestamptz,
 safety_read_at timestamptz,safety_read_by_id text,safety_read_by_name text,answer_body text,answered_at timestamptz,
 answered_by_id text,answered_by_name text,closed_at timestamptz,deleted_at timestamptz,deleted_by_id text,deleted_by_name text);
 create table enl_push_events(event_key text unique,incident_id text,site_id text,user_id text,kind text,title text,body text,data jsonb);
 insert into enl_hq_users values('sample-safety','안전검수',true,'safety','안전관리자','hq'),('sample-manager','본사검수',true,'manager','차장','hq');
 insert into enl_site_personnel values('sample-field','s01','현장검수',true,'field','현장소장','site'),('other','s02','현장2',true,'field','서무','site');
 `);
 if(process.env.INQUIRY_PUSH_FIXTURE)await db.exec(read(process.env.INQUIRY_PUSH_FIXTURE));
 const digest=require('node:crypto').createHash('sha256').update(token).digest('hex');
 for(const key of ['site:sample-field','site:other','hq:sample-safety','hq:sample-manager'])
  await db.query("insert into private.enl_device_sessions values($1,$2,now()+interval '1 hour')",[digest,key]);
 function connection(conn){
  const sql=async(parts,...params)=>(await conn.query(parts.reduce((s,part,i)=>s+(i?'$'+i:'')+part,''),params)).rows;
  sql.begin=fn=>db.transaction(t=>fn(connection(t)));
  return sql;
 }
 let handle;
 const ctx=vm.createContext({Deno:{env:{get:()=> 'local-only'},serve:f=>{handle=f}},postgres:()=>connection(db),createClient(){throw Error('inquiry used REST')},crypto,TextEncoder,Response,Request,Headers,console});
 const code=f=>stripTypeScriptTypes(read(f).replace(/^import .*$/gm,'').replace(/^export /gm,''));
 vm.runInContext(code(guard),ctx);
 vm.runInContext('(()=>{const Deno=restricted;'+code('edge-functions/enl-workflow-v412/index.ts')+'})()',ctx);
 return async body=>{
  const r=await handle(new Request('https://offline.invalid/',{method:'POST',headers:{origin,'x-enl-app':'incident-report-v2','content-type':'application/json'},body:JSON.stringify(body)}));
  assert.equal(r.headers.get('access-control-allow-origin'),origin);
  return {status:r.status,json:await r.json()};
 };
}
async function run(){
 const db=new PGlite();let browser;
 try{
 const invoke=await setup(db);
 const field={actor:{role:'field',id:'sample-field',siteId:'s01',name:'무시'},actorPinHash:'site',deviceSession:token};
 const safety={actor:{role:'safety',id:'sample-safety'},actorPasswordHash:'hq',deviceSession:token};
 async function check(u,action,data={},expected=200){
  const r=await invoke({...u,action:'inquiry_'+action,...data});
  assert.equal(r.status,expected,JSON.stringify(r));return r.json;
 }
 const draft={subject:'모의 문의',category:'안전 관련 문의',body:"장비 '확인' <검수>"};
 await check(field,'create',{...draft,deviceSession:''},403);
 await check(field,'create',{...draft,actorPinHash:'incorrect'},403);
 await check(field,'create',{...draft,actor:{...field.actor,siteId:'s02'}},403);
 await check(field,'safety_list',{},403);await check(field,'reply',{},403);
 await check(safety,'create',draft,403);await check(field,'create',{...draft,subject:' '},400);
 await check(field,'create',{...draft,body:'가'.repeat(3001)},400);
 for(const job of ['현장소장','파트장','서무']){
  await db.query("update enl_site_personnel set job_title=$1 where personnel_id='sample-field'",[job]);
  const item=(await check(field,'create',draft)).inquiry;
  assert.equal(item.sender_name,'현장검수');assert.equal(item.sender_position,job);assert.equal(item.site_id,'s01');
  const id={inquiryId:item.inquiry_id};
  assert.equal((await check(field,'my_list',{actor:{role:'field',id:'other',siteId:'s02'}})).inquiries.length,0);
  assert.equal((await check(safety,'count')).count,1);
  assert.equal((await check(safety,'safety_list',{status:'new'})).inquiries[0].body,draft.body);
  await check(safety,'read',id);assert.equal((await check(safety,'count')).count,0);
  await check(safety,'reply',{...id,body:'검수 답변'});
  assert.equal((await check(field,'my_list')).inquiries[0].answer_body,'검수 답변');
  await check(safety,'close',id);await check(safety,'purge',id,409);
  await check(safety,'delete',id);assert.equal((await check(field,'my_list')).inquiries.length,0);
  await check(safety,'restore',id);await check(safety,'delete',id);await check(safety,'purge',id);
 }
 if(process.env.INQUIRY_PUSH_FIXTURE)assert.equal((await db.query("select * from enl_push_events where kind in ('inquiry_new','inquiry_answered')")).rows.length,6);
 console.log('PASS: roles, device guard, proof, site isolation, list, count, reply, close and recovery');
 browser=await chromium.launch(process.env.CHROME_EXE?{executablePath:process.env.CHROME_EXE,args:['--no-sandbox']}:{});
 async function open(role,width){
  const {p,c}=await tab(browser,width,role,[]);
  const alerts=[];p.on('dialog',d=>{alerts.push(d.message());d.accept()});
  await p.evaluate(()=>{session.manager.pinHash='site';session.manager.passwordHash='hq'});
  await p.route('**/enl-workflow-v412',async route=>{
   const request=route.request();if(request.method()!=='POST')return route.fallback();
   const body=request.postDataJSON();if(!body.action.startsWith('inquiry_'))return route.fallback();
   const result=await invoke(body);
   await route.fulfill(result);
  });
  const menu=p.locator('.hub-mobile-menu');if(await menu.isVisible())await menu.click();
  await p.locator('[data-wf-inquiry-sidebar]').click();await p.locator('#wf412InquiryList').waitFor();
  return {p,c,alerts};
 }
 const site=await open('field',390),p=site.p;
 await p.selectOption("#wf412InquiryCategory",{label:draft.category});
 await p.fill('#wf412InquirySubject',draft.subject);await p.fill('#wf412InquiryBody',draft.body);
 const submit=p.locator('#wf412InquiryForm button');
 await p.route('**/enl-workflow-v412',r=>r.fulfill({status:503,json:{ok:false,message:'workflow_unavailable'}}),{times:1});
 await submit.click();await p.waitForFunction(()=>!document.querySelector('#wf412InquiryForm button').disabled);
 assert.equal(await p.inputValue('#wf412InquiryBody'),draft.body);assert.ok(site.alerts.length);
 await submit.click();await p.locator('.wf412-inq').waitFor();
 await noOverflow(p);assert.ok(site.alerts.at(-1).includes('등록되었습니다'));
 const admin=await open('safety',1440);
 await admin.p.locator('[data-wf-inq-reply]').first().click();
 await admin.p.fill('.wf412-inq textarea','확인했습니다');
 await admin.p.click('.wf412-inq button[type=submit]');
 await admin.p.locator('.wf412-inq-answer').waitFor();
 await p.evaluate(()=>window.enlRenderSafetyInquiry());
 assert.match(await p.locator('.wf412-inq-answer').innerText(),/확인했습니다/);
 console.log('PASS: mobile failure recovery, submission, safety inbox and reply, field view');
 }finally{if(browser)await browser.close();await db.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
