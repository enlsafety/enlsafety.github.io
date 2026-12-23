'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
const {PGlite}=require('@electric-sql/pglite');
const read=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
async function fixture({hubNotices=false,fetchMock}={}){
 const db=new PGlite();await db.exec(`
 create role anon;create role authenticated;create role service_role;create schema private;
 create table enl_incident_backups(backup_id uuid primary key default gen_random_uuid(),snapshot jsonb not null,reason text,created_at timestamptz default now());
 create table enl_incident_shared(incident_id text primary key,site_id text,payload jsonb,created_at timestamptz,updated_at timestamptz);
 create table enl_incident_audit(audit_id uuid primary key default gen_random_uuid(),incident_id text,site_id text,action text constraint enl_incident_audit_action_check check(action is not null),editor_id text,editor_name text,editor_role text,editor_position text,changed_at timestamptz,before_payload jsonb,after_payload jsonb);
 create table enl_hq_users(user_id text primary key,name text,role text,position text,department text,active boolean,password_hash text);
 create table enl_site_personnel(personnel_id text primary key,site_id text,name text,job_title text,access_role text,active boolean,pin_hash text);
 create table enl_site_master(site_id text primary key,site_name text,site_type text,region text,address text,regular_count int,daily_count int,total_count int,manager_name text,part_name text,clerk_name text,active boolean,start_date text,contract_end_date text,contract_period text);
 create table enl_document_views(id bigint generated always as identity primary key,incident_id text,document_type text,viewer_id text,viewer_name text,viewer_role text,first_viewed_at timestamptz,unique(incident_id,document_type,viewer_id));
 create table enl_push_events(id bigint generated always as identity primary key,event_key text unique,incident_id text,site_id text,user_id text,kind text,title text,body text,data jsonb,created_at timestamptz default now(),sent_at timestamptz,last_error text);
 create table enl_email_events(id bigint generated always as identity primary key,source_push_event_id bigint unique,event_key text unique,incident_id text,site_id text,user_id text,kind text);
 insert into enl_hq_users values('qa-safety','QA 안전','safety','안전관리자','QA',true,'qa-proof'),('qa-manager','QA 본사','manager','본사','QA',true,'qa-proof'),('qa-executive','QA 경영','executive','사장','QA',true,'qa-proof');
 insert into enl_site_personnel values('qa-field','qa-site','QA 현장','현장소장','field',true,'qa-proof'),('qa-other','other-site','QA 타현장','현장소장','field',true,'qa-proof');
 insert into enl_site_master(site_id,site_name,active,start_date) values('qa-site','QA 가상 사업장',true,'2020-01-01');
 `);
 await db.exec(read('supabase/migrations/20261119015826_account_form_drafts.sql'));
 for(const name of ['enl_incident_optimistic_sync_guard','enl_email_from_push_trigger'])await db.exec(read('tests/fixtures/final-lifecycle/'+name+'.sql'));
 await db.exec(read('supabase/migrations/20261013052400_final_safety_lifecycle.sql'));
 await db.exec(read('tests/fixtures/evidence-storage-schema.sql'));
 await db.exec(read('supabase/migrations/20261103080347_incident_password_deletion_archive.sql'));
 await db.exec(read('supabase/migrations/20261104055704_safety_activity_history.sql'));
 await db.exec(`create table enl_personnel_audit(audit_id uuid primary key default gen_random_uuid(),personnel_id text,site_id text,action text,editor_id text,editor_name text,editor_role text,changed_at timestamptz,before_payload jsonb,after_payload jsonb);
 create table enl_site_audit(audit_id uuid primary key default gen_random_uuid(),site_id text,action text,editor_id text,editor_name text,editor_role text,changed_at timestamptz,before_payload jsonb,after_payload jsonb);
 alter table enl_hq_users add column updated_by_id text,add column updated_by_name text,add column updated_by_role text;`);
 await db.exec(read('supabase/migrations/20261104062357_workflow_history_search.sql'));
 await db.exec(read('supabase/migrations/20261104080927_platform_foundation.sql'));
 await db.exec(read('supabase/migrations/20261104101514_support_service_catalog.sql'));
 await db.exec(read('supabase/migrations/20261105045201_home_feature_order.sql'));
 if(hubNotices){await db.exec("alter table enl_site_personnel add column email text,add column push_enabled boolean default true,add column email_enabled boolean default true,add column updated_by_id text,add column updated_by_name text,add column updated_by_role text;alter table enl_hq_users add column email text,add column push_enabled boolean default true,add column email_enabled boolean default true");
 await db.exec(read('supabase/migrations/20261104094909_hub_notification_settings.sql'));}
 await db.exec(`create trigger trg_enl_incident_optimistic_sync_guard before insert or update on enl_incident_shared for each row execute function enl_incident_optimistic_sync_guard();create trigger trg_enl_incident_push after insert or update on enl_incident_shared for each row execute function enl_incident_push_trigger();create trigger trg_enl_push_email_bridge after insert on enl_push_events for each row execute function enl_email_from_push_trigger();`);
 await db.exec('alter table enl_hq_users add column if not exists email text; alter table enl_site_personnel add column if not exists email text;');
 await db.exec(read('supabase/migrations/20261217070324_enl_passkeys.sql'));
 let handler,tx=null;
 // Match postgres.js lazy tagged templates, including nested parameterized fragments.
 const sql=(parts,...args)=>{
  const tokens=[];
  parts.forEach((part,i)=>{if(i){const value=args[i-1];tokens.push(...(value?.sqlTokens||[{value}]));}tokens.push(part);});
  return {sqlTokens:tokens,then(resolve,reject){
   const params=[],query=tokens.map(t=>typeof t==='string'?t:'$'+params.push(t.value)).join('');
   return (tx||db).query(query,params).then(r=>r.rows).then(resolve,reject);
  }};
 };
 sql.json=JSON.stringify;sql.end=async()=>{};sql.begin=async f=>db.transaction(async t=>{tx=t;try{return await f(sql)}finally{tx=null}});
 const ctx={isAllowedOrigin:origin=>!origin||['https://enlsafety.github.io','https://safety.enlife.co.kr'].includes(origin),Deno:{env:{get:()=> 'isolated'},serve:h=>handler=h},postgres:()=>sql,Request,Response,URL,AbortSignal,TextEncoder,crypto,structuredClone,console,atob,fetch:fetchMock};vm.createContext(ctx);
 vm.runInContext(read('edge-functions/enl-incident-sync-v411/site-contract-v451.js'),ctx);
 vm.runInContext(read('executive-approval-v482.js'),ctx);
 vm.runInContext(read('safety-card-model.js'),ctx);
 vm.runInContext(read('signature-model.js'),ctx);
 vm.runInContext(read('incident-cause-model.js'),ctx);
 vm.runInContext(stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/safety-card-links.ts').replace(/^import .*;\r?\n/gm,'').replace(/export /g,'')),ctx);
 vm.runInContext(stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/safety-card.ts').replace(/^import .*;\r?\n/gm,'').replace(/export /g,'')),ctx);
 vm.runInContext(stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/lifecycle-policy.ts').replace(/export /g,'')),ctx);
 vm.runInContext(stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/document-evidence.ts').replace(/export /g,'')),ctx);
 vm.runInContext(stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/organization.ts').replace(/^export \{.*\} from .*;\r?\n/gm,'').replace(/^import .*;\r?\n/gm,'').replace(/export /g,'')),ctx);
 vm.runInContext('{'+stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/supervisor-appointments.ts').replace(/^import .*;\r?\n/gm,'').replace(/export /g,''))+'globalThis.appointmentRequest=appointmentRequest;}',ctx);
 vm.runInContext(read('supervisor-training-model.js'),ctx);
 vm.runInContext('{'+stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/supervisor-certificates.ts').replace(/^import .*;\r?\n/gm,'').replace(/export /g,''))+'globalThis.certificateRequest=certificateRequest;}',ctx);
 vm.runInContext('{'+stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/policy-management.ts').replace(/^import .*;\r?\n/gm,'').replace(/export /g,''))+'globalThis.policyRequest=policyRequest;globalThis.policyProvider=policyProvider;}',ctx);
 vm.runInContext(read('risk-flow.js'),ctx);
 ctx.riskTemplates=JSON.parse(read('edge-functions/enl-incident-sync-v411/risk-templates.json'));
 vm.runInContext(stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/risk-assessment.ts').replace(/^import .*;\r?\n/gm,'').replace(/export /g,'')),ctx);
 vm.runInContext(read('edge-functions/enl-incident-sync-v411/incident-damage.js'),ctx);
 vm.runInContext(read('edge-functions/enl-incident-sync-v411/analysis-target-policy.js'),ctx);
 vm.runInContext(stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/analysis-targets.ts').replace(/^import .*;\r?\n/gm,'').replace(/export /g,'')),ctx);
 vm.runInContext('{'+stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/storage-usage.ts').replace(/export /g,''))+'globalThis.storageUsageRequest=storageUsageRequest;}',ctx);
 vm.runInContext(stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/platform-api.ts').replace(/^import .*;\r?\n/gm,'').replace(/export /g,'')),ctx);
 vm.runInContext('{'+stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/form-drafts.ts').replace(/export /g,''))+'globalThis.formDraftRequest=formDraftRequest;globalThis.consumeFormDraft=consumeFormDraft;}',ctx);
 vm.runInContext('{'+stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/incident-talk.ts').replace(/export /g,''))+'globalThis.talkAction=talkAction;globalThis.advanceTalk=advanceTalk;}',ctx);
 vm.runInContext('{'+stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/incident-password.ts').replace(/^import .*;\r?\n/gm,'').replace(/export /g,''))+'globalThis.validInk=validInk;globalThis.passwordFlow=passwordFlow;}',ctx);
 vm.runInContext('{'+stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/approval-inbox.ts').replace(/^import .*;\r?\n/gm,'').replace(/export /g,''))+'globalThis.inboxAction=inboxAction;}',ctx);
 // Put the endpoint in an inner scope because each imported file has its own module scope.
 vm.runInContext('{'+stripTypeScriptTypes(read('edge-functions/enl-incident-sync-v411/index.ts').replace(/^import .*;\r?\n/gm,''))+'}',ctx);
 const actors={safety:{id:'qa-safety',role:'safety'},manager:{id:'qa-manager',role:'manager'},executive:{id:'qa-executive',role:'executive'},field:{id:'qa-field',role:'field',siteId:'qa-site'},other:{id:'qa-other',role:'field',siteId:'other-site'}};
 async function raw(body){const r=await handler(new Request('https://isolated.test',{method:'POST',headers:{'content-type':'application/json','x-enl-app':'incident-report-v2',origin:'https://enlsafety.github.io'},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()};}
 const call=(who,body)=>raw({actor:actors[who],actorPasswordHash:'qa-proof',actorPinHash:'qa-proof',...body});
 async function seedLegacy(record){
  // Set up an already-imported row without calling a retired creation endpoint.
  const result=await db.query('insert into enl_incident_shared(incident_id,site_id,payload,created_at,updated_at) values($1,$2,$3,now(),now()) returning payload',[record.id,record.siteId,JSON.stringify(record)]);
  return result.rows[0].payload;
 }
 vm.runInContext('{'+stripTypeScriptTypes(read('edge-functions/enl-incident-notify/index.ts').replace(/^import .*;\r?\n/gm,'').split('Deno.serve(')[0])+';globalThis.dispatchReminder=dispatchReminder;globalThis.dispatchRules=dispatchRules;globalThis.dispatch=dispatch;globalThis.template=template;}',ctx);
 return {db,call,raw,actors,seedLegacy,sql,dispatchReminder:ctx.dispatchReminder,dispatchRules:ctx.dispatchRules,dispatch:ctx.dispatch,template:ctx.template};
}
async function run(){const sent=[],reminders=[],notices=[];
 const inboxUrl='https://safety.enlife.co.kr/?sign=inbox_#{서명토큰}';
 const inbox={channelId:'isolated',templateId:'TPtest286',name:'이앤엘 통합결재 대기 안내',status:'INSPECTING',content:'#{성명} #{기준일시} #{대기건수} #{최초요청일} 결재 전자서명',buttons:[{buttonType:'WL',linkMo:inboxUrl,linkPc:inboxUrl}]};
 const f=await fixture({fetchMock:async(url,opts)=>{
   if(url.includes('templates/?'))return Response.json({templateList:[inbox]});
   if(url.endsWith('/TPtest286'))return Response.json(inbox);
   if(url==='https://api.solapi.com/kakao/v2/templates/isolated')return Response.json({templateId:'isolated',channelId:'isolated',status:'APPROVED',buttons:[{linkMo:'https://safety.enlife.co.kr/?sign=#{서명토큰}'}],content:'#{성명} #{사업장명} #{실시일} #{요청자}'});
   assert.equal(url,'https://api.solapi.com/messages/v4/send-many/detail');
   const [m]=JSON.parse(opts.body).messages;
   assert.ok(m.type==='ATA'&&m.kakaoOptions.disableSms===true);
   const link=m.kakaoOptions.variables['#{서명토큰}'];
   if(m.kakaoOptions.templateId===inbox.templateId){notices.push(m);return Response.json({groupInfo:{groupId:'TEST'},failedMessageList:[]})}
   assert.match(link,/^inc_[a-f0-9-]{36}$/);if(m.kakaoOptions.variables['#{서명대상}']?.includes('재안내')){
    assert.ok(sent.includes(link));reminders.push(link);
   }else{assert.ok(!sent.includes(link));sent.push(link)}
   return Response.json({groupInfo:{groupId:'QA'},failedMessageList:[]});
 }});
 const spec=await f.template('SIGN');assert.ok(spec.usable);
 async function deliver(n){
   const before=sent.length;
   assert.equal(await f.dispatch(f.sql,spec),n);
   assert.equal(sent.length,before+n);
   assert.equal(await f.dispatch(f.sql,spec),0);
 }
 await f.db.exec(read("supabase/migrations/20261030004902_executive_closure.sql"));
 await f.db.exec(`create table if not exists public.enl_push_config(id integer primary key,approval_email_test_copy_enabled boolean);
 insert into public.enl_push_config(id,approval_email_test_copy_enabled) values (1,true) on conflict (id) do update set approval_email_test_copy_enabled=true;`);
 await f.db.exec(read('supabase/migrations/20261218075651_incident_email_urgent_only.sql'));
 let checks=0;const check=(condition,label)=>{assert.ok(condition,label);checks++;};
 const base={id:'qa-final-normal',siteId:'qa-site',status:'reported',category:'property',summary:'가상 카트 접촉 사고',eventType:'충돌',occurredAt:'2026-10-12T01:00:00Z',reportDetails:{incidentHow:'가상 사고경위',repairCost:null},corrective:null,photos:[],_syncBaseVersion:0,_syncMutationId:'first'};
 let r=await f.call('field',{action:'push',incidents:[base]});assert.equal(r.status,200,JSON.stringify(r));let i=r.body.incidents[0];check(i._syncVersion===1,'initial report persisted');
 const push=async(who,edit)=>{const next=structuredClone(i);edit(next);next._syncBaseVersion=i._syncVersion;next._syncMutationId=crypto.randomUUID();const result=await f.call(who,{action:'push',incidents:[next]});if(result.status===200)i=result.body.incidents[0];return result;};
 const count=async q=>(await f.db.query(q)).rows[0].n;
 check(await count("select count(*)::int n from enl_push_events where kind='incident_new'")===3,'initial awareness reaches all three HQ roles');
 r=await f.call('field',{action:'push',incidents:[base]});check(r.status===200&&r.body.ignored===1,'lost response retry idempotent');
 check(await count('select count(*)::int n from enl_push_events')===3,'no duplicate initial event');
 for(const who of ['manager','executive']){r=await f.call(who,{action:'pull'});check(r.body.incidents[0].status==='reported',who+' sees unapproved report');r=await f.call(who,{action:'acknowledge',incidentId:i.id});check(r.status===410,who+' approval retired');r=await f.call(who,{action:'push',incidents:[i]});check(r.status===403,who+' cannot modify');}
 r=await f.raw({actor:f.actors.safety,action:'pull'});check(r.status===403,'read requires credential proof');
 r=await push('other',x=>x.summary='타현장 조작');check(r.status===200&&r.body.incidents.length===0||r.status===403,'cross site write rejected or ignored');
 // Restore local reference after the intentionally empty result.
 i=(await f.call('safety',{action:'pull'})).body.incidents[0];
 r=await push('safety',x=>{x.status='supplement';x.supplement={requestNote:'수리비 증빙 보완 요청',requestedFields:['repairCost']}});check(r.status===200,'supplement request');
 r=await push('field',x=>{x.status='supplement_submitted';x.reportDetails.incidentHow='보완된 사고경위'});check(r.status===200,'field resubmission');
 r=await push('safety',x=>{x.status='approved';x.reportDetails.causeAnalysisStatus='investigating';x.approvedBy='브라우저값';x.approvedAt='2000-01-01'});assert.equal(r.status,200,JSON.stringify(r));check(i.approvedBy==='QA 안전'&&i.approvedAt!=='2000-01-01','server approval identity and time');
 const approval=i.approvedAt;
 r=await push('field',x=>x.summary='승인사고 변조');check(r.status===409,'approved facts locked');
 r=await push('field',x=>x.reportDetails.repairCost=50000);assert.equal(r.status,200,JSON.stringify(r));check(i.status==='approved'&&i.approvedAt===approval&&i.officialRecord.costAdditions.length===1,'additive cost audited without invalidating approval');
 r=await push('field',x=>x.reportDetails.repairCost=60000);check(r.status===409,'existing cost locked');
 r=await push('safety',x=>x.corrective={status:'planned',planDetail:'동선 분리',ownerName:'QA 현장',dueDate:'2026-10-20'});assert.equal(r.status,200,JSON.stringify(r));check(!!i.corrective.planAt,'plan server timestamp');
 r=await push('field',x=>{x.corrective.status='submitted';x.corrective.actionDetail='완료'});check(r.status===409,'missing action date and evidence blocked');
 r=await push('field',x=>{x.corrective.status='in_progress';x.corrective.actionDetail='진행중'});check(r.status===200,'action draft');
 r=await push('field',x=>{x.corrective.status='submitted';x.corrective.actionDetail='동선 분리 완료';x.corrective.actionDate='2026-10-13';x.corrective.actionCompletedDate='2026-10-14';x.corrective.actionOwner='QA 현장';x.corrective.afterPhotos=[{name:'QA.pdf',mime:'application/pdf',path:'action/site-qa-site/QA.pdf'}]});assert.equal(r.status,200,JSON.stringify(r));check(i.corrective.submittedBy==='QA 현장','action submitted');
 r=await push('field',x=>{x.corrective.status='approved';x.status='closed'});check(r.status===403||r.status===409,'field cannot close');
 r=await push('safety',x=>{x.corrective.status='rejected';x.corrective.reviewNote='사진 보완'});check(r.status===200,'action supplement request');
 r=await push('field',x=>{x.corrective.status='submitted';x.corrective.afterPhotos.push({name:'QA사진.png',mime:'image/png',path:'action/site-qa-site/QA.png'})});check(r.status===200,'action resubmission');
 await f.db.exec(read('supabase/migrations/20261217080500_enl_sign_controls.sql'));
 await f.db.exec(read('supabase/migrations/20261217083000_enl_incident_closing.sql'));
 await f.db.exec("create table private.enl_device_sessions(token_hash text,account_key text,expires_at timestamptz)");
 await f.db.exec(read('supabase/migrations/20261217100000_enl_first_signature_consent.sql'));
 await f.db.exec(`alter table enl_site_personnel add column phone text default '01010000001';
 alter table enl_hq_users alter column email set default 'qa@example.invalid'; update enl_hq_users set email='qa@example.invalid';
 insert into enl_hq_users(user_id,name,role,position,department,active,password_hash) select 'exec'||g,'QA'||g,'executive','상무','QA',true,'qa-proof' from generate_series(1,4) g;`);
 await f.db.exec(read('supabase/migrations/20261217102300_enl_incident_talk.sql'));
 await f.db.exec(read('supabase/migrations/20261218064608_incident_approval_exclusions.sql'));
 await f.db.exec("insert into private.enl_incident_approval_exclusions(user_id,reason) values('exec4','QA exclusion')");
 await f.db.exec(read('supabase/migrations/20261218042000_incident_password_signature.sql'));
 await f.db.exec(`create schema net;create schema cron;
 create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns int language sql as 'select 1';
 create function cron.schedule(text,text,text) returns int language sql as 'select 1';`);
 await f.db.exec(read('supabase/migrations/20261217102400_enl_incident_talk_delivery.sql'));
 await f.db.exec(read('supabase/migrations/20261222074200_incident_receipts_reminders.sql'));
 await f.db.exec(`insert into private.enl_talk_contacts(user_id,person,email,phone,updated_by) select user_id,name,email,'0102010000'||row_number() over(), 'QA' from enl_hq_users where role in ('safety','executive') and user_id<>'exec3';`);
 async function start(sub){
   const b={action:'talk_preview',incidentId:i.id,expectedVersion:i._syncVersion};
   assert.equal((await f.call('manager',b)).status,403);
   if(sub){
    assert.equal((await f.call('safety',b)).status,409,'incomplete executive roster blocked');
    await f.db.exec("delete from private.enl_incident_approval_exclusions where user_id='exec4'");
   }
   let preview=await f.call('safety',b);
   if(preview.body.targets?.some(u=>!u.valid)){
    const patch={...b,action:'talk_contact',key:'hq:exec3',phone:'010-3000-0001',stamp:preview.body.stamp,confirm:true};
    assert.equal((await f.call('safety',{...b,action:'talk_start',stamp:patch.stamp,confirmApproval:true,confirmPaid:true,count:preview.body.targets.length})).status,409);
    assert.equal((await f.call('field',patch)).status,403);
    assert.equal((await f.call('safety',patch)).status,200);
    assert.equal((await f.db.query("select * from private.enl_talk_jobs")).rows.length,0);
    assert.equal((await f.call('safety',patch)).status,409);
    preview=await f.call('safety',b);
   }
   assert.equal(preview.status,200,JSON.stringify(preview.body));
   assert.equal(preview.body.targets.length,sub?7:8);
   assert.equal(preview.body.targets.filter(u=>u.stage==='executive').length,4);
   assert.ok(preview.body.targets.some(u=>u.key==='hq:exec4'));
   assert.ok(!JSON.stringify(preview.body).includes('01010000001'));
   const act={...b,action:'talk_start',stamp:preview.body.stamp,count:preview.body.targets.length,confirmApproval:true};
   assert.equal((await f.call('safety',act)).status,403);
   act.confirmPaid=true;
   const a=await f.call('safety',act);assert.equal(a.status,200,JSON.stringify(a.body));i=a.body.incident;
   assert.equal(i.officialRecord.signRequest.roster.length,5);
   assert.equal((await f.db.query("select count(*)::int n from private.enl_talk_jobs where cycle=$1 and actor_key='hq:exec4' and state='waiting' and stage='executive'",[i.officialRecord.signRequest.cycle])).rows[0].n,1);
   assert.equal(await count("select count(*)::int n from enl_hq_users where user_id='exec4' and role='executive' and active"),1);
   assert.deepEqual(i.officialRecord.signRequest.names,{author:sub?'QA 현장':'QA 서무',chief:'QA 현장',safety:'QA 안전'});
   assert.equal((await f.call('safety',act)).status,409);
   const rows=await f.db.query("select * from private.enl_talk_jobs where state='queued' and cycle=$1",[i.officialRecord.signRequest.cycle]);
   assert.equal(rows.rows.length,sub?2:3);
   const token=rows.rows.find(x=>x.stage==='safety').token;
   assert.ok((await f.db.query("select * from private.enl_talk_wake_keys")).rows.length>0);
   await deliver(sub?2:3);
   const log=await f.call('safety',{...b,action:'talk_log',expectedVersion:i._syncVersion});
   assert.equal(log.body.jobs.filter(j=>j.state==='accepted').length,sub?2:3);
   assert.equal((await f.call('safety',{action:'talk_open',token})).status,200);
   assert.equal((await f.call('field',{action:'talk_open',token})).status,403);
   return token;
 }
 const confirmFixture=async ticket=>f.db.query(`update private.enl_pk_receipts set evidence=jsonb_build_object('userVerified',true,'payload',
  jsonb_build_array('test',account_key,cred,binding,(private.enl_sign_terms()-'text')||jsonb_build_object('person','QA','affiliation','QA','accepted',true),'[[20,35,500,300,620,100]]'::jsonb)::text) where id=$1`,[ticket]);
 const pathFor=who=>f.call(who,{action:'closing_status',incidentId:i.id,expectedVersion:i._syncVersion});
 check((await pathFor('other')).status===403,'other site blocked');
 check((await pathFor('manager')).status===403,'read-only blocked');
 const oldFlow=await push('safety',x=>{x.corrective.status='approved';x.status='closed'});
 check(oldFlow.status===403,'legacy approval blocked');
 const keyFor=who=>(who==='safety'?'hq:':'site:')+f.actors[who].id;
 const sha=x=>require('crypto').createHash('sha256').update(x).digest('hex');
 async function makeSign(who,stage){
  const k=keyFor(who),deviceSession='session-'+k,passkeyTicket=crypto.randomUUID(),note=stage==='safety'?'조치 확인':'';
  const req={action:'closing_sign',incidentId:i.id,expectedVersion:i._syncVersion,deviceSession,stage,passkeyTicket,note};
  await f.db.query("insert into private.enl_passkeys(id,account_key,handle,pub,counter) values ($1,$1,$1,'qa',0) on conflict do nothing",[k]);
  await f.db.query("insert into private.enl_device_sessions values ($1,$2,now()+interval '1 hour')",[sha(deviceSession),k]);
  await f.db.query(`insert into private.enl_pk_receipts(id,account_key,cred,session_hash,binding,evidence)
    select $1,$2,$2,$3,jsonb_build_object('type','closing','id',incident_id,'path',private.enl_closing_step(payload::jsonb,$2::text),
    'version',$4::int,'note',$5::text,'digest',encode(sha256(convert_to(payload::jsonb::text,'UTF8')),'hex')),'{}'
    from public.enl_incident_active where incident_id=$6`,[passkeyTicket,k,sha(deviceSession),i._syncVersion,note,i.id]);
  await confirmFixture(passkeyTicket);return req;
 }
 async function signStep(who,stage){
  const req=await makeSign(who,stage);
  check((await f.call(who,{...req,passkeyTicket:''})).status===403,'ticket required');
  check((await f.call(who,{...req,deviceSession:'wrong'})).status===403,'same session required');
  const res=await f.call(who,req);assert.equal(res.status,200,JSON.stringify(res));i=res.body.incident;
  check([403,409].includes((await f.call(who,req)).status),'replay refused');
 }
 const myPending=async()=> (await f.call('field',{action:'closing_inbox'})).body.ids.includes(i.id);
 check(!(await myPending()),'no messages before manual approval');
 check((await f.call('safety',await makeSign('safety','safety'))).status===403,'no bypass');
 const tokenBefore=start(true);const oldLink=await tokenBefore;
 check(await myPending(),'assigned field inbox');
 check((await pathFor('field')).body.route.substitute,'chief substitutes missing clerk');

 await signStep('field','author');check(i.officialRecord.siteSigns[0].substitute,'author delegated');
 const authored=(await f.call('field',{action:'incident_ink',incidentId:i.id})).body.ink;
 assert.equal(Object.keys(authored).length,1);
 check(!i.executiveApproval&&i.corrective.status==='submitted','executives not yet assigned');
 await signStep('field','chief');check(!await myPending(),'field inbox cleared');check(i.officialRecord.siteSigns.length===2,'two independent confirmations');
 const delegated=(await f.call('field',{action:'incident_ink',incidentId:i.id})).body.ink;
 assert.equal(Object.keys(delegated).length,2);
 r=await push('safety',x=>{x.corrective.status='rejected';x.corrective.reviewNote='다시 제출'});
 assert.deepEqual((await f.call('field',{action:'incident_ink',incidentId:i.id})).body.ink,{});assert.equal(r.status,200,JSON.stringify(r));
 check(!i.officialRecord.siteSigns,'supplement invalidates old signatures');
 await f.db.exec("insert into enl_site_personnel(personnel_id,site_id,name,job_title,access_role,active,pin_hash) values('qa-clerk','qa-site','QA 서무','서무','field',true,'qa-proof')");
 f.actors.clerk={...f.actors.field,id:'qa-clerk'};
 r=await push('field',x=>{x.corrective.status='submitted';x.corrective.actionDetail='동선 분리 보완 완료'});assert.equal(r.status,200,JSON.stringify(r));
 assert.equal((await f.call('safety',{action:'talk_open',token:oldLink})).status,403);
 await f.db.exec("update enl_site_personnel set phone='01010000002' where personnel_id='qa-clerk'");
 await start(false);
 await f.db.exec(`create table private.enl_risk_folders(site_id text,deleted boolean);
 create table private.enl_risk_records(site_id text,kind text,period text,template_id text,revision int,content jsonb,saved_at timestamptz);
 create table private.enl_risk_rules(revision int,decision text,created_at timestamptz,reviewed_at timestamptz,released_at timestamptz);
 create table private.enl_rule_roster(site_id text,person_id text,recipient text,eligibility text);
 create table private.enl_risk_ack(site_id text,revision int);
 create table private.enl_policy_editions(id uuid,policy_year int,signer_id text,signer_name text,status text,requested_at timestamptz);
 create table private.enl_policy_editions_pdf(edition uuid,kind text,signed_at timestamptz);
 update private.enl_platform_catalog set modules=(select jsonb_agg(jsonb_build_object('key',m,'enabled',true,'roles',array['field','executive'],'state','live')) from unnest(array['risk','incident','policy']) m),services=
 '[{"key":"approvals","enabled":true,"roles":["field","executive"],"state":"live"}]';
 insert into private.enl_risk_folders values('qa-site',false);
 insert into private.enl_risk_records values('qa-site','regular','2026','qa',1,'{"phase":"chief"}',now());`);
 await f.db.exec(read('supabase/migrations/20261222080000_approval_inbox.sql'));
 {
  const preview={action:'inbox_preview'},list={action:'inbox_list'};
  assert.equal((await f.call('field',preview)).status,403);
  const overview={action:'inbox_overview'};
  assert.equal((await f.call('field',overview)).status,403);
  assert.equal((await f.call('manager',overview)).status,403);
  const all=await f.call('safety',overview);
  assert.equal(all.status,200);assert.ok(all.body.rows.length>=2);
  assert.ok(all.body.rows.every(x=>x.document&&x.person&&!x.phone&&!x.target));
  assert.equal((await f.call('safety',{action:'inbox_count'})).body.count,all.body.rows.length);
  assert.equal((await f.call('field',{action:'inbox_count'})).body.count,2);
  const view=await f.call('safety',preview);
  assert.equal(view.status,200,JSON.stringify(view.body).slice(0,180));
  assert.equal(view.body.spec.state,'inspecting');
  const field=view.body.people.find(p=>p.key==='site:qa-field');
  assert.equal(field.items.length,2);assert.ok(!JSON.stringify(view.body).includes('0101000'));
  assert.equal((await f.call('field',list)).body.items.length,2);
  const send={action:'inbox_send',key:field.key,name:field.name,stamp:field.stamp,documents:2,count:1,confirmPaid:true,templateId:'TPtest286'};
  assert.equal((await f.call('safety',send)).body.state,'blocked');
  inbox.status='APPROVED';inbox.buttons[0].linkMo='https://example.invalid/';
  assert.equal((await f.call('safety',send)).body.state,'blocked');inbox.buttons[0].linkMo=inboxUrl;
  assert.equal((await f.call('safety',{...send,stamp:'stale'})).status,409);
  assert.equal((await f.call('safety',{...send,confirmPaid:false})).status,403);
  assert.equal((await f.call('executive',send)).status,403);assert.equal(notices.length,0);
  assert.equal((await f.call('safety',send)).body.state,'accepted');
  assert.equal((await f.call('safety',send)).status,409);assert.equal(notices.length,1);
  const vars=notices[0].kakaoOptions.variables;
  assert.equal(vars['#{대기건수}'],'2');
  const open={...list,link:vars['#{서명토큰}']};
  assert.equal((await f.call('safety',open)).status,403);
  assert.equal((await f.call('field',open)).body.items.length,2);
  await f.db.exec(`update private.enl_risk_records set content='{"phase":"final"}'`);
  assert.equal((await f.call('field',open)).body.items.length,1);
  await f.db.exec("update private.enl_inbox_notices set requested_at=now()-interval '8 days'");
  assert.equal((await f.call('field',open)).status,403);
  console.log('PASS inbox membership, current role, template, grouped send, 24h, expiry, refresh');
 }
 if(process.argv.includes('--password')){
  await f.db.exec('create table if not exists private.enl_preapproved_transfers(incident_id text primary key)');
  const proof=sha('test-only-credential');
  await f.db.exec(`alter table enl_site_personnel add column updated_by_id text,add column updated_by_role text,add column updated_by_position text,add column updated_at timestamptz;
    alter table enl_hq_users add column updated_at timestamptz;
    create table private.enl_password_schedule(account_key text primary key,initial boolean,changed_at timestamptz);
    insert into private.enl_password_schedule values('site:qa-clerk',true,now());
    create function private.test_schedule() returns trigger language plpgsql as $$ begin update private.enl_password_schedule set initial=false,changed_at=now() where account_key='site:'||new.personnel_id;return null;end $$;
    create trigger schedule after update of pin_hash on enl_site_personnel for each row execute function private.test_schedule();`);
  await f.db.query('update enl_hq_users set password_hash=$1',[proof]);
  await f.db.query('update enl_site_personnel set pin_hash=$1',[proof]);
  await f.db.query('update private.enl_password_schedule set initial=true');
  const jobs=(await f.db.query('select * from private.enl_talk_jobs where cycle=$1',[i.officialRecord.signRequest.cycle])).rows;
  const job=s=>jobs.find(j=>j.stage===s),open=(j,p=proof)=>f.raw({action:'signature_access',token:j.token,proof:p});
  const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.body).slice(0,180));return r.body};
  const send=(u,params={})=>f.raw({action:'signature_submit',grant:u.grant,termsId:u.termsId,decision:'sign',consent:true,confirm:true,ink:[[5,5,300,100,60,90]],...params});
  const hint=token=>f.raw({action:'signature_access',token,hintOnly:true});
  assert.equal((await hint(oldLink)).status,403);
  const clerkToken=job('author').token;
  assert.equal(ok(await hint(clerkToken)).phoneInitial,false);
  await f.db.query("update enl_site_personnel set pin_hash=$1 where personnel_id='qa-clerk'",[sha('0002')]);
  const hintResult=ok(await hint(clerkToken));
  assert.equal(hintResult.phoneInitial,true);assert.deepEqual(Object.keys(hintResult).sort(),['ok','phoneInitial']);
  await f.db.query("update enl_site_personnel set pin_hash=$1 where personnel_id='qa-clerk'",[proof]);
  await f.db.exec("update private.enl_password_schedule set initial=true where account_key='site:qa-clerk'");
  assert.equal((await open({token:oldLink})).status,403);
  assert.equal((await open(job('president'))).status,403);
  for(let n=1;n<=5;n++)assert.equal((await open(job('chief'),sha('wrong'))).status,n<5?403:429);
  assert.equal((await open(job('chief'))).status,429);
  await f.db.exec("update private.enl_signature_limits set blocked_until=now()-interval '1 minute'");
  const clerk=ok(await open(job('author')));
  assert.ok(clerk.change&&!clerk.document);
  assert.equal((await send(clerk)).status,403);
  const change=nextProof=>f.raw({action:'signature_change',grant:clerk.grant,nextProof});
  assert.equal((await change(proof)).status,400);
  const author=ok(await change(sha('new-test-only')));assert.ok(author.document&&author.terms);
  assert.equal((await change(proof)).status,403);
  const chief=ok(await open(job('chief')));
  const key=sha('in-app');
  await f.db.query("insert into private.enl_device_sessions values($1,'hq:qa-safety',now()+interval '2 hours')",[sha(key)]);
  const safety=ok(await f.raw({action:'signature_access',deviceSession:key,incidentId:i.id,proof}));
  assert.equal(safety.stage,'safety');
  const access={action:'signature_access',deviceSession:key,incidentId:i.id};
  const checked=ok(await f.raw({...access,proof,verifyInbox:true}));
  assert.ok(checked.inboxCheck);
  const reuse={...access,inboxCheck:checked.inboxCheck};
  assert.ok(ok(await f.raw(reuse)).document);
  assert.equal((await f.raw({...reuse,deviceSession:sha('other')})).status,403);
  assert.equal((await f.raw({...reuse,token:job('chief').token})).status,403);
  await f.db.exec("update private.enl_inbox_verifications set expires=now()-interval '1 second'");
  assert.equal((await f.raw(reuse)).status,403);
  await f.db.exec(read('supabase/migrations/20261222050149_personal_signature_template.sql'));
  await f.db.exec('create table private.enl_joint_site_email_members(account_key text primary key,address text);create table private.enl_account_email_owners(account_key text,address text primary key)');
  await f.db.exec('create function private.enl_ink_members'+read('supabase/migrations/20261222053002_rule_drafts_and_release.sql').split('create function private.enl_ink_members')[1]);
  const sample=[[44,22,188,155,312,33]],params={op:'save',confirm:true,ink:sample,revision:null};
  const template=(u,more={})=>f.raw({action:'signature_template_grant',grant:u.grant,op:'load',...more});
  const owner={...f.actors.safety,name:'QA 안전'};
  const myInk=(more={})=>f.raw({action:'signature_template',actor:owner,deviceSession:key,op:'load',...more});
  assert.equal((await template(clerk)).status,403);
  assert.equal((await template(safety,{...params,ink:[]})).status,400);
  assert.equal((await myInk({deviceSession:sha('wrong')})).status,403);
  assert.equal((await myInk({actor:{...owner,id:'qa-manager'}})).status,403);
  const first=ok(await template(safety,params)).template;
  assert.deepEqual(first.ink,sample);
  assert.deepEqual(ok(await myInk()).template,first);
  assert.equal(ok(await template(author)).template,null);
  assert.equal((await myInk(params)).status,409);
  const next=ok(await myInk({...params,revision:first.revision,ink:[[1,1,300,210]]})).template;
  assert.notEqual(next.revision,first.revision);
  assert.equal((await template(safety,{op:'delete',revision:first.revision,confirm:true})).status,409);
  assert.deepEqual(ok(await template(safety)).template,next);
  assert.equal(ok(await template(safety,{op:'delete',revision:next.revision,confirm:true})).template,null);
  assert.equal(ok(await myInk()).template,null);
  const siteActor={...f.actors.clerk,name:'QA 서무'};
  await f.db.query("insert into private.enl_device_sessions values($1,'site:qa-clerk',now()+interval '1 hour')",[sha(sha('site'))]);
  ok(await myInk({...params,actor:siteActor,deviceSession:sha('site')}));
  assert.deepEqual(ok(await template(author)).template.ink,sample);
  await f.db.exec("insert into enl_site_personnel(personnel_id,site_id,name,job_title,access_role,active) values('qa-worker','qa-site','QA 서무','근로자','worker',true)");
  await f.db.exec(`insert into enl_site_master(site_id,site_name,active) values('twin','겸임',true);
   update enl_site_personnel set email='pair@test.invalid' where personnel_id='qa-clerk';
   insert into enl_site_personnel(personnel_id,name,site_id,active,access_role,email) values('twin','QA 서무','twin',true,'field','pair@test.invalid');
   insert into private.enl_joint_site_email_members values('site:qa-clerk','pair@test.invalid'),('site:twin','pair@test.invalid');
   insert into private.enl_account_email_owners values('joint:pair@test.invalid','pair@test.invalid')`);
  await f.db.query("insert into private.enl_device_sessions values($1,'site:twin',now()+interval '1 hour')",[sha(sha('twin'))]);
  const twin={actor:{...siteActor,id:'twin',siteId:'twin'},deviceSession:sha('twin')};
  const linked=ok(await myInk(twin)).template;
  assert.deepEqual(linked.ink,sample);
  const replaced=ok(await myInk({...twin,...params,revision:linked.revision,ink:[[21,40,213,104]]})).template;
  assert.deepEqual(ok(await template(author)).template,replaced);
  await f.db.exec("delete from private.enl_joint_site_email_members where account_key='site:qa-clerk'");
  assert.equal(ok(await template(author)).template,null);
  await f.db.exec("insert into private.enl_joint_site_email_members values('site:qa-clerk','pair@test.invalid')");
  ok(await template(author,{op:'delete',confirm:true,revision:replaced.revision}));
  assert.equal(ok(await myInk(twin)).template,null);
  console.log('PASS joint-site shared handwriting, two-way replace, unlink, delete');
  const worker={actor:{...siteActor,id:'qa-worker',role:'worker'},deviceSession:sha('worker')};
  await f.db.query("insert into private.enl_device_sessions values($1,'worker:qa-worker',now()+interval '1 hour')",[sha(worker.deviceSession)]);
  assert.equal(ok(await myInk(worker)).template,null);
  ok(await myInk({...worker,...params}));
  assert.deepEqual(ok(await myInk(worker)).template.ink,sample);
  await f.db.exec("update enl_site_personnel set active=false where personnel_id='qa-worker'");
  assert.equal((await myInk(worker)).status,403);
  console.log('PASS personal ink: account, role, grant and session isolation, save, load, replace, conflict, delete');
  assert.equal((await send(chief,{consent:false})).status,400);
  assert.equal((await send(chief,{ink:[]})).status,400);
  assert.equal((await send(chief,{decision:'approve'})).status,400);
  require('../signature-model.js');
  assert.equal((await send(author,{signatureStyle:1,ink:ENLSignature.generate('다른 사람',1)})).status,400);
  ok(await send(author,{signatureStyle:2,ink:ENLSignature.generate(author.person,2)}));assert.equal((await send(author)).status,403);
  assert.equal((await open(job('author'),sha('new-test-only'))).status,403);
  ok(await send(chief));ok(await send(safety,{note:'QA'}));await deliver(4);
  const list=[];
  for(const j of jobs.filter(j=>j.stage==='executive'))list.push(ok(await open(j)));
  for(const a of list)ok(await send(a,{decision:'approve'}));
  await deliver(1);
  const president=ok(await open(job('president')));
  assert.equal((await send(president,{decision:'reject'})).status,400);
  assert.equal(ok(await send(president,{decision:'approve'})).closed,true);
  const rec=await f.db.query('select * from private.enl_password_receipts');
  assert.equal(rec.rows.length,8);
  for(const row of rec.rows){assert.equal(sha(row.signed_source),row.binding.digest);assert.equal(sha(row.evidence.payload),row.ink_ref);assert.ok(!JSON.stringify(row).includes(proof))}
  const pdf=ok(await f.call('safety',{action:'final_document',incidentId:i.id,actorPasswordHash:proof}));
  assert.equal(Object.keys(pdf.ink).length,8);
  console.log('PASS limited access / stale links / initial change / lockout / parallel signing / all 8 signatures / PDF');
  await f.db.close();return;
 }

 check((await pathFor('field')).body.route.stage==='chief','chief signs in parallel');
 check((await f.call('field',await makeSign('field','author'))).status===403,'clerk protected');
 const reqChief=await makeSign('field','chief'),reqClerk=await makeSign('clerk','author');
 await signStep('safety','safety');
 const c1=await f.call('field',reqChief);assert.equal(c1.status,200,JSON.stringify(c1.body));i=c1.body.incident;
 check(!i.executiveApproval,'two of three cannot advance');
 check(await count("select count(*)::int n from private.enl_talk_jobs where state='queued'")===0,'not queued');
 const c2=await f.call('clerk',reqClerk);assert.equal(c2.status,200,JSON.stringify(c2.body));i=c2.body.incident;
 assert.deepEqual(i.officialRecord.siteSigns.map(s=>s.stage),['safety','chief','author']);
 check(i.status==='approved'&&i.corrective.reviewedBy==='QA 안전','preserve safety review when clerk signs last');
 check(await count("select count(*)::int n from private.enl_talk_jobs where state='queued' and stage='executive'")===4,'four executive notices');
 check(await count("select count(*)::int n from private.enl_talk_jobs where state='queued' and stage='president'")===0,'president must wait');await deliver(4);
 {
  const req={action:'talk_log',incidentId:i.id,expectedVersion:i._syncVersion};
  const before=await f.call('safety',req);assert.equal(before.status,200);
  assert.equal(before.body.jobs.some(j=>j.canRemind),false);
  await f.db.query("update private.enl_talk_jobs set receipt_code='4000' where cycle=$1 and state='accepted'",[i.officialRecord.signRequest.cycle]);
  const rows=(await f.call('safety',req)).body.jobs;
  const target=rows.find(j=>j.recipient==='QA1');
  assert.ok(target.canRemind);assert.ok(rows.filter(j=>j.stage!=='executive').every(j=>!j.canRemind));
  const send={...req,action:'talk_remind',job:target.id,recipient:target.recipient,count:1,confirmPaid:true};
  for(const role of ['field','manager','executive'])assert.equal((await f.call(role,send)).status,403);
  assert.equal((await f.call('safety',{...send,confirmPaid:false})).status,403);
  assert.equal((await f.call('safety',{...send,recipient:'QA2'})).status,409);
  const first=await f.call('safety',send);assert.equal(first.status,200,JSON.stringify(first.body));
  assert.equal((await f.call('safety',send)).status,409);
  const notice=(await f.db.query("select id from private.enl_talk_reminders")).rows[0];
  assert.equal((await f.dispatchReminder(f.sql,notice.id,{...spec,variables:[...spec.variables,'서명대상']})).state,'accepted');
  assert.equal(reminders.length,1);assert.equal((await f.call('safety',send)).status,409);
 }
 { const version=i._syncVersion;
 for(let g=1;g<=4;g++){
  const id='exec'+g,k='hq:'+id;
  f.actors[id]={id,role:'executive'};
  await f.db.query("insert into private.enl_passkeys(id,account_key,handle,pub,counter) values ($1,$1,$1,'qa',0)",[k]);
  await f.db.query("insert into private.enl_device_sessions values ($1,$2,now()+interval '1 hour')",[sha(id),k]);
  await f.db.query(`insert into private.enl_pk_receipts(id,account_key,cred,session_hash,binding,evidence)
    select $1,$2,$2,$3,jsonb_build_object('type','executive','id',incident_id,'round',$4::int,'version',$5::int,
    'decision','approve','note','','digest',encode(sha256(convert_to(private.enl_talk_document(payload,$5::int::text)::text,'UTF8')),'hex')),'{}'
    from public.enl_incident_active where incident_id=$6`,[id,k,sha(id),i.executiveApproval.round,version,i.id]);
  await confirmFixture(id);
  const res=await f.call(id,{action:'executive_decide',incidentId:i.id,decision:'approve',expectedVersion:version,approvalRound:i.executiveApproval.round,deviceSession:id,passkeyTicket:id});
  assert.equal(res.status,200,JSON.stringify(res.body));i=res.body.incident;
  const afterLog=await f.call('safety',{action:'talk_log',incidentId:i.id,expectedVersion:i._syncVersion});
  assert.equal(afterLog.body.jobs.find(j=>j.recipient==='QA'+g).canRemind,false);
  check(await count("select count(*)::int n from private.enl_talk_jobs where state='queued' and stage='president'")===(g===4?1:0),'president exactly once after 4');if(g===4)await deliver(1);
 }
 }
 const decision={action:'executive_decide',incidentId:i.id,decision:'approve',expectedVersion:i._syncVersion};
 {

  check((await f.call('executive',decision)).status===403,'unregistered executive cannot sign');
  const token='test-exec-session',digest=require('node:crypto').createHash('sha256').update(token).digest('hex');
  await f.db.exec(`
   insert into private.enl_passkeys(id,account_key,handle,pub,counter) values ('test-id','hq:qa-executive','test','test',0)`);
  await f.db.query("insert into private.enl_device_sessions values($1,'hq:qa-executive',now()+interval '1 hour')",[digest]);
  decision.deviceSession=token;
  check((await f.call('executive',decision)).status===403,'registered executive must authenticate');
  await f.db.query(`insert into private.enl_pk_receipts(id,account_key,cred,session_hash,binding,evidence)
    select 'verified','hq:qa-executive','test-id',$1,jsonb_build_object('type','executive','id',incident_id,'round',$2::int,
    'version',$3::int,'decision','approve','note','','digest',encode(sha256(convert_to(payload::jsonb::text,'UTF8')),'hex')),'{}'
    from public.enl_incident_active where incident_id=$4`,[digest,i.executiveApproval.round,i._syncVersion,i.id]);
  await confirmFixture('verified');decision.passkeyTicket='verified';
  check((await f.call('executive',{...decision,decision:'reject',note:'test'})).status===403,'receipt must match decision');
  check((await f.call('executive',{...decision,deviceSession:'different'})).status===403,'receipt must match session');
 }
 r=await f.call('executive',decision);assert.equal(r.status,200,JSON.stringify(r));i=(await f.call('safety',{action:'pull'})).body.incidents[0];check(i.status==='closed','executive closes');
 const closed=structuredClone(i);
 const inkRequest={action:'incident_ink',incidentId:i.id};
 assert.equal((await f.call('other',inkRequest)).status,403);
 const visible=(await f.call('field',inkRequest)).body.ink;
 assert.equal(Object.keys(visible).length,8);
 for(const mark of [...i.officialRecord.siteSigns,...i.executiveApproval.signatures]){
  assert.deepEqual(visible[mark.inkRef],[[20,35,500,300,620,100]]);
 }
 assert.ok(!JSON.stringify(i).includes('20,35,500,300'));
 assert.equal((await f.call('other',{...inkRequest,action:'final_document'})).status,403);
 console.log('PASS eight current signatures only, private strokes, scope and final PDF');

 check(await count("select count(*)::int n from enl_push_events where kind in ('action_approved','incident_closed') and user_id in ('qa-manager','qa-executive','qa-safety')")===1,'staff receives closure push');
 check(await count("select count(*)::int n from enl_email_events where kind<>'urgent_incident'")===0,'ordinary reporting, signing and closure do not queue mail');
 check(await count("select count(*)::int n from enl_push_config where approval_email_test_copy_enabled")===0,'approval test copy disabled');
 r=await push('safety',x=>{x.status='approved';x.corrective=null});check(r.status===409,'destructive reopen blocked');
 const op=async(action,extra={},who='safety')=>f.call(who,{action,incidentId:i.id,expectedVersion:i._syncVersion,mutationId:crypto.randomUUID(),...extra});
 r=await op('erp_record',{record:{submitted:true,documentNumber:'QA-ERP-1',draftedAt:'2026-10-13'},reason:'가상 수동기안 기록'});assert.equal(r.status,200,JSON.stringify(r));i=r.body.incident;check(i.status==='closed','ERP independent of closure');
 r=await op('correct_closed',{changes:{summary:'정정된 가상 사고'},reason:''});check(r.status===400,'correction reason mandatory');
 r=await op('correct_closed',{changes:{summary:'정정된 가상 사고'},reason:'검증'},'manager');check(r.status===403,'reader cannot correct');
 const mutationId=crypto.randomUUID(),version=i._syncVersion;
 r=await op('correct_closed',{changes:{summary:'정정된 가상 사고'},reason:'가상 사실관계 정정',mutationId});assert.equal(r.status,200,JSON.stringify(r));i=r.body.incident;
 check(i.officialRecord.revisionNumber===1&&i.approvedAt===closed.approvedAt&&i.closedAt===closed.closedAt&&i.status==='closed','revision preserves approvals and closure');
 check(i.officialRecord.erpCorrectionRequired&&i.officialRecord.actionRecheckRequired,'ERP and action review flags');
 r=await op('correct_closed',{changes:{summary:'정정된 가상 사고'},reason:'가상 사실관계 정정',mutationId,expectedVersion:version});check(r.status===200&&r.body.duplicate,'correction retry idempotent');
 r=await op('correct_closed',{changes:{summary:'충돌'},reason:'가상',expectedVersion:version});check(r.status===409,'stale correction conflict');
 r=await op('export_snapshot');check(r.status===200&&r.body.incident.summary==='정정된 가상 사고'&&!!r.body.snapshotHash,'export uses server revision snapshot');
 r=await op('revision_list',{},'executive');check(r.status===200&&r.body.revisions[0].changes[0].before===closed.summary,'readers see correction audit');
 await f.call('manager',{action:'view',incidentId:i.id});await f.call('manager',{action:'view',incidentId:i.id});check(await count('select count(*)::int n from enl_document_views')===1,'first view recorded once separate from approval');
 assert.deepEqual((await f.call('safety',{...inkRequest,action:'final_document'})).body.ink,visible);
 await assert.rejects(()=>f.db.exec('delete from enl_incident_revisions'),/evidence_is_append_only/);checks++;
 await assert.rejects(()=>f.db.exec('delete from enl_incident_shared'),/incident_deletion_disabled/);checks++;
 const manual={...base,id:'qa-manual',_syncMutationId:'manual',recordMode:'historical_manual',status:'approved',approvedBy:'QA 안전',approvedAt:new Date().toISOString(),historicalImport:{enabled:true,erpApproved:false,workflowExempt:false,transferState:'approved'},historicalTransfer:{mode:'historical_manual',erpApproved:false}};
 r=await f.call('safety',{action:'push',incidents:[manual]});check(r.status===410,'retired transfer cannot create an approved report');
 check(await count("select count(*)::int n from enl_push_events where kind in ('incident_new','urgent_incident')")===3,'supplement and corrections never repeat first awareness');
 await f.db.exec("insert into enl_push_events(event_key,incident_id,site_id,user_id,kind) values ('qa-urgent','qa-emergency','qa-site','qa-safety','urgent_incident')");
 check(await count("select count(*)::int n from enl_email_events where incident_id='qa-emergency' and kind='urgent_incident'")===1,'emergency email still queued');
 console.log(JSON.stringify({passed:checks,failed:0,environment:'local isolated PostgreSQL and actual Edge handler'}));await f.db.close();
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});module.exports={fixture};
