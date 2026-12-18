'use strict';
const {tab,cases}=require('./field-entry-table-browser.cjs'),{chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const width of [1280,390,320,820]){
  const {p,c}=await tab(b,width,'safety',cases.map(i=>({...i,approvedAt:'2026-11-20T09:00:00Z'})));
  const errors=[],calls=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
  p.setDefaultTimeout(4500);
  const target={id:'test-hq',role:'executive',position:'상무',name:'검수담당',department:'본사',active:true,phone:'01000000001',email:'qa@example.invalid',emailEnabled:false};
  await p.route('**/functions/v1/**',async route=>{
   if(route.request().method()!=='POST')return route.fallback();
   const body=route.request().postDataJSON();calls.push(body);
   const json={ok:true};
   if(body.action==='hq_list')json.users=[{...target},await p.evaluate(()=>currentUser())];
   else if(body.action==='hq_upsert')json.user=body.user;
   else if(body.action==='platform_duties')json.duties=[];
   else if(body.action==='platform_notices')json.rows=['incident','training'].map(key=>({key,push:true,email:true}));
   else return route.fallback();
   return route.fulfill({json});
  });
  try{
   await p.waitForFunction(()=>data.incidents.some(i=>i.id==='sample-1'));
   await p.evaluate(()=>window.enlOpenIncidentReview('sample-1',true,currentUser()));
   await p.waitForSelector('[data-executive-record]');
   await p.evaluate(()=>{closeModal();currentView='personnel';window.enlRenderPersonnelPage(currentUser())});
   await p.selectOption('#registrationSite','hq');
   await p.click('[data-pm434-hq-edit="test-hq"]');await p.waitForSelector('#hqUserForm422');
   await p.waitForTimeout(260);
   const isolated=async()=>assert.equal(await p.locator('#modalRoot [data-executive-record],#modalRoot [data-approval-decisions],#modalRoot [data-wf440-incident],#modalRoot [data-official439-box],#modalRoot [data-lifecycle-final],#modalRoot [data-official-delete-id],#modalRoot .wf440-stage').count(),0,'incident leaked into personnel');
   await isolated();
   assert.equal(await p.locator('#hqMail422').count(),0);
   assert.ok(await p.locator('#hqUserForm422').evaluate(f=>f.scrollWidth<=f.clientWidth+1));
   await p.fill('#hqPos422','전무');await p.click('#hqSave422');
   await p.waitForSelector('#hqUserForm422',{state:'detached'});
   const updates=calls.filter(x=>x.action==='hq_upsert');assert.equal(updates.length,1);
   const v=updates[0].user;assert.equal(v.position,'전무');assert.equal(v.emailEnabled,false);assert.equal(v.role,target.role);assert.equal(v.phone,target.phone);assert.ok(!v.passwordHash);
   await p.evaluate(()=>{window.enlOpenIncidentReview('sample-3',true,currentUser());closeModal();window.openUserModal({name:'검수자',id:'test-hq',role:'manager'},currentUser())});
   await p.waitForTimeout(240);await isolated();
   await p.evaluate(()=>{closeModal();window.enlOpenIncidentReview('sample-1',true,currentUser())});
   await p.waitForSelector('[data-executive-record]');
   await p.evaluate(()=>{closeModal();window.enlNoticeCenter(document.getElementById('view'))});
   await p.waitForSelector('.notice-row');
   assert.equal(await p.getByRole('switch',{name:'사고보고 이메일'}).count(),0);
   assert.equal(await p.getByRole('switch',{name:'사고보고 앱 푸시'}).count(),1);
   assert.equal(await p.getByRole('switch',{name:'교육관리 이메일'}).count(),1);
   assert.deepEqual(errors,[]);console.log('PASS',width,'isolated account, preserved permissions, incident re-open and notification switches');
  }catch(e){console.log(errors,calls.map(b=>b.action).slice(-12),(await p.locator('#modalRoot').innerText()).slice(0,260));throw e}
  finally{await c.close()}
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
