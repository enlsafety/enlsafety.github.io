'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{stripTypeScriptTypes}=require('node:module'),{fixture}=require('./final-lifecycle.cjs');
const migration=fs.readFileSync('supabase/migrations/20261030065258_first_incident_view_push.sql','utf8');
async function setup(f){
 await f.db.exec(`alter table enl_hq_users add column if not exists email text,add column push_enabled boolean default true,add column email_enabled boolean default true;alter table enl_site_personnel add column if not exists email text,add column push_enabled boolean default true,add column email_enabled boolean default true;
 create table enl_push_subscriptions(id bigint generated always as identity primary key,user_id text,endpoint text unique,p256dh text,auth text,role text,preferences jsonb,updated_at timestamptz,last_seen_at timestamptz,user_name text,user_position text,site_id text,user_agent text,created_at timestamptz);
 create table enl_push_deliveries(event_id bigint,subscription_id bigint,delivered_at timestamptz,last_attempt_at timestamptz,last_status int,last_error text,primary key(event_id,subscription_id));
 create table enl_push_config(id int,vapid_public_key text,vapid_private_key text,vapid_subject text,internal_token text);insert into enl_push_config values(1,'test','test','test','test-only');
 create schema net;create schema cron;create table qa_requests(id bigint generated always as identity,url text,headers jsonb,body jsonb);create table qa_jobs(name text,schedule text,command text);
 create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns bigint language sql as 'insert into public.qa_requests(url,headers,body) values(url,headers,body) returning id';
 create function cron.schedule(name text,schedule text,command text) returns bigint language sql as 'insert into qa_jobs values(name,schedule,command);select 1::bigint';
 create table enl_final_documents(incident_id text primary key,payload jsonb,document_number text);`);
}
async function run(){const f=await fixture();let passed=0;const check=(a,b,label)=>{assert.deepEqual(a,b,label);passed++};try{
 await setup(f);
 const seed=async(id,status='reported',category='property',extra={})=>{const i={id,siteId:'qa-site',status,category,summary:'QA 가상 사고',eventType:'접촉',photos:[],reportDetails:{environmentCause:'가상 환경 원인',behaviorCause:'가상 행동 원인',causeAnalysisStatus:'analyzed'},corrective:{status:'approved'},...extra};await f.db.query('insert into enl_incident_shared(incident_id,site_id,payload) values($1,$2,$3)',[id,'qa-site',JSON.stringify(i)]);return i};
 const count=async(id)=>(await f.db.query("select count(*)::int n from enl_push_events where kind='management_view_report' and incident_id=$1",[id])).rows[0].n;
 await seed('past');await f.db.exec("insert into enl_document_views(incident_id,document_type,viewer_id) values('past','corrective_action','qa-manager')");
 await f.db.exec(migration);check(await count('past'),0,'no historical backfill');
 let handler,sends=[];const adapt=db=>{const sql=async(parts,...args)=>(await db.query(parts.reduce((s,p,i)=>s+(i?'$'+i:'')+p,''),args)).rows;sql.end=async()=>{};sql.begin=fn=>f.db.transaction(tx=>fn(adapt(tx)));return sql};const sql=adapt(f.db);
 const ctx={Deno:{env:{get:()=> 'isolated'},serve:h=>handler=h},postgres:()=>sql,webpush:{setVapidDetails(){},async sendNotification(sub,payload){if(JSON.parse(payload).data.kind==='management_view_report')sends.push({endpoint:sub.endpoint,payload:JSON.parse(payload)})}},Request,Response,TextEncoder,crypto,structuredClone,console};vm.createContext(ctx);vm.runInContext(fs.readFileSync('executive-approval-v482.js','utf8'),ctx);vm.runInContext(stripTypeScriptTypes(fs.readFileSync('edge-functions/enl-push-v418/index.ts','utf8').replace(/^import .*;\r?\n/gm,''))+';globalThis.dispatch=dispatchCore;',ctx);
 const legacy=async(who,id,type='incident_report',proof='qa-proof')=>{const r=await handler(new Request('https://qa.test',{method:'POST',headers:{'content-type':'application/json','x-enl-app':'incident-report-v2'},body:JSON.stringify({action:'management_view',actor:f.actors[who],actorPasswordHash:proof,incidentId:id,documentType:type})}));return {status:r.status,body:await r.json()}};
 const readList=async(id,who='manager',includeHqReaders=true)=>{
  const r=await handler(new Request('https://qa.test',{method:'POST',headers:{'content-type':'application/json','x-enl-app':'incident-report-v2'},
    body:JSON.stringify({action:'view_list',actor:f.actors[who],incidentId:id,includeHqReaders,actorPasswordHash:'qa-proof',actorPinHash:'qa-proof'})}));
  return {status:r.status,body:await r.json()};
 };
 await seed('read-sheet');
 await f.db.exec("insert into enl_hq_users(user_id,name,role,position,active) values('unread','다른 실무자','manager','차장',true),('retired','과거 열람자','manager','부장',false)");
 await f.db.exec("insert into enl_document_views(incident_id,document_type,viewer_id,viewer_name,viewer_role,first_viewed_at) values ('read-sheet','corrective_action','unread','다른 실무자','manager','2026-10-01'),('read-sheet','final_pdf','unread','다른 실무자','manager','2026-10-02'),('read-sheet','incident_report','retired','과거 열람자','manager','2026-09-01')");
 await f.db.exec("alter table enl_hq_users add column source text,add column created_at timestamptz default now();update enl_hq_users set created_at='2026-10-01'");
 await f.db.exec(fs.readFileSync('supabase/migrations/20261112075000_incident_report_reader_targets.sql','utf8'));
 await f.db.exec("insert into enl_hq_users(user_id,name,role,active,password_hash) values('new-staff','신규 실무자','manager',true,'qa-proof')");
 f.actors.newStaff={id:'new-staff',role:'manager'};
 check((await f.call('newStaff',{action:'pull'})).body.incidents.some(i=>i.id==='read-sheet'),true,'non-target can browse reports');
 check((await f.call('newStaff',{action:'view',incidentId:'read-sheet'})).status,200,'non-target can open the report');
 check((await f.db.query("select count(*)::int n from enl_document_views where viewer_id='new-staff' and incident_id='read-sheet'")).rows[0].n,1,'actual view remains recorded');
 const rows=async()=>(await readList('read-sheet')).body.readers;
 const beforeRead=await rows();
 check((await readList('read-sheet','manager',false)).body.views.some(v=>v.viewer_id==='new-staff'),false,'non-target omitted from confirmation list too');
 check(beforeRead.some(x=>x.id==='new-staff'),false,'actual viewing cannot add a user to the assigned readership list');
 check((await readList('read-sheet','newStaff')).status,200,'non-target can open the readership panel');
 check(beforeRead.find(x=>x.id==='unread').first_viewed_at,null,'action and PDF do not mark the initial report read');
 check(beforeRead.some(x=>x.id==='retired'&&x.first_viewed_at!=null),true,'recorded former staff preserved');
 check(beforeRead.some(x=>x.id==='qa-executive'),false,'only staff in read group');
 await f.call('manager',{action:'view',incidentId:'read-sheet'});
 const first=(await rows()).find(x=>x.id==='qa-manager').first_viewed_at;
 await f.call('manager',{action:'view',incidentId:'read-sheet'});
 check(!!first&&first===(await rows()).find(x=>x.id==='qa-manager').first_viewed_at,true,'first server timestamp survives repeat views');
 await seed('hidden-read','rejected');
 check((await readList('hidden-read')).status,403,'HQ staff cannot fetch readership for a hidden incident');
 for(const category of ['property','person'])for(const status of ['reported','supplement','supplement_submitted','approved','closed']){
  const id=category+'-'+status;await seed(id,status,category);const before=(await f.db.query('select payload from enl_incident_shared where incident_id=$1',[id])).rows[0].payload;
  for(const who of ['manager','executive']){check((await f.call(who,{action:'view',incidentId:id})).status,200,category+status+who);check((await f.call(who,{action:'view',incidentId:id})).status,200,'repeat OK');await legacy(who,id,'corrective_action');}
  check(await count(id),2,'once per viewer across API and document types');check((await f.db.query('select payload from enl_incident_shared where incident_id=$1',[id])).rows[0].payload,before,'read does not mutate incident');
 }
 await f.call('manager',{action:'view',incidentId:'past'});check(await count('past'),0,'past viewing history preserved');
 await seed('pdf-first','closed');check((await f.call('manager',{action:'final_document',incidentId:'pdf-first'})).status,200,'direct PDF endpoint');await f.call('manager',{action:'view',incidentId:'pdf-first'});check(await count('pdf-first'),1,'PDF first then detail once');
 await seed('legacy-first');check((await legacy('executive','legacy-first')).body.first,true,'old client supported');await f.call('executive',{action:'view',incidentId:'legacy-first'});check((await legacy('executive','legacy-first')).body.first,false,'retry truthful');check(await count('legacy-first'),1,'old and new APIs deduplicated');
 await seed('non-hq');for(const who of ['field','safety'])await f.call(who,{action:'view',incidentId:'non-hq'});check(await count('non-hq'),0,'no self or field view alert');
 check((await legacy('manager','non-hq','incident_report','wrong')).status,403,'bad proof rejected');check((await f.raw({action:'view',actor:{...f.actors.manager,role:'safety'},actorPasswordHash:'qa-proof',incidentId:'non-hq'})).status,403,'role spoof rejected');check((await f.call('manager',{action:'view',incidentId:'missing'})).status,404,'nonexistent blocked');
 await seed('inactive','reported','property',{bulkInvalidation:{active:true}});await f.call('manager',{action:'view',incidentId:'inactive'});check(await count('inactive'),0,'invalidated incident has no alert');
 await f.db.exec("update enl_hq_users set active=false where user_id='qa-manager'");check((await f.call('manager',{action:'view',incidentId:'non-hq'})).status,403,'inactive actor blocked');await f.db.exec("update enl_hq_users set active=true where user_id='qa-manager'");
 check((await f.db.query("select count(*)::int n from enl_push_events where kind='management_view_report' and user_id<>'qa-safety'")).rows[0].n,0,'safety only');check((await f.db.query("select count(*)::int n from enl_email_events where kind like 'management_view%'")).rows[0].n,0,'no view email');
 const r=(await f.db.query('select * from qa_requests limit 1')).rows[0];check(r.body,{action:'dispatch'},'server dispatch independent of browser');check(r.headers['x-enl-internal'],'test-only','internal authorization');check((await f.db.query('select schedule from qa_jobs')).rows[0].schedule,'* * * * *','transient retry scheduled');
 check((await f.db.query("select relrowsecurity from pg_class where relname='enl_document_views'")).rows[0].relrowsecurity,true,'RLS enabled');check((await f.db.query("select has_function_privilege('anon','enl_dispatch_pending_management_views()','execute') allowed")).rows[0].allowed,false,'no public dispatcher');
 await f.db.exec("update enl_push_events set sent_at=now();insert into enl_push_subscriptions(user_id,endpoint,p256dh,auth,role,preferences) values('qa-safety','https://qa.invalid/safety','test','test','safety','{\"management_views\":true}');");
 await seed('delivery');await f.call('manager',{action:'view',incidentId:'delivery'});await ctx.dispatch(sql,{});check(sends.length,1,'actual dispatcher delivers to safety');check(sends[0].payload.data.kind,'management_view_report','correct push kind');check(sends[0].payload.data.incidentId,'delivery','notification opens exact incident');await ctx.dispatch(sql,{});check(sends.length,1,'dispatch retry no duplicate');
 await f.db.query('update enl_push_subscriptions set preferences=$1',[JSON.stringify(JSON.stringify({management_views:false}))]);await seed('prefs-off');await f.call('manager',{action:'view',incidentId:'prefs-off'});await ctx.dispatch(sql,{});check(sends.length,1,'string-encoded subscription OFF respected');
 await f.db.exec("update enl_push_subscriptions set preferences='{}';update enl_hq_users set push_enabled=false where user_id='qa-safety'");await seed('account-off');await f.call('manager',{action:'view',incidentId:'account-off'});await ctx.dispatch(sql,{});check(sends.length,1,'account push OFF respected');
 await seed('rollback');await assert.rejects(()=>f.db.transaction(async tx=>{await tx.query("insert into enl_document_views(incident_id,document_type,viewer_id) values('rollback','incident_report','qa-manager')");throw Error('rollback test')}),/rollback test/);check(await count('rollback'),0,'rolled-back view never queues push');
 await seed('race');await Promise.all([legacy('manager','race'),legacy('manager','race','corrective_action'),legacy('manager','race')]);check(await count('race'),1,'competing document-type requests enqueue once');
 // Queueing failure must commit the view and event, so a later server retry can recover.
 await f.db.exec("create or replace function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns bigint language plpgsql as $$begin raise exception 'simulated net failure';end;$$");await seed('network-fail');check((await f.call('executive',{action:'view',incidentId:'network-fail'})).status,200,'net failure does not lose view');check(await count('network-fail'),1,'event retained for retry');
 await f.db.exec("create or replace function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns bigint language sql as 'insert into public.qa_requests(url,headers,body) values(url,headers,body) returning id';update enl_hq_users set push_enabled=true where user_id='qa-safety';select enl_dispatch_pending_management_views()");await ctx.dispatch(sql,{});check((await f.db.query("select sent_at is not null delivered,last_error from enl_push_events where kind='management_view_report' and incident_id='network-fail'")).rows[0],{delivered:true,last_error:null},'pending view delivered after server retry');
 console.log(JSON.stringify({suite:'incident-first-view-push',passed,failed:0,realNotifications:0}));
}finally{await f.db.close()}}
module.exports={setup,migration};if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
