'use strict';
const assert=require('node:assert/strict'),setup=require('./risk-setup.cjs');
(async()=>{
 const sent=[],spec={usable:true,variables:['성명','사업장명','서명대상','실시일','요청자','서명토큰']};
 const f=await setup({fetchMock:async(url,opts)=>{
  assert.equal(url,'https://api.solapi.com/messages/v4/send-many/detail');
  const [msg]=JSON.parse(opts.body).messages;
  assert.equal(msg.kakaoOptions.disableSms,true);
  assert.equal(msg.type,'ATA');sent.push(msg.kakaoOptions.variables);
  return Response.json({groupInfo:{groupId:'QA'},failedMessageList:[]});
 }});
 try{
  const call=async(who,op,args={},status=200)=>{
   const res=await f.call(who,{action:'platform_risk_rule_'+op,siteId:who==='other'?'other-site':'qa-site',common:!['other','field'].includes(who),...args});
   assert.equal(res.status,status,op+' '+JSON.stringify(res.body).slice(0,120));return res.body;
  };
  const body=Object.fromEntries(['method','roles','when','people','share','archive'].map(k=>[k,'검수 '+k]));
  const send=async()=>f.dispatchRules(f.sql,spec);
  await f.db.exec(`update enl_site_personnel set phone='010-0000-0000' where personnel_id='qa-field';
   insert into enl_site_master(site_id,site_name,active) select 'bulk'||i,'검수'||i,true from generate_series(1,30)i;
   insert into private.enl_risk_folders(site_id) select site_id from enl_site_master where site_id like 'bulk%';
   insert into enl_site_personnel(personnel_id,name,site_id,active,job_title,access_role,pin_hash,phone)
    select site_id,'검수',site_id,true,'현장소장','field','qa','01000000000' from enl_site_master where site_id like 'bulk%';`);
  await call('safety','submit',{revision:0,body});assert.equal(await send(),0);
  const {rules,consent}=await call('executive','list');
  const revision=1,documentHash=rules[0].document_hash,approval={revision,documentHash,paid:true};
  await call('executive','approve',{revision,documentHash},409);
  await call('manager','approve',approval,403);
  assert.equal((await call('executive','approve',approval)).queued,31);
  await call('executive','approve',approval,409);
  const unsigned=await f.call('other',{action:'platform_risk_open',kind:'initial',period:'initial',templateId:'office',siteId:'other-site'});
  assert.equal(unsigned.body.activeRule,1);assert.equal(unsigned.body.ack,null);
  assert.match(unsigned.body.document.content.flow.rule,/제1판/);
  assert.deepEqual([await send(),await send(),await send(),await send()],[12,12,7,0]);
  assert.equal(sent.length,31);assert.equal(new Set(sent.map(m=>m['#{서명토큰}'])).size,31);
  const token=sent.find(m=>m['#{사업장명}']==='QA 가상 사업장')['#{서명토큰}'];assert.match(token,/^rule_[a-f0-9-]{36}$/);
  const link=token.slice(5);
  await call('other','list',{link},403);
  const view=await call('field','list',{link});assert.equal(view.rules[0].decision,'approve');assert.equal(view.roster.length,0);
  const ack={revision,documentHash,ink:[[4,88,110,232,443,50]],detail:'검수',consent};
  await call('field','ack',{...ack,siteId:'other-site'},403);
  await call('field','ack',{...ack,ink:[]},403);await call('field','ack',{...ack,consent:''},403);
  await call('field','ack',ack);await call('field','ack',ack,409);
  const show=await call('safety','list');assert.equal(show.roster.filter(r=>r.confirmed_at).length,1);
  assert.equal(show.roster.find(r=>r.site_id==='other-site').eligibility,'phone');
  await f.db.exec("update enl_site_personnel set phone='01000000000' where personnel_id='qa-other'");
  const retry={...approval,target:'other-site',attempt:0};
  await call('safety','retry',retry);await call('safety','retry',retry,409);
  await f.db.exec("update enl_site_personnel set phone='01000000001' where personnel_id='qa-other'");
  assert.equal(await send(),0);
  await call('safety','retry',{...retry,attempt:1});assert.equal(await send(),1);
  await call('safety','retry',{...retry,attempt:2},409);
  await call('safety','submit',{revision:1,body});const next=(await call('executive','list')).rules[0];
  await call('executive','approve',{revision:2,documentHash:next.document_hash,paid:true});
  await call('field','list',{link},403);await call('other','ack',ack,409);
  await call('field','ack',{...ack,revision:2,documentHash:next.document_hash});
  while(await send()){}
  assert.equal(sent.length,63);
  console.log('PASS rule routing, batch delivery, stale phone, signed skip, paid consent, site/revision isolation, retry and idempotency');
 }finally{await f.db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
