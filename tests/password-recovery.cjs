'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{createHash}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex');
(async()=>{
 const {db,call,mailbox}=await require('./login-proof-edge.cjs').fixture(true);
 try{
  const siteId='qa-auth-site-472',hqId='qa-auth-manager-472',siteWorker='qa-auth-worker-472';
  await db.exec(fs.readFileSync('supabase/migrations/20261223004000_worker_password_recovery.sql','utf8'));
  await db.exec("create table private.enl_incident_approval_exclusions(user_id text primary key,reason text);alter table enl_hq_users add constraint enl_hq_users_role_check check(role<>'')");
  await db.exec(fs.readFileSync('supabase/migrations/20261223001500_hq_worker_incident_scope.sql','utf8'));
  await db.exec("create table private.enl_talk_contacts(user_id text primary key,person text,email text,phone text)");
  await db.query("update enl_hq_users set role='hq_worker',email='hq@enlife.co.kr',password_hash=$1 where user_id=$2",[hash('current'),hqId]);
  await db.query("insert into private.enl_talk_contacts values($1,'QA 관리자','hq@enlife.co.kr','01000000008')",[hqId]);
  await db.query("update enl_site_personnel set phone='010-0000-0008',pin_hash=$1 where personnel_id=$2",[hash('current'),siteWorker]);
  const send={action:'password_recovery_send',name:'QA 근로자',accountKey:'site:'+siteWorker,email:'worker@enlife.co.kr'};
  assert.equal((await call(send)).body.message,'recovery_contact_required');
  await db.query('update enl_site_personnel set email=$1 where personnel_id=$2',[send.email,siteWorker]);
  for(const hq of [true,false]){
   const info=hq?{...send,name:'QA 관리자',email:'hq@enlife.co.kr',accountKey:'hq:'+hqId}:send;
   const result=await call({action:'lookup',fixedAccount:true,name:info.name});
   assert.ok(result.body.options[0].workerOnly);assert.equal(result.body.options[0].companyLocal,'');
   const hint=async()=>!!(await call({action:'lookup',fixedAccount:true,name:info.name})).body.options[0].phoneInitial;
   assert.equal(await hint(),false);
   const login={action:hq?'login_hq':'login_site',accountKey:info.accountKey,name:info.name,siteId,affiliationId:'dept:qa',passwordHash:hash('current')};
   const old=await call(login);assert.equal(old.status,200);
   const actor=hq?old.body.user:{id:siteWorker,role:'worker',siteId};
   assert.equal((await call({...info,email:'other@enlife.co.kr'})).status,403);
   const sent=await call(info);assert.equal(sent.status,200,JSON.stringify(sent.body));
   assert.equal(mailbox.at(-1).to,info.email);
   assert.equal((await call(info)).status,429);
   const verify={...info,action:'password_recovery_verify',code:mailbox.at(-1).code};
   assert.equal((await call({...verify,deviceKey:'b'.repeat(64)})).status,409);
   assert.equal((await call({...verify,code:verify.code==='000000'?'000001':'000000'})).status,403);
   assert.equal((await call(verify)).status,200);
   assert.equal((await call(verify)).status,409);
   assert.equal(await hint(),true);
   assert.ok(!JSON.stringify((await call({action:'lookup',name:info.name})).body).includes('phoneInitial'));
   const list={action:'worker_list',actor,deviceSession:old.body.deviceSession};
   assert.equal((await call(list)).status,403);
   assert.equal((await call(login)).status,401);
   const after=await call({...login,passwordHash:hash('0008')});
   assert.equal(after.status,200);assert.ok(after.body.passwordPolicy.initial);
   list.deviceSession=after.body.deviceSession;
   assert.equal((await call(list)).body.message,'password_change_required');
   assert.equal((await call({...list,action:'worker_sign'})).body.message,'password_change_required');
   const requestId=globalThis.crypto.randomUUID();
   await db.query("insert into private.enl_signature_requests(id,site_id,category,title,content,digest,author_id,author_name,author_role) values($1,$2,'risk','서명','가상','qa','sample','QA','safety')",[requestId,actor.siteId]);
   await db.query("insert into private.enl_signature_recipients(request_id,worker_id,assigned_name) values($1,$2,$3)",[requestId,actor.id,info.name]);
   const mark=()=>db.query("update private.enl_signature_recipients set signed_at=now(),signed_name=assigned_name,signed_digest='qa' where request_id=$1",[requestId]);
   await assert.rejects(mark,/password_change_required/);
   const changed=await call({...list,action:'password_change_self',currentPasswordHash:hash('0008'),newPasswordHash:hash('updated')},'account');
   assert.equal(await hint(),false);assert.equal(changed.status,200);assert.equal(changed.body.passwordPolicy.initial,false);
   assert.equal((await call({...list,deviceSession:changed.body.deviceSession})).status,200);await mark();
  }
  assert.equal(mailbox.length,2);
  console.log('PASS both workers, no login OTP, registered email only, recovery binding, single use, revocation, forced change');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
