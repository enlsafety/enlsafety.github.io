'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
(async()=>{const {db,call:login,mailbox}=await require('./login-proof-edge.cjs').fixture(true);
 await db.exec(fs.readFileSync('supabase/migrations/20261217043243_shared_roster_queue.sql','utf8'));
 let handler,passed=0;
 for(const migration of ['20261110024000_redact_personnel_audit_credentials','20261120004518_personnel_audit_null_safe_redaction','20261217022610_site_personnel_employment_type'])await db.exec(fs.readFileSync('supabase/migrations/'+migration+'.sql','utf8'));
 const tag=require('./fixtures/personnel-json-sql.cjs').tag;const sql=tag(db);sql.begin=fn=>db.transaction(t=>fn(Object.assign(tag(t),{json:value=>({__jsonParameter:true,value})})));sql.json=value=>({__jsonParameter:true,value});sql.end=async()=>{};
 const ctx={isAllowedOrigin:v=>!v||['https://safety.enlife.co.kr','https://enlsafety.github.io'].includes(v),Deno:{env:{get:()=> 'isolated'},serve:h=>handler=h},postgres:()=>sql,Request,Response,TextEncoder,crypto};vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes(fs.readFileSync('edge-functions/enl-personnel-v434/index.ts','utf8').replace(/^import .*;\r?\n/gm,'')),ctx);
 const call=async b=>{const r=await handler(new Request('https://isolated.test',{method:'POST',headers:{'content-type':'application/json','x-enl-app':'incident-report-v2',origin:'https://enlsafety.github.io'},body:JSON.stringify(b)}));return {status:r.status,body:await r.json()};};
 const check=(v,label)=>{assert.ok(v,label);passed++},safety={id:'qa-auth-safety-472',role:'safety'},field={id:'qa-auth-field-472',role:'field',siteId:'qa-auth-site-472'};
 const dutyEdit=await call({action:'personnel_upsert',actor:field,actorPinHash:'qa-auth-field-proof-472',person:{personnelId:'qa-auth-worker-472',siteId:field.siteId,name:'QA 근로자',duties:['safety']}});
 assert.equal(dutyEdit.status,403,'field cannot assign legal duties');
 const worker={personnelId:'qa-auth-worker-472',siteId:field.siteId,name:'QA 근로자',jobTitle:'일반근로자',accessRole:'worker'};
 try{
 for(const actor of [safety,field])for(const b of [{action:'personnel_pull',siteId:field.siteId},{action:'personnel_upsert',person:worker},{action:'personnel_delete',personnelId:worker.personnelId}]){
  check((await call({...b,actor})).status===403,'ID-only action denied');check((await call({...b,actor,actorPasswordHash:'wrong',actorPinHash:'wrong'})).status===403,'wrong proof denied');
 }
 check((await db.query('select count(*) n from public.enl_site_personnel')).rows[0].n===2,'denied mutations preserve people');
 check((await db.query('select count(*) n from public.enl_personnel_audit')).rows[0].n===0,'denied mutations produce no audit');
 for(const actor of [safety,field])check((await call({action:'personnel_pull',siteId:field.siteId,actor,actorPasswordHash:'qa-auth-safety-proof-472',actorPinHash:'qa-auth-field-proof-472'})).status===200,'valid role can read own scope');
 check((await call({action:'personnel_pull',siteId:'other-site',actor:field,actorPinHash:'qa-auth-field-proof-472'})).status===403,'cross-site denied');
 check((await call({action:'personnel_pull',siteId:field.siteId,actor:{...field,siteId:'other-site'},actorPinHash:'qa-auth-field-proof-472'})).status===403,'claimed site mismatch denied');
 check((await call({action:'personnel_pull',siteId:field.siteId,actor:{id:'qa-auth-manager-472',role:'safety'},actorPasswordHash:'qa-auth-manager-proof-472'})).status===403,'stored role blocks impersonation');
 for(const active of [false,null]){await db.query('update public.enl_hq_users set active=$1 where user_id=$2',[active,safety.id]);check((await call({action:'personnel_pull',siteId:field.siteId,actor:safety,actorPasswordHash:'qa-auth-safety-proof-472'})).status===403,'inactive/null safety denied');}
 await db.query('update public.enl_hq_users set active=true where user_id=$1',[safety.id]);
 check((await call({action:'personnel_upsert',person:{...worker,accessRole:'field',jobTitle:'파트장'},actor:field,actorPinHash:'qa-auth-field-proof-472'})).status===403,'field cannot grant field role');
 const edited=await call({action:'personnel_upsert',person:worker,actor:field,actorPinHash:'qa-auth-field-proof-472'});check(edited.status===200,'valid field edits worker');check(!('pin_hash' in edited.body.person),'response omits credential');
 check((await db.query('select editor_id from public.enl_personnel_audit')).rows[0].editor_id===field.id,'audit uses verified identity');
 const fieldCall=b=>call({...b,actor:field,actorPinHash:'qa-auth-field-proof-472'});
 const saveWorker=person=>fieldCall({action:'personnel_upsert',person});
 const roster=async()=> (await fieldCall({action:'personnel_pull',siteId:field.siteId})).body.personnel;
 const me=(await roster()).find(p=>p.personnel_id===field.id);
 const self={selfEdit:true,siteId:field.siteId,personnelId:field.id,name:'본인 검수',phone:'010-0000-7777',employmentType:'상용직',expectedUpdatedAt:me.updated_at};
 const selfSave=extra=>saveWorker({...self,...extra});
 for(const extra of [{active:false},{accessRole:'worker'},{jobTitle:'서무'},{passwordHash:'changed'},{email:'qa@example.invalid'},{duties:[]},{siteId:'other'},{personnelId:worker.personnelId},{selfEdit:false}]){
  check((await selfSave(extra)).status===403,'protected self edit: '+Object.keys(extra)[0]);
 }
 check((await fieldCall({action:'personnel_delete',personnelId:field.id})).status===403,'cannot delete own account');
 check((await selfSave({expectedUpdatedAt:undefined})).status===409,'self edit needs version');
 check((await selfSave({name:worker.name})).status===409,'no duplicate names');
 const updatedSelf=await selfSave({});
 check(updatedSelf.status===200&&!('pin_hash' in updatedSelf.body.person),'self edit returns no credential');
 const after=(await roster()).find(p=>p.personnel_id===field.id);
 check(after.active&&after.job_title===me.job_title&&after.access_role==='field'&&after.name===self.name&&after.phone===self.phone&&after.employment_type===self.employmentType,'own role and login preserved after editing');
 check((await selfSave({})).status===409,'stale self edit rejected');
 const master=async()=> (await db.query('select manager_name,manager_phone from public.enl_site_master where site_id=$1',[field.siteId])).rows[0];
 check((await master()).manager_phone===self.phone&&(await master()).manager_name===self.name,'primary contact kept in sync');
 await db.query("update public.enl_site_master set manager_name='대표 소장' where site_id=$1",[field.siteId]);
 check((await selfSave({phone:'010-0000-1111',expectedUpdatedAt:after.updated_at})).status===200&&(await master()).manager_name==='대표 소장','different primary contact protected');
 const ownAudit=(await db.query('select editor_id,after_payload from public.enl_personnel_audit where personnel_id=$1 order by id',[field.id])).rows;
 check(ownAudit.length===2&&ownAudit[0].editor_id===field.id&&ownAudit[0].after_payload.name===self.name,'self edits audited');
 const lookup=async()=> (await roster()).find(p=>p.personnel_id===worker.personnelId);
 check((await lookup()).employment_type===null,'old personnel remain unclassified');
 check((await saveWorker({...worker,employmentType:'wrong'})).status===400,'validate employment type');
 const daily=await saveWorker({...worker,employmentType:'일용직',phone:'010-0000-1234'});
 check(daily.body.person.employment_type==='일용직','field edit saves type');
 check((await saveWorker({...worker,phone:'010-0000-1234'})).body.person.employment_type==='일용직','legacy edit preserves type');
 const prior=await lookup();
 const quit={action:'personnel_retire',siteId:field.siteId,personnelId:worker.personnelId,expectedUpdatedAt:prior.updated_at};
 check((await fieldCall({...quit,siteId:'unauthorized-site'})).status===403,'other site rejected');
 check((await fieldCall({...quit,personnelId:field.id})).status===403,'manager protected');
 check((await fieldCall({...quit,expectedUpdatedAt:'2020-01-01'})).status===409,'stale retirement blocked');
 check((await fieldCall(quit)).status===200,'authorized retirement');
 const former=await lookup();
 check(former.active===false&&former.phone===prior.phone&&former.employment_type==='일용직','preserve retired details');
 check((await fieldCall(quit)).status===409,'duplicate retirement blocked');
 check((await saveWorker({...worker,active:true,employmentType:'상용직'})).body.person.employment_type==='상용직','reactivate and update type');
 check((await call({action:'personnel_delete',personnelId:worker.personnelId,actor:field,actorPinHash:'qa-auth-field-proof-472'})).status===200,'verified field deletes synthetic own-site worker');
 check((await db.query('select count(*) n from public.enl_site_personnel')).rows[0].n===1,'only target worker removed');
 const managerCall=person=>call({action:'personnel_upsert',actor:safety,actorPasswordHash:'qa-auth-safety-proof-472',person});
 const person={siteId:field.siteId,employmentType:'상용직',name:'신규 소장',jobTitle:'현장소장',accessRole:'field',passwordHash:'test-only',duties:['supervisor','health'],expectedHolder:''};
 check((await managerCall(person)).status===409,'changed holder prevents inadvertent replacement');
 person.expectedHolder=field.id;
 const saved=await managerCall(person);check(saved.status===200,'safety can register a manager directly');
 check(saved.body.person.employment_type==='상용직','new manager type saved');
 const people=await call({action:'personnel_pull',siteId:field.siteId,actor:safety,actorPasswordHash:'qa-auth-safety-proof-472'});
 check(people.body.personnel.find(x=>x.name===person.name).duties.join(',')==='health,supervisor','roster returns all active legal duties');
 check(people.body.personnel.find(x=>x.personnel_id===field.id).access_role==='worker','existing holder is reassigned after explicit replacement');
 check((await managerCall({...person,name:'실패 검수',expectedHolder:saved.body.person.personnel_id,duties:['bad']})).status===400,'invalid duties rejected');
 const clerk={siteId:field.siteId,name:'QA 신규 서무',jobTitle:'서무',accessRole:'field',passwordHash:'synthetic-clerk-proof',phone:'010-0000-0000',email:'clerk@example.invalid',expectedHolder:''};
 const registered=await managerCall(clerk);check(registered.status===200,'safety registers a new clerk with audit trigger enabled');
 check((await db.query('select clerk_name from public.enl_site_master where site_id=$1',[field.siteId])).rows[0].clerk_name===clerk.name,'new clerk is reflected in site master');
 const clerkId=registered.body.person.personnel_id;
 const otherEdit=await call({action:'personnel_upsert',actor:{...field,id:clerkId},actorPinHash:clerk.passwordHash,person:{...self,personnelId:saved.body.person.personnel_id,expectedUpdatedAt:saved.body.person.updated_at}});
 check(otherEdit.status===403,'clerk cannot modify another manager');
 const updated=await managerCall({...clerk,personnelId:clerkId,name:'QA 수정 서무'});check(updated.status===200,'safety updates clerk with audit trigger enabled');
 const audits=(await db.query('select before_payload,after_payload from public.enl_personnel_audit where personnel_id=$1 order by id',[clerkId])).rows;
 check(audits.length===2&&audits[0].before_payload===null&&audits[1].before_payload.name===clerk.name,'create and update snapshots remain intact');
 check(audits.every(a=>[a.before_payload,a.after_payload].every(p=>p===null||(!('pin_hash' in p)&&!('password_hash' in p)))),'audit snapshots never retain credentials');
 check((await call({action:'personnel_delete',personnelId:clerkId,actor:safety,actorPasswordHash:'qa-auth-safety-proof-472'})).status===200,'safety deletes synthetic clerk with audit trigger enabled');
 const deletedAudit=(await db.query('select after_payload from public.enl_personnel_audit where personnel_id=$1 and action=$2',[clerkId,'delete'])).rows;
 check(deletedAudit.length===1&&deletedAudit[0].after_payload===null,'delete audit permits missing after snapshot');
 const hash=pin=>require('node:crypto').createHash('sha256').update(pin).digest('hex');
 const getWorker=async name=>(await db.query('select * from enl_site_personnel where name=$1',[name])).rows[0];
 for(const [n,phone,proof] of [['현장 입력','010-1234-0012',hash('0012')],['번호 미입력','',null],['일반전화','02-333-4444',null],['오입력','0101234567',null]]){
   const r=await call({action:'personnel_upsert',actor:{...field,id:saved.body.person.personnel_id},actorPinHash:person.passwordHash,person:{siteId:field.siteId,name:n,phone}});
   check(r.status===200&&(await getWorker(n)).pin_hash===proof&&!('pin_hash' in r.body.person),'worker initial PIN '+n);
 }
 const bySafety=await managerCall({siteId:field.siteId,name:'안전 등록',phone:'01012340008'});
 check(bySafety.status===200&&(await getWorker('안전 등록')).pin_hash===hash('0008'),'safety creates worker');
 await managerCall({siteId:field.siteId,name:'안전 등록',personnelId:bySafety.body.person.personnel_id,phone:'01012345555'});
 check((await getWorker('안전 등록')).pin_hash===hash('0008'),'phone edit never resets password');
 await db.exec("update enl_site_master set site_name='검수GC';insert into enl_site_master(site_id,site_name,active) values ('s24','용평',true),('s25','버치힐',true),('s15','알펜시아 회원제',true),('s16','알펜시아700',true),('s80','기타',true)");
 const entry={row:6,name:'명부 검수',company:'01_이앤엘',department:'B01_검수',title:'매니저(계)',phone:'01033330007',email:'qa1@enlife.co.kr'};
 const upload=(rows,token)=>call({action:'personnel_import',mode:token?'apply':'preview',token,rows,actor:safety,actorPasswordHash:'qa-auth-safety-proof-472'});
 const batch=[entry,{...entry,row:7,name:'배정 검수',department:'B22_용평,버치힐',email:'qa2@enlife.co.kr',phone:'01099991111'}];
 check((await call({action:'personnel_import',mode:'preview',rows:batch,actor:{...field,id:saved.body.person.personnel_id},actorPinHash:person.passwordHash})).status===403,'field cannot upload');
 const plan=await upload(batch);
 check(plan.body.result[0].state==='create'&&plan.body.result[1].site==='shared'&&!(await getWorker(entry.name)),'dry run, group unresolved');
 batch[1].phone='01099981111';
 check((await upload(batch,plan.body.token)).status===409,'changed plan rejected');
 const preview=await upload(batch);
 const apply=await upload(batch,preview.body.token);
 check(apply.body.created===2&&(await getWorker(entry.name)).pin_hash===hash('0007'),'import assigns PIN');
 check((await upload(batch,preview.body.token)).status===409,'no replay');
 check(!(await getWorker(batch[1].name))&&apply.body.shared===1,'pending workers get no access to either site yet');
 const fieldAt=(siteId,body)=>call({siteId,...body,actor:{id:'manager-'+siteId,role:'field',siteId},actorPinHash:'proof-'+siteId});
 for(const site of ['s24','s25','s15','s16','s80']){
   await db.query("insert into enl_site_personnel(personnel_id,site_id,name,job_title,access_role,active,pin_hash) values($1,$2,$3,'서무','field',true,$4)",['manager-'+site,site,'서무'+site,'proof-'+site]);
 }
 const viewAt=async site=>(await fieldAt(site,{action:'personnel_pull',roster:true})).body.personnel;
 const waiting=(await viewAt('s24')).find(x=>x.pending);
 check(waiting&&(await viewAt('s25')).some(x=>x.personnel_id===waiting.personnel_id)&&!(await viewAt('s80')).some(x=>x.pending),'shared rows limited to the pair');
 check((await upload(batch)).body.result.every(x=>x.state==='same'),'shared import idempotent');
 const assign=(source,dest)=>fieldAt(source,{action:'personnel_upsert',person:{pendingId:waiting.personnel_id,siteId:source,destination:dest,expectedUpdatedAt:waiting.updated_at,accessRole:'worker',jobTitle:'일반근로자',name:waiting.name,phone:waiting.phone,employmentType:'일용직'}});
 check((await assign('s80','s24')).status===400&&(await assign('s24','s80')).status===400,'out-of-scope assignments rejected');
 check((await assign('s24','s25')).status===200&&(await assign('s25','s24')).status===409,'one clerk assigns only once');
 const assigned=await getWorker(waiting.name);
 check(assigned.site_id==='s25'&&assigned.employment_type==='일용직'&&assigned.pin_hash===hash('1111')&&!(await viewAt('s24')).some(x=>x.name===assigned.name),'assigned worker shown only at destination with initial password');
 const alpine={...entry,name:'통합 검수',department:'B15_알펜시아',row:18,phone:'01044445556',email:'winter@enlife.co.kr'};
 const alpinePlan=await upload([alpine]);
 check((await upload([alpine],alpinePlan.body.token)).body.created===1,'single alpine registration');
 for(const site of ['s15','s16']){
   const list=await viewAt(site);
   check(list.filter(x=>x.name===alpine.name).length===1&&list.every(x=>x.access_role==='worker'||x.site_id===site),'common worker roster keeps managers separate');
 }
 const winter=await getWorker(alpine.name);
 check((await fieldAt('s16',{action:'personnel_upsert',person:{personnelId:winter.personnel_id,name:winter.name,phone:winter.phone,siteId:'s15',employmentType:'상용직'}})).status===200,'second site can edit common workers');
 check((await fieldAt('s16',{action:'personnel_upsert',person:{personnelId:'manager-s15',name:'오류',siteId:'s15'}})).status===403,'cannot edit another manager');

 check((await upload(batch)).body.result.every(x=>x.state==='same'),'re-import honors group membership');
 entry.phone='010-3333-4321';
 const again=await upload(batch);
 check((await upload(batch,again.body.token)).body.updated===1,'update by matching work email');
 const changed=await getWorker(entry.name);
 check(changed.phone===entry.phone&&changed.pin_hash===hash('0007'),'import preserves PIN');
 const signIn={action:'login_site',accountKey:'site:'+changed.personnel_id,name:changed.name,siteId:changed.site_id};
 check((await login(signIn)).status===401,'password cannot be omitted');
 check((await login({...signIn,passwordHash:hash('4321')})).status===401,'phone update cannot change login');
 const first={...signIn,passwordHash:hash('0007')};
 check((await login(first)).status===428&&mailbox.length===1,'initial PIN still requires verification');
 const verified=await login({...first,deviceCode:mailbox[0].code});
 check(verified.status===200&&verified.body.person.access_role==='worker'&&verified.body.passwordPolicy.initial,'worker signs in with initial reminder');
 const logs=(await db.query('select after_payload from enl_personnel_audit where personnel_id=$1',[changed.personnel_id])).rows;
 check(logs.length===2&&logs.every(l=>!('pin_hash' in l.after_payload)),'audit redacted');
 for(const edit of [{name:'동명이인'},{email:'other@enlife.co.kr'},{phone:'010'},{title:'소장'},{company:'타사'},{department:'A02_본사'},{name:person.name,phone:'01044445555',email:''},{name:'QA 안전',phone:'01044445555',email:''}]){
   check((await upload([{...entry,...edit}])).body.result[0].state==='check','protected or invalid rows');
 }
 check((await upload([entry,{...entry,row:12}])).body.result.every(x=>x.state==='check'),'duplicate rows excluded');
 console.log(JSON.stringify({suite:'personnel-proof-edge',passed,failed:0,productionWrites:0}));
 }finally{await db.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
