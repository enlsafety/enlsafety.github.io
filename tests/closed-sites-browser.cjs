'use strict';
// This fixture intercepts every request, including writes, dispatch and account checks.
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const {tab,cases}=require('./field-entry-table-browser.cjs');
const ids=['s06','s09','s27','s32'];
(async()=>{
 const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 try{
  for(const [role,width] of [['safety',1366],['safety',390],['executive',390],['manager',768]]){
   const sample={...cases[0],id:'archived',siteId:'s27',siteClosure:{state:'archived',siteId:'s27',reason:'사업장 종료'}};
   const {p,c}=await tab(b,width,role,[sample,...cases]);
   const errors=[];p.on('pageerror',err=>errors.push(err.message));
   await p.waitForLoadState('networkidle');
   const res=await p.evaluate(async ids=>{
     await window.enlIncidentPullNow(false);document.querySelector('.platform-hub')?.remove();
     currentView='home';window.enlRenderApp(currentUser());
     const item=data.incidents.find(i=>i.id==='archived');
     const select=document.createElement('div');
     select.innerHTML=window.enlPreventionList.siteSelect(data.incidents,'');
     const site=id=>select.querySelector('option[value="'+id+'"]');
     return [ids.every(id=>site(id)?.disabled&&site(id).textContent.endsWith('(사업장 종료)')),
       site('s01')?.disabled,window.enlIncidentQueue(item),window.enlPreventionList.stageOf(item),
       window.enlSafetyWork(item),item.status,window.enlIncidentQueue(data.incidents.find(i=>i.id==='sample-1'))];
   },ids);
   assert.deepEqual(res,[true,false,'closed','closed',{},'approved','actions']);
   const row=p.locator('[data-safety-inc="archived"]').first();await row.waitFor({timeout:4000});
   assert.match(await row.innerText(),/사업장 종료/);
   assert.doesNotMatch(await row.innerText(),/수립대기/);
   await p.locator('[data-overview-category=site]').click();
   assert.equal(await p.locator('#overviewSite411 option.enl-ended-site:disabled').count(),4);
   const closed=p.locator('[data-lifecycle-closed]').first();
   await closed.evaluate(b=>b.click());
   assert.equal(await p.locator('[data-lifecycle-open=archived]').count(),1);
   assert.equal(await p.locator('[data-closed-site] option[value=s27]:disabled').count(),1);
   assert.deepEqual(errors,[]);
   await c.close();console.log('PASS',role,width);
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
