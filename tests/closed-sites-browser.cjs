'use strict';
// This fixture intercepts every request, including writes, dispatch and account checks.
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const {tab,cases}=require('./field-entry-table-browser.cjs');
const ids=['s06','s09','s27','s32','s34'];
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
   const group=p.locator('#overviewSite411 > optgroup:last-child');
   assert.equal(await group.getAttribute('label'),'종료 사업장');
   assert.deepEqual((await group.locator('option.enl-ended-site:disabled').evaluateAll(nodes=>nodes.map(n=>n.value))).sort(),ids);
   assert.equal(await p.locator('#overviewSite411 > option:disabled').count(),0);
   const result=await p.evaluate(()=>{
     const panel=document.createElement('section');document.body.append(panel);
     const view=window.enlDocumentWorkspace(panel,{admin:true,title:'문서',state:()=>'none'});
     view.paintSites([{site_id:'s32',site_name:'88CC'},{site_id:'s01',site_name:'하늘'},{site_id:'s02',site_name:'가람'}]);
     const grid=panel.querySelector('.org-site-grid');
     const rows=()=>Array.from(grid.children,b=>b.disabled?'closed':b.dataset.siteId||b.textContent);
     const all=rows();
     const input=panel.querySelector('input');input.value='88';input.oninput();
     const filtered=rows();panel.remove();
     const api=window.ENLIncidentAnalysis;
     const summary=api.summarize(data.incidents);
     const div=document.createElement('div');div.innerHTML=api.detailHtml(summary);
     return [all,filtered,div.querySelector('[data-analysis-section=sites] .enl-ended-count')?.textContent,summary.total];
   });
   assert.deepEqual(result,[['s02','s01','종료 사업장 5곳',...ids.map(()=>'closed')],['종료 사업장 1곳','closed'],'빛고을 (사업장 종료)1건',cases.length+1]);
   const closed=p.locator('[data-lifecycle-closed]').first();
   await closed.evaluate(b=>b.click());
   assert.equal(await p.locator('[data-lifecycle-open=archived]').count(),1);
   assert.equal(await p.locator('[data-closed-site] option[value=s27]:disabled').count(),1);
   assert.deepEqual(errors,[]);
   await c.close();console.log('PASS',role,width);
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
