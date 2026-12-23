'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {createHash,randomUUID}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex');
(async()=>{
 const {db,call,mailbox}=await require('./login-proof-edge.cjs').fixture(true);
 try{
  await db.exec(`alter table enl_hq_users add constraint enl_hq_users_role_check check(role<>'');
    create table private.enl_incident_approval_exclusions(user_id text primary key,reason text);
    create table enl_document_views(id serial primary key,document_type text,viewer_id text,incident_id text);
    create table enl_incident_shared(incident_id text,site_id text,payload jsonb);
    create table enl_push_events(event_key text unique,incident_id text,site_id text,user_id text,kind text,title text,body text,data jsonb);
    insert into enl_incident_shared values('qa','site','{"status":"reported"}');
    insert into enl_hq_users(user_id,role,active,name,normalized_name) values('reader','manager',true,'QA 조회','qa조회');`);
  for(const f of ['20261221074000_worker_signature_proof','20261223001500_hq_worker_incident_scope'])
   await db.exec(fs.readFileSync('supabase/migrations/'+f+'.sql','utf8'));
  await db.exec(`create trigger qa_views after insert on enl_document_views for each row execute function enl_notify_first_incident_view();
   insert into enl_document_views(document_type,viewer_id,incident_id) values('incident_report','qa-auth-manager-472','qa');
   update enl_hq_users set role='executive' where user_id='reader';
   insert into enl_document_views(document_type,viewer_id,incident_id) values('incident_report','reader','qa');insert into enl_document_views(document_type,viewer_id,incident_id) values('final_pdf','reader','qa');`);
  assert.deepEqual((await db.query("select data->>'viewerId' as id from enl_push_events")).rows,[{id:'reader'}]);
  assert.equal((await db.query("select user_id from private.enl_incident_approval_exclusions")).rows[0].user_id,'reader');
  const id='qa-auth-manager-472',key='hq:'+id,proof=hash('synthetic'),safety='qa-auth-safety-472';
  await db.query("update enl_hq_users set role='hq_worker',password_hash=$1,email='test@enlife.co.kr' where user_id=$2",[proof,id]);
  await db.query("update private.enl_password_schedule set verified_email='test@enlife.co.kr' where account_key=$1",[key]);
  const login=await call({action:'login_hq',accountKey:key,name:'QA 관리자',affiliationId:'dept:qa',passwordHash:proof});
  assert.equal(login.status,200,JSON.stringify(login.body.message));
  const {user:actor,deviceSession}=login.body;
  assert.equal(actor.role,'worker');assert.equal(actor.id,key);assert.equal(mailbox.length,0);
  const me={actor,deviceSession,action:'worker_list'};
  for(const action of ['sign_targets','hq_list','personnel_pull','pull'])assert.equal((await call({...me,action})).status,403);
  const sk='hq:'+safety;
  await db.query("insert into private.enl_login_devices(account_key,device_hash,email) values($1,$2,'')",[sk,hash(sk)]);
  await db.query("insert into private.enl_device_sessions values($1,$2,$3,now()+interval '1 hour')",[hash(hash(sk)),sk,hash(sk)]);
  const admin={actor:{role:'safety',id:safety},actorPasswordHash:'qa-auth-safety-proof-472',deviceSession:hash(sk),siteId:'hq'};
  const targets=await call({...admin,action:'sign_targets'});
  assert.deepEqual(targets.body.people.map(p=>p.id),[key]);
  for(const category of ['education','risk','tbm','opinion']){
   const r=await call({...admin,category,action:'sign_create',id:randomUUID(),ids:[key],title:'검수',content:'가상 자료'});
   assert.equal(r.status,['education','risk'].includes(category)?200:400);
  }
  const rows=(await call(me)).body.rows;assert.equal(rows.length,2);
  const sign={...me,action:'worker_sign',signature:actor.name,confirm:true,id:rows[0].id,digest:rows[0].digest,
    signatureStyle:0,ink:[[22,25,125,142]],consent:ENLSignature.consent};
  assert.equal((await call(sign)).status,200);assert.equal((await call(sign)).status,409);
  const change=await call({...me,action:'password_change_self',currentPasswordHash:proof,newPasswordHash:hash('renewed')},'account');
  assert.equal(change.status,200);assert.equal((await call(me)).status,403);
  me.deviceSession=change.body.deviceSession;assert.equal((await call(me)).status,200);
  await db.query("update enl_hq_users set role='manager' where user_id=$1",[id]);
  assert.equal((await call(me)).status,403);
  console.log('PASS HQ login, session revocation, two categories, signing, first-view push and approval exclusion');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
