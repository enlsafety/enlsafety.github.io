'use strict';
const assert=require('node:assert/strict');
const {fixture}=require('./login-proof-edge.cjs');
const {createHash,randomUUID}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex');
(async()=>{
 const {db,call,mailbox}=await fixture(true);
 try{
  const siteId='qa-auth-site-472',worker={role:'worker',id:'qa-auth-worker-472',siteId};
  const field={id:'qa-auth-field-472',role:'field',siteId},safety={id:'qa-auth-safety-472',role:'safety'};
  await db.exec(`insert into enl_site_master(site_id,site_name,active) values ('other','다른 곳',true);
   insert into enl_site_personnel(personnel_id,site_id,name,job_title,active,access_role)
    values('second','qa-auth-site-472','QA 동료','일반근로자',true,'worker'),('third','other','QA 다른','일반근로자',true,'worker')`);
  await db.query("update enl_site_personnel set pin_hash=$1 where access_role='worker'",[hash('0001')]);
  await db.exec("update private.enl_password_schedule set initial=false where account_key in ('site:qa-auth-worker-472','site:second')");
  async function staff(actor){
   const deviceSession=hash(actor.id),key=(actor.role==='safety'?'hq:':'site:')+actor.id;
   await db.query("insert into private.enl_login_devices(account_key,device_hash,email) values ($1,$2,'')",[key,hash(key)]);
   await db.query("insert into private.enl_device_sessions(token_hash,account_key,device_hash,expires_at) values ($1,$2,$3,now()+interval '1 hour')",[hash(deviceSession),key,hash(key)]);
   return {actor,deviceSession,actorPasswordHash:'qa-auth-safety-proof-472',actorPinHash:'qa-auth-field-proof-472',siteId};
  }
  const f=await staff(field),s=await staff(safety);
  const login={action:'login_site',siteId,name:'QA 근로자',passwordHash:hash('0001')};
  const token=(await call(login)).body.deviceSession;
  assert.ok(token);assert.equal(mailbox.length,0);
  const me={actor:worker,deviceSession:token,action:'worker_list'};
  const peer={...me,actor:{...worker,id:'second'},deviceSession:(await call({...login,name:'QA 동료'})).body.deviceSession};
  for(const action of ['sign_create','sign_targets','personnel_pull','hq_list','incident_pull','email_gate_manage'])
    assert.equal((await call({...me,action})).status,403);
  assert.equal((await call({...f,deviceSession:token,action:'sign_targets'})).status,403);
  assert.equal((await call({...f,action:'sign_targets',siteId:'other'})).status,403);
  assert.equal((await call({...s,action:'sign_targets',siteId:'other'})).body.people.length,1);
  const create={...f,action:'sign_create',title:'확인',content:'검수 문서',category:'tbm',ids:[worker.id],id:randomUUID()};
  assert.equal((await call({...create,ids:['second,third']})).status,400);
  for(const id of ['third',field.id])assert.equal((await call({...create,ids:[worker.id,id]})).status,403);
  assert.equal((await call({...create,category:'incident'})).status,400);
  for(const category of ['tbm','education','risk','opinion']){
   const row={...create,...(category==='tbm'?f:s),id:randomUUID(),category};
   assert.equal((await call(row)).status,200);
   assert.equal((await call(row)).status,409);
  }
  await db.exec(require('fs').readFileSync('supabase/migrations/20261217080500_enl_sign_controls.sql','utf8'));
  const rows=(await call(me)).body.rows;assert.equal(rows.length,4);assert.deepEqual((await call(peer)).body.rows,[]);
  const {digest,id}=rows[0],sign={...me,action:'worker_sign',id,digest,signature:login.name,confirm:true};
  assert.equal((await call({...sign,actor:peer.actor,deviceSession:peer.deviceSession,signature:'QA 동료'})).status,409);
  assert.equal((await call({...sign,signature:'QA 동료'})).status,400);
  assert.equal((await call({...sign,digest:'wrong'})).status,409);
  assert.equal((await call(sign)).status,400); // Missing consent and ink.
  assert.equal((await call(me)).body.rows.at(-1).signed_name,null);
  const status=(await call({...f,action:'sign_targets'})).body;
  assert.equal(status.requests.find(r=>r.id===id).recipients[0].signed_name,null);
  const rotate=await call({...me,action:'password_change_self',currentPasswordHash:login.passwordHash,newPasswordHash:hash('success')},'account');
  assert.equal(rotate.status,200);assert.equal((await call(me)).status,403);
  me.deviceSession=rotate.body.deviceSession;assert.equal((await call(me)).status,200);
  assert.equal((await call({...me,action:'device_logout'})).status,200);assert.equal((await call(me)).status,403);
  await db.query("update enl_site_personnel set active=false where personnel_id='second'");
  assert.equal((await call(peer)).status,403);
  for(let i=0;i<5;i++)assert.equal((await call(login)).status,401);
  assert.equal((await call(login)).status,429);
  console.log('PASS worker login, staff scope, four categories, isolation, consent, duplicate prevention, password rotation, logout, retirement and throttling');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
