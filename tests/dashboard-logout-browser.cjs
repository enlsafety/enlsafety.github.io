'use strict';
// Full shell with synthetic accounts. The fixture intercepts all network requests.
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {tab}=require('./field-entry-table-browser.cjs');
async function check(browser,width,role){
  const {p,c}=await tab(browser,width,role,[],false);
  const field=role==='field',id='sample-'+role,name='검수 담당';
  const accountKey=(field?'site:':'hq:')+id;
  const errors=[];
  let revoked=0;
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.text().includes('Workspace cleanup failed'))errors.push(m.text())});
  await p.route('**/functions/v1/**',async route=>{
    const req=route.request(),body=req.method()==='POST'?req.postDataJSON():{};
    const signed={deviceSession:'b'.repeat(64),expiresAt:new Date(Date.now()+86400000).toISOString(),passwordPolicy:{initial:false,nextPrompt:'2099-01-01'}};
    let data;
    if(body.action==='lookup')data={options:[{kind:field?'site':'hq',siteId:'s01',accountKey,affiliationId:'dept:qa',affiliationLabel:'검수 사업장',requiresPassword:true,passwordOnly:true}]};
    if(body.action==='login_hq')data={...signed,user:{id,name,department:'QA',role,active:true}};
    if(body.action==='login_site')data={...signed,person:{personnel_id:id,site_id:'s01',name,job_title:'현장소장',access_role:'field',active:true}};
    if(body.action==='platform_catalog')data={revision:1,services:[],modules:[{key:'incident',state:'live',enabled:true,canEnter:true}]};
    if(body.action==='platform_schedule_list')data={items:[]};
    if(body.action==='device_logout'){revoked++;data={}}
    if(!data)return route.fallback();
    return route.fulfill({json:{ok:true,...data}});
  });
  try{
    for(let n=1;n<=2;n++){
      await p.locator('#loginName411').fill(name);
      await p.locator('#loginPassword411').fill('isolated-fixture');
      await p.locator('#loginSubmit411').click();
      await p.locator('.platform-hub .month-grid').waitFor({state:'attached'});
      assert.equal(await p.evaluate(()=>currentUser()?.role),role);
      await p.locator('#userChip').click();
      const sent=p.waitForRequest(r=>r.method()==='POST'&&r.postDataJSON()?.action==='device_logout');
      await p.locator('#logoutBtn').click();await sent;
      await p.locator('#loginName411').waitFor();
      assert.equal(await p.locator('.app-shell,.platform-hub').count(),0);
      assert.equal(await p.evaluate(()=>currentUser()),null);
      assert.deepEqual(await p.evaluate(()=>['enl_safety_session_v3','enl_safety_session_refresh_v412','enl.verified-session.v1'].map(k=>localStorage.getItem(k))),[null,null,null]);
      assert.equal(revoked,n);
      assert.deepEqual(errors,[]);
    }
    await p.reload();await p.locator('#loginName411').waitFor();
    assert.equal(await p.evaluate(()=>currentUser()),null);
    assert.deepEqual(errors,[]);
    console.log('PASS',browser.browserType().name(),width,role,'logout, login again, logout, reload');
  }finally{await c.close()}
}
(async()=>{
  for(const [engine,width,roles] of [[chromium,1365,['safety','manager','executive']],[webkit,390,['field','safety']],[webkit,820,['executive']]]){
    const b=await engine.launch();
    try{for(const role of roles)await check(b,width,role)}finally{await b.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
