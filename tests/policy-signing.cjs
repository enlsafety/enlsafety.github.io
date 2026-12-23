'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {policyFixture,photo}=require('./policy-management.cjs');
const kinds=['policy','objectives'];
async function signingFixture(){
 const link='https://safety.enlife.co.kr/?sign=#{서명토큰}';
 const template={channelId:'isolated',templateId:'TPtest',status:'APPROVED',name:'이앤엘_안전보건경영방침및목표전자결재',content:'#{성명} #{직책}님 안전보건경영방침 및 목표 전자서명 #{적용연도} #{시행일} #{결재단계} #{요청자}',buttons:[{buttonType:'WL',linkMo:link,linkPc:link}]};
 const sent=[];
 const f=await policyFixture({fetchMock:async(url,o)=>{
   if(o.method==='GET')return Response.json(url.includes('?')?{templateList:[template]}:template);
   sent.push(JSON.parse(o.body));return Response.json({groupInfo:{groupId:'test'},failedMessageList:[]});
 }});
 await f.db.exec(fs.readFileSync('supabase/migrations/20261222063000_policy_ceo_signing.sql','utf8'));
 await f.db.exec(fs.readFileSync('supabase/migrations/20261223023000_policy_sequential_approval.sql','utf8').split('create or replace view private.enl_inbox_pending')[0]);
 await f.db.exec(`create function private.enl_talk_phone(text,text,text,text) returns text language sql as $$select '01000000000'::text$$;
 insert into private.enl_policy_editions(policy_year,effective_date,signer_name,signer_id) values(2027,'2027-01-01','QA 경영','qa-executive')`);
 for(const kind of kinds){
   const pdf=process.env.QA_POLICY_DIR?fs.readFileSync(process.env.QA_POLICY_DIR+'/'+kind+'283.pdf'):Buffer.from('%PDF-1.7\n%ENL_CEO_SIGNATURE_V1\n'+' '.repeat(40000)+'\n%END_ENL_CEO_SIGNATURE');
   await f.db.query("insert into private.enl_policy_editions_pdf(edition,kind,original) select id,$1,decode($2,'base64') from private.enl_policy_editions",[kind,pdf.toString('base64')]);
 }
 const ceo=async()=>{await f.db.exec("update enl_hq_users set position='대표이사' where user_id='qa-executive'; insert into enl_hq_users(user_id,name,role,position,department,active,password_hash) values('qa-president','QA 사장','executive','사장','QA',true,'qa-proof')");f.actors.president={id:'qa-president',role:'executive'};};
 return {...f,sent,template,ceo};
}
module.exports={signingFixture};
if(require.main===module)(async()=>{
 const f=await signingFixture();
 try{
  const call=(who,op,data={})=>f.call(who,{action:'platform_policy_ceo_'+op,...data});
  const summary=async who=>(await call(who,'summary')).body.edition;
  const e=await summary('safety');assert.equal(e.status,'draft');
  for(const who of ['executive','field','worker','manager'])assert.equal((await call(who,'read',{kind:'policy'})).status,403);
  await f.ceo();assert.equal(await summary('executive'),null);
  const req={id:e.id,hashes:e.hashes,attempt:0,templateId:'TPtest',paid:true,stage:'president'},pub={...req,revision:1,confirm:true};
  await assert.rejects(f.db.exec("update private.enl_policy_settings set policy_year=2027"));
  assert.equal((await f.call('field',{action:'platform_policy_submit',siteId:'qa-site',revision:1,kind:'policy',photo})).status,200);
  f.template.status='INSPECTING';assert.equal((await call('safety','request',req)).body.check.state,'inspecting');
  f.template.status='APPROVED';f.template.buttons[0].linkPc='wrong';
  assert.equal((await call('safety','request',req)).body.check.state,'mismatch');assert.equal(f.sent.length,0);
  f.template.buttons[0].linkPc=e.url;
  const response=await call('safety','request',req);assert.equal(response.body.delivery,'accepted',JSON.stringify(response));
  assert.equal(f.sent[0].messages[0].kakaoOptions.variables['#{서명토큰}'],'policy_'+e.id);
  assert.equal((await call('safety','request',req)).status,409);assert.equal(f.sent.length,1);
  assert.equal(await summary('executive'),null);
  assert.equal((await call('safety','request',{...req,stage:'ceo'})).status,409);
  const ep=await summary('president');
  assert.equal(ep.canSign,true);
  for(const kind of kinds){
   const sign={...req,kind,hash:e.rows.find(v=>v.kind===kind).hash,style:0,ink:[[80,90,420,300,620,70,920,322]],consent:ep.consent};
   assert.equal((await call('president','sign',sign)).status,200);
  }
  assert.equal(f.sent.length,1);
  assert.equal((await summary('safety')).stage,'ceo_ready');
  assert.equal((await call('safety','request',{...req,stage:'ceo'})).body.delivery,'accepted');
  assert.equal((await summary('executive')).status,'requested');
  assert.equal((await call('executive','read',{kind:'policy',link:'bad'})).status,403);
  for(const kind of kinds){
   const sign={...req,stage:'ceo',kind,hash:e.rows.find(v=>v.kind===kind).hash,style:0,ink:[[80,90,420,300,620,70,920,322]],consent:e.consent};
   assert.equal((await call('safety','sign',sign)).status,403);
   assert.equal((await call('executive','sign',{...sign,hash:'bad'})).status,409);
   assert.equal((await call('safety','publish',pub)).status,403);
   const res=await call('executive','sign',sign);assert.equal(res.status,200,JSON.stringify(res));
   assert.equal((await call('executive','sign',sign)).status,kind==='policy'?409:403);
  }
  assert.equal((await summary('safety')).status,'signed');
  assert.equal((await call('executive','publish',pub)).status,403);
  assert.equal((await call('safety','publish',{...pub,revision:2})).status,409);
  const open=async(kind,revision)=>f.call('field',{action:'platform_policy_open',siteId:'qa-site',kind,revision,includePoster:true});
  assert.equal(Buffer.from((await open('policy',1)).body.poster.pdf,'base64').toString(),'%PDF-1');
  const res=await call('safety','publish',pub);assert.equal(res.status,200,JSON.stringify(res));
  assert.equal((await call('safety','publish',pub)).status,403);
  for(const kind of kinds){
    const data=(await open(kind,2)).body;assert.equal(data.settings.year,2027);
    const signed=Buffer.from(data.poster.pdf,'base64');assert.ok(signed.includes('80 90 m'));
    if(process.env.QA_POLICY_DIR)fs.writeFileSync(process.env.QA_POLICY_DIR+'/'+kind+'-qa-signed.pdf',signed);
  }
  assert.equal((await f.db.query('select revision from private.enl_policy_poster_archive')).rows.length,2);
  assert.equal((await f.db.query('select settings_revision from private.enl_policy_evidence where settings_revision=1')).rows.length,1);
  console.log('policy signing OK');
 }finally{await f.db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
