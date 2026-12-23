'use strict';
const {strict:assert}=require('node:assert'),fs=require('node:fs'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module'),{createHash}=require('node:crypto');
const hashToken=s=>createHash('sha256').update(s).digest('hex');
const read=p=>fs.readFileSync(p,'utf8');
require('../signature-model.js');
(async()=>{
 const {db,sql}=await require('./risk-setup.cjs')();
 try{
  await db.exec(read('supabase/migrations/20261221074000_worker_signature_proof.sql'));
  await db.exec("create table if not exists private.enl_password_schedule(account_key text primary key,initial boolean);insert into private.enl_password_schedule(account_key,initial) values ('site:qa-w',false)");
  const actor={id:'qa-w',role:'worker',siteId:'qa-site'},signature='검수자';
  await db.exec("insert into enl_site_personnel(personnel_id,site_id,name,job_title,access_role,active) values ('qa-w','qa-site','검수자','근로자','worker',true)");
  const src=read('edge-functions/enl-login-v411/worker-actions.ts').replace(/^import .*;$/gm,'').replace('export ','');
  const act=vm.runInNewContext(stripTypeScriptTypes(src)+';workerActions',{crypto,hashToken,ENLSignature});
  const send=b=>act(sql,{actor,action:'worker_sign',...b},null,(data,status=200)=>({data,status}));
  for(const style of [0,1,2,3,4]){
   const id=crypto.randomUUID(),source=JSON.stringify([id,'qa-site','risk','검수','내용']),digest=hashToken(source);
   await db.query("insert into private.enl_signature_requests(id,site_id,category,title,content,digest,author_role,author_id,author_name) values($1,'qa-site','risk','검수','내용',$2,'field','qa-field','검수 소장')",[id,digest]);
   await db.query("insert into private.enl_signature_recipients(request_id,worker_id,assigned_name) values($1,'qa-w','검수자')",[id]);
   const b={signature,signatureStyle:style,id,digest,consent:ENLSignature.consent,confirm:true,ink:style?ENLSignature.generate(signature,style):[[22,25,125,142]]};
   for(const bad of [{signature:'다른사람'},{consent:''},{ink:[]},{signatureStyle:5},{digest:'stale'},{actor:{...actor,id:'other'}}])assert.ok((await send({...b,...bad})).status>=400);
   assert.equal((await send(b)).status,200);assert.equal((await send(b)).status,409);
   const {rows:[row]}=await db.query('select * from private.enl_signature_recipients where request_id=$1',[id]);
   assert.deepEqual(row.signature_proof.ink,b.ink);assert.equal(hashToken(row.signature_proof.source),row.signed_digest);
  }
  const report=read('edge-functions/enl-passkeys/index.ts').split('const workerRows=await t'+String.fromCharCode(96))[1].split(String.fromCharCode(96))[0].replaceAll('$'+'{b.from}',"'2000-01-01'").replaceAll('$'+'{b.to}',"'2099-01-01'");
  assert.equal((await db.query(report)).rows.length,5);
  console.log('PASS worker signature, all styles, document binding, duplicate and consent checks, proof export');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
