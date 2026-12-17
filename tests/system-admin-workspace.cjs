'use strict';
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
(async()=>{
 for(const [engine,width,roles] of [[chromium,1365,['safety','field','manager','executive']],[chromium,320,['safety']],[webkit,390,['safety']],[webkit,820,['safety']]]){
  const browser=await engine.launch();
  try{for(const role of roles){
   const {p,c}=await tab(browser,width,role);p.setDefaultTimeout(20000);
   let enabled=true,modules=[{key:'incident',state:'live'}],services=[{key:'system',state:'live'}];const gates=[],savedUsers=[],personnel=[];
   await c.route('**/*',async route=>{
    const req=route.request(),b=req.method()==='POST'?req.postDataJSON():null;
    if(b?.action==='platform_catalog')return route.fulfill({json:{revision:1,modules,services}});
    if(b?.action==='platform_save'){if(b.group==='services')services=b.modules;else modules=b.modules;return route.fulfill({json:{ok:true,revision:2}})}
    if(b?.action==='personnel_pull')return route.fulfill({json:{ok:true,personnel}});
    if(b?.action==='personnel_upsert'){
      assert.equal(b.person.accessRole,'field');assert.equal(b.person.jobTitle,'파트장');
      personnel.splice(0,1,{personnel_id:'sample-person',name:b.person.name,access_role:'field',job_title:b.person.jobTitle,duties:b.person.duties,active:true});
      return route.fulfill({json:{ok:true,person:personnel[0]}});
    }
    if(b?.action==='platform_duties')return route.fulfill({json:{ok:true,duties:personnel[0].duties}});
    if(b?.action==='platform_enter'){gates.push(b.key);return route.fulfill({status:enabled?200:403,json:{ok:enabled,key:b.key,message:enabled?'ok':'module_unavailable'}})}
    if(b?.action==='hq_upsert'){const {passwordHash,...record}=b.user;savedUsers.push(record);return route.fulfill({json:{ok:true,user:record}})}
    if(b?.action==='hq_list'&&savedUsers.length)return route.fulfill({json:{ok:true,users:[{id:'sample-safety',role:'safety',name:'검수 담당'},...savedUsers]}});
    if(b?.action==='platform_directory')return route.fulfill({json:{ok:true,rows:b.query==='검수 파트장'?[{id:'sample-person',site_id:'s01',site_name:'가람CC',name:b.query,position:'파트장',active:true}]:[],more:false}});
    return route.fallback();
   });
   await p.waitForFunction(()=>!!currentUser()&&!!window.enlOpenSystemAdmin);
   await p.evaluate(()=>{currentView='platform';renderShell(currentUser())});
   await p.locator('[data-module=incident]').waitFor();
   if(role!=='safety'){
    assert.equal(await p.locator('[data-service=system],.feature-pencil,.feature-grip,.feature-controls [role=switch],#settingsBtn411').count(),0);
    await p.evaluate(()=>{currentView='system-admin';renderShell(currentUser())});
    await p.locator('[data-module=incident]').waitFor();assert.equal(await p.locator('.system-admin').count(),0);
   }else{
    await p.bringToFront();
    await p.locator('[data-hub=edit]').scrollIntoViewIfNeeded();
    await p.locator('[data-hub=edit]').click();
    await p.locator('[data-key=incident] .feature-pencil').click();await p.getByLabel('업무기능 이름',{exact:true}).fill('사고 <보고>');
    await p.locator('.feature-name-form [type=submit]').click();await p.locator('[data-key=incident]').getByRole('button',{name:'사고 <보고>',exact:true}).waitFor();assert.equal(modules[0].displayName,'사고 <보고>');
    await p.locator('[data-hub=manage-cards]').click();
    await p.locator('.hub-other-settings>summary').click();
    await p.locator('[data-key=system] .feature-pencil').click();await p.getByLabel('서비스 이름',{exact:true}).fill('공통 설정');
    await p.locator('.feature-name-form [type=submit]').click();await p.locator('[data-key=system]').getByRole('button',{name:'공통 설정',exact:true}).waitFor();
    assert.equal(services[0].displayName,'공통 설정');assert.equal(modules[0].displayName,'사고 <보고>');
    await noOverflow(p);
    assert.equal(gates.length,0,'editing a name does not enter a menu');
    await p.locator('dialog.hub-dialog[open]>header button').click();
    await p.locator('[data-hub=edit]').click();
    if(await p.locator('.hub-mobile-menu').isVisible())await p.locator('.hub-mobile-menu').click();
    await p.locator('.hub-sidebar [data-hub="feature:system"]').click();

    const workspace=p.locator('.system-admin');await workspace.locator('#sa415CreateSite').waitFor();
    assert.equal(await p.evaluate(()=>currentView),'system-admin');assert.equal(await p.locator('.shell411-nav').count(),0);
    assert.ok(gates.includes('system'));await noOverflow(p);
    assert.equal(await workspace.locator('#sa415CreatePerson,[data-platform-modules]').count(),0);
    assert.deepEqual(await workspace.locator('#sa415SiteStatus option').allTextContents(),['운영중','계약종료']);
    const select=key=>p.locator('.platform-hub').evaluate((el,k)=>el.activateWorkTab(k,false,'all',true),key);
    await select('personnel');
    await p.locator('#registrationSite').selectOption('s01');
    await noOverflow(p);
    for(const button of await p.locator('[data-actions] button').all())assert.ok(await button.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.clientHeight>=42));
    await p.getByRole('button',{name:'일반근로자 등록',exact:true}).click();
    await p.locator('#sa415PersonForm').waitFor();
    assert.equal(await p.locator('#sa415PersonPosition').inputValue(),'일반근로자');
    assert.ok(await p.locator('#sa415PersonPassword').isDisabled());
    await p.locator('#sa415PersonCancel').click();
    await p.getByRole('button',{name:'현장관리자 등록',exact:true}).click();
    await p.locator('#sa415PersonName').fill('검수 파트장');await p.locator('#sa415PersonPosition').selectOption('파트장');await p.locator('#sa415PersonPassword').fill('isolated-test');
    await p.locator('#sa415PersonForm [value=supervisor]').check();await p.locator('#sa415PersonForm button[type=submit]').click();
    await p.locator('#sa415PersonForm').waitFor({state:'detached'});
    await select('system');
    await workspace.locator('[data-sa415-site="s01"]').click();
    await p.getByText('(관리감독자)',{exact:true}).waitFor();
    assert.equal(await p.locator('#sa415NewManager,#sa415AddWorkers,#sa415People .platform-duties').count(),0);
    await p.locator('[data-sa415-person=sample-person]').click();await p.locator('#sa415PersonForm [value=health]').check();
    await p.locator('#sa415PersonForm button[type=submit]').click();await p.getByText('(관리감독자, 보건관리자)',{exact:true}).waitFor();
    await noOverflow(p);await p.evaluate(()=>closeModal());
    await workspace.locator('#sa415SiteSearch').fill('검수 파트장');await workspace.locator('#sa415SiteSearchBtn').click();
    await workspace.locator('[data-person-results] button').filter({hasText:'검수 파트장'}).click();
    await p.locator('#sa415PersonForm').waitFor();assert.equal(await p.locator('#sa415PersonName').inputValue(),'검수 파트장');
    await p.evaluate(()=>closeModal());
    await workspace.locator('[data-sa415-tab=hq]').click();assert.equal(await workspace.locator('#sa415AddHq').count(),0);
    await select('personnel');await p.locator('#registrationSite').selectOption('hq');
    await p.locator('[data-actions] button').click();await p.locator('#hqUserForm422').waitFor();
    await p.locator('#hqName422').fill('검수 사용자');await p.locator('#hqRole422').selectOption('manager');
    await p.locator('#hqPw422').fill('isolated-test');await p.locator('#hqSave422').click();
    await p.locator('#hqUserForm422').waitFor({state:'detached'});
    await select('system');
    await workspace.locator('#sa415HqList').getByText('검수 사용자',{exact:true}).waitFor();
    assert.equal(savedUsers.length,1);
    await workspace.locator('[data-sa415-tab=directory]').click();await workspace.locator('.platform-accounts').waitFor();
    await p.locator('[data-worktab=home]').first().click();await p.locator('[data-module=incident]').click();
    assert.equal(await p.locator('[data-shell-view=more]').count(),0);
    await select('home');await p.locator('[data-module=incident]').waitFor();
    enabled=false;
    await p.evaluate(()=>{currentView='more';renderShell(currentUser())});await workspace.getByText(/시스템 관리에 진입할 수 없습니다/).waitFor();
    assert.equal(await workspace.locator('[data-sa415-tab]').count(),0);
   }
   console.log('PASS common system workspace',engine.name(),width,role);await c.close();
  }}finally{await browser.close()}
 }
})().catch(err=>{console.error(err);process.exitCode=1});
