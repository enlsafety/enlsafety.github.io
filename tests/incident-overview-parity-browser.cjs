'use strict';
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');

function cases(role){
  return Array.from({length:43},(_,n)=>({
    id:'case'+n,siteId:'s01',category:n%2?'person':'property',eventType:'접촉',summary:'검수용 사고',
    occurredAt:'2026-10-20T01:00:00Z',updatedAt:'2026-10-20T01:00:00Z',_syncVersion:1,photos:[],
    status:n===0?'reported':n===42?'closed':'approved',
    corrective:n<=28?null:n<40?{status:'planned',...(role==='safety'?{planDetail:'점검'}:{})}:
      {status:n===40?'submitted':'approved'},
    officialRecord:n===40?{siteSigns:[{stage:'safety',version:1}]}:null,
    executiveApproval:n>=41?{state:n===41?'pending':'approved',round:1,signatures:[],roster:[{id:'other',position:'사장'}]}:null
  }));
}
async function overview(browser,width,role){
  const rows=cases(role),{p,c}=await tab(browser,width,role,rows);
  try{
    await p.route('**/functions/v1/enl-incident-sync-v411',route=>{
      const req=route.request();
      if(req.method()!=='POST')return route.fallback();
      const action=req.postDataJSON().action;
      if(action==='platform_catalog'){
        const incident={key:'incident',state:'live',roles:['safety','executive'],enabled:true,canEnter:true,preview:false,pilots:[]};
        return route.fulfill({json:{ok:true,modules:[incident],services:[],revision:1}});
      }
      if(action!=='pull')return route.fallback();
      return route.fulfill({json:{ok:true,incidents:rows,unreadReportIds:role!=='safety'?rows.slice(1,40).map(i=>i.id):[],deletedIds:[]}});
    });
    await p.waitForLoadState('networkidle');
    await p.evaluate(async()=>{
      await window.enlIncidentPullNow(false);
      document.querySelector('.platform-hub')?.remove();
      currentView='home';window.enlRenderApp(currentUser());
    });
    const grid=p.locator('.shell411-stat');
    await grid.waitFor();
    await p.evaluate(()=>document.fonts.ready);
    await noOverflow(p);
    assert.deepEqual(await grid.locator('button b').allTextContents(),['43','1','0','28','11','1','1','1']);
    assert.deepEqual(await grid.locator('.task-required .task-chip').allTextContents(),['처리 필요 1건','처리 필요 28건']);
    assert.equal(await grid.locator('.enl424-nav-count').count(),0);
    const report=p.locator('[data-shell-view=report]');
    assert.equal(await report.isDisabled(),role!=='safety');
    if(role!=='safety'){
      await report.evaluate(el=>el.click());
      assert.equal(await p.evaluate(()=>currentView),'home');
    }
    // The separate platform header has an extra administrator control. Compare from the incident menu.
    const layout=await p.locator('.shell411-nav,.shell411-safety-home .shell411-head h2,[data-overview-category],[data-safety-status]').evaluateAll(els=>els.map(el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      const s=getComputedStyle(el),icon=getComputedStyle(el,'::before');
      return [el.matches('.shell411-nav')?null:el.textContent,x,y-els[0].getBoundingClientRect().top,width,height,s.fontSize,s.borderColor,icon.backgroundImage];
    }));
    if(process.env.SAVE_QA)await grid.screenshot({path:'../'+role+width+'-292.png'});
    await grid.locator('[data-safety-status=action_progress]').click();
    await p.locator('.shell411-filter-head').waitFor();
    assert.equal(await p.locator('#view [data-inc-id]').count(),11);
    return layout;
  }finally{await c.close()}
}
(async()=>{
  for(const [engine,width] of [[chromium,1440],[chromium,320],[webkit,390],[webkit,820]]){
    const b=await engine.launch();
    try{
      const safety=await overview(b,width,'safety');
      for(const role of ['executive','manager'])assert.deepEqual(await overview(b,width,role),safety);
      console.log('PASS',engine.name(),width,'same layout and stages, restricted registration');
    }finally{await b.close()}
  }
})().catch(err=>{console.error(err);process.exitCode=1});
