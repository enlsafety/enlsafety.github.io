'use strict';
// Real account/login handlers over isolated, synthetic PostgreSQL rows only.
const {fixture}=require('./login-proof-edge.cjs'),assert=require('node:assert/strict'),fs=require('node:fs');
const hash=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
async function jointPasswords(){
 const {db,call,mailbox}=await fixture(true);
 const src={role:'field',id:'qa-auth-field-472',siteId:'qa-auth-site-472'},dst={role:'field',id:'peer-qa',siteId:'qa-two'};
 const personal=hash('before-change'),temporary=hash('0123'),chosen=hash('654321'),reset=hash('0345'),safetyProof=hash('qa-admin');
 const key=a=>'site:'+a.id;
 const login=(a,proof)=>call({action:'login_site',name:'QA 현장',siteId:a.siteId,accountKey:key(a),passwordHash:proof});
 const policy=async(a,proof,initial)=>{
  const result=await login(a,proof);assert.equal(result.status,200,result.body.message);
  assert.equal(result.body.passwordPolicy.initial,initial);
  assert.equal(result.body.person.site_id,a.siteId);
  return result.body.deviceSession;
 };
 const change=(a,token,old,next)=>call({action:'password_change_self',actor:a,deviceSession:token,currentPasswordHash:old,newPasswordHash:next},'account');
 const valid=(a,token)=>call({action:'password_schedule',actor:a,deviceSession:token});
 try{
  await db.exec("insert into enl_site_master(site_id,site_name,active) values('qa-two','QA 두 번째',true),('qa-three','QA 세 번째',true)");
  await db.query("update enl_site_personnel set email='group@enlife.co.kr',pin_hash=$1,updated_by_role='field',updated_by_id=personnel_id where personnel_id=$2",[personal,src.id]);
  await db.query("update private.enl_account_email_owners set account_key='joint:'||address where account_key=$1",[key(src)]);
  await db.query("insert into private.enl_joint_site_email_members values($1,'group@enlife.co.kr'),($2,'group@enlife.co.kr')",[key(src),key(dst)]);
  await db.query("insert into enl_site_personnel(personnel_id,site_id,name,job_title,active,access_role,email,pin_hash,updated_by_role) values($1,$2,'QA 현장','서무',true,'field','group@enlife.co.kr',$3,'safety')",[dst.id,dst.siteId,temporary]);
  await db.query("update enl_site_personnel set updated_at=now()-interval '1 day' where personnel_id=$1",[dst.id]);
  await db.query("update private.enl_password_schedule set verified_email=null,changed_at=null,reminder_after=now()+interval '1 month' where account_key=$1",[key(dst)]);
  await db.query("update private.enl_password_schedule set verified_email='group@enlife.co.kr' where account_key=$1",[key(src)]);
  await db.query("update enl_hq_users set email='qa.safety@enlife.co.kr',password_hash=$1 where user_id='qa-auth-safety-472'",[safetyProof]);
  await db.exec("update private.enl_password_schedule set verified_email='qa.safety@enlife.co.kr' where account_key='hq:qa-auth-safety-472'");
  const admin=await call({action:'login_hq',name:'QA 안전',affiliationId:'dept:qa',passwordHash:safetyProof});
  const adminReset=(a,proof,next)=>call({action:'password_reset_safety',actor:{id:'qa-auth-safety-472',role:'safety'},actorPasswordHash:proof,newPasswordHash:next,target:{kind:'site',id:a.id},deviceSession:admin.body.deviceSession},'account');
  const oldPeer=await policy(dst,temporary,true);
  const token=await policy(src,personal,false);
  await db.exec(fs.readFileSync('supabase/migrations/20261222042338_joint_site_password_sync.sql','utf8'));
  assert.equal((await valid(dst,oldPeer)).status,403);
  assert.equal((await valid(src,token)).status,200);
  const peerToken=await policy(dst,personal,false);
  assert.equal((await login(dst,temporary)).status,401);
  assert.equal((await db.query('select verified_email from private.enl_password_schedule where account_key=$1',[key(dst)])).rows[0].verified_email,null);
  assert.equal((await change(src,token,reset,chosen)).status,401);
  assert.equal((await adminReset(dst,temporary,reset)).status,401);
  assert.equal((await valid(dst,peerToken)).status,200);
  const result=await change(src,token,personal,chosen);
  assert.equal(result.status,200,result.body.message);
  assert.equal((await valid(dst,peerToken)).status,403);
  assert.equal((await valid(src,result.body.deviceSession)).status,200);
  assert.equal((await login(dst,personal)).status,401);
  const switched=await policy(dst,chosen,false);
  assert.equal((await valid(src,switched)).status,403,'separate site sessions');
  assert.equal((await adminReset(dst,safetyProof,reset)).status,200);
  for(const a of [src,dst]){
   assert.equal((await login(a,chosen)).status,401);
   await policy(a,reset,true);
  }
  assert.equal((await valid(src,result.body.deviceSession)).status,403);
  assert.equal((await valid(dst,switched)).status,403);
  const third={id:'qa-third',siteId:'qa-three',role:'field'};
  await db.query("insert into private.enl_joint_site_email_members values($1,'group@enlife.co.kr')",[key(third)]);
  await db.query("insert into enl_site_personnel(personnel_id,site_id,name,job_title,active,access_role,email,pin_hash) values($1,$2,'QA 현장','파트장',true,'field','group@enlife.co.kr',$3)",[third.id,third.siteId,reset]);
  assert.equal((await change(dst,await policy(dst,reset,true),reset,personal)).status,200);
  for(const a of [src,dst,third])await policy(a,personal,false);
  assert.equal(mailbox.length,0);
  assert.equal((await db.query("select count(*)::int n from private.enl_password_schedule where verified_email='group@enlife.co.kr'")).rows[0].n,1);
  // A target update failure must not leave one credential changed.
  await db.exec("create function qa_stop() returns trigger language plpgsql as $$begin raise exception 'simulated failure';end$$; create trigger qa_fail before update of pin_hash on enl_site_personnel for each row when(new.personnel_id='qa-third') execute function qa_stop()");
  assert.equal((await adminReset(src,safetyProof,reset)).status,503);
  await db.exec('drop trigger qa_fail on enl_site_personnel');
  for(const a of [src,dst,third])await policy(a,personal,false);
  // Exclude inactive, mismatched, ordinary worker, closed and unlinked destinations.
  let previous=personal;
  for(const mutation of ["update enl_site_personnel set active=false where personnel_id='qa-third'",
    "update enl_site_personnel set active=true,name='QA 타인' where personnel_id='qa-third'",
    "update enl_site_personnel set name='QA 현장',access_role='worker' where personnel_id='qa-third'",
    "update enl_site_personnel set access_role='field' where personnel_id='qa-third'; update enl_site_master set active=false where site_id='qa-three'",
    "update enl_site_master set active=true where site_id='qa-three'; delete from private.enl_joint_site_email_members where account_key='site:qa-third'"]){
   await db.exec(mutation);
   const next=previous===reset?chosen:reset;
   assert.equal((await adminReset(src,safetyProof,next)).status,200);
   await policy(dst,next,true);
   assert.equal((await db.query("select pin_hash=$1 same from enl_site_personnel where personnel_id='qa-third'",[personal])).rows[0].same,true);
   previous=next;
  }
  await db.exec(fs.readFileSync('supabase/migrations/20261223004000_worker_password_recovery.sql','utf8'));
  await db.exec("update enl_site_personnel set phone='010-0000-0007' where access_role='field'");
  const request={action:'password_recovery_send',accountKey:key(dst),name:'QA 현장',email:'group@enlife.co.kr'};
  assert.equal((await call(request)).status,200);
  assert.equal((await call({...request,action:'password_recovery_verify',code:mailbox.at(-1).code})).status,200);
  for(const a of [src,dst])await policy(a,hash('0007'),true);
  assert.equal((await db.query("select pin_hash=$1 same from enl_site_personnel where personnel_id='qa-third'",[personal])).rows[0].same,true);
  console.log('PASS joint credentials: one-time repair, self, safety, rotation, shared email, site isolation, rollback, exclusions');
 }finally{await db.close()}
}
module.exports=jointPasswords;
if(require.main===module)jointPasswords().catch(e=>{console.error(e.message,e.where||'',e.stack?.split('\n').find(s=>s.includes('joint-site-password.cjs')));process.exitCode=1});
