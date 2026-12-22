'use strict';
const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
(async()=>{for(const [engine,width] of [[chromium,1365],[webkit,390],[webkit,820],[chromium,320]]){
 const browser=await engine.launch();
 try{
  for(const role of ['safety','manager','field']){
   const {p,c}=await tab(browser,width,role);await p.waitForFunction(()=>!!currentUser()&&!!window.enlPlatformHome);
   let revision=1,homeOrder,modules=['incident','risk','tbm','organization','training','msds'].map(key=>({key,state:key==='incident'?'live':'building',roles:['worker','field','safety','manager','executive'],preview:false,pilots:[]}));
   let services=['history','approvals','notices','documents','dashboard',...(role==='safety'?['system']:[])].map(key=>({key,state:['history','notices','system'].includes(key)?'live':'building',roles:['manager','field','safety','executive'],preview:false,pilots:[]}));
   await c.route('**/*',async route=>{
     const req=route.request(),b=req.method()==='POST'?req.postDataJSON():null;
     if(b?.action==='platform_catalog')return route.fulfill({json:{ok:true,modules,services,homeOrder,revision}});
     if(b?.action==='platform_home_order'){homeOrder=b.order;return route.fulfill({json:{ok:true,revision:++revision}})}
     if(b?.action==='platform_save'){if(b.group==='services')services=b.modules;else modules=b.modules;revision++;return route.fulfill({json:{ok:true,revision}})}
     return route.fallback();
   });
   const mountHub=()=>{
    const base=window.enlIncidentApi;
    window.enlIncidentApi=async b=>{
     if(b.action==='platform_notices')return {rows:[{key:'incident',push:true,email:true}]};
     if(b.action==='platform_notice_set')return {ok:true};
     if(b.action==='platform_enter'){if(!['incident','notices','history'].includes(b.key))throw Error('module_unavailable');return {key:b.key,state:'live'};}
     if(b.action==='platform_duties')return {duties:['safety','health']};return base(b);
    };
    document.querySelector('.platform-hub')?.remove();currentView='platform';window.enlRenderApp(currentUser());
   };await p.evaluate(mountHub);
   const card=p.locator('[data-module]');await card.first().waitFor();assert.equal(await card.count(),2);await noOverflow(p);
   assert.equal(await p.locator('.platform-modules .hub-art').count(),4);
   await p.getByRole('button',{name:'알림센터',exact:true}).click();
   const push=p.getByRole('switch',{name:'사고보고 앱 푸시',exact:true});await push.click();await p.waitForFunction(()=>document.querySelector('.notice-row [role=switch]')?.getAttribute('aria-checked')==='false');
   await p.locator('[data-worktab=home]').click();await card.first().waitFor();
   assert.equal(await p.locator('.shell411-nav:visible').count(),0);assert.equal(await p.locator('.platform-edit').count(),0);assert.equal(await p.locator('.hub-features .feature-grip').count(),role==='safety'?3:0);
   await p.locator('[data-module=tbm]').click();await p.getByText('현재 진입할 수 없는 모듈입니다.').waitFor();
   if(role==='safety'){
    await p.screenshot({path:'qa-output/platform-'+width+'.png',fullPage:true});
    await p.locator('[data-hub=edit]').click();await p.locator('.hub-support-card .platform-card').click();
    const serviceRow=p.locator('[data-key=documents]'),serviceToggle=serviceRow.getByRole('switch');
    await serviceToggle.click();await p.waitForFunction(()=>document.querySelector('[data-key=documents] [role=switch]').getAttribute('aria-checked')==='true');
    await serviceRow.locator('.feature-grip').click();const servicePanel=p.locator('.feature-settings');
    await servicePanel.locator('[data-role=field]').uncheck();await servicePanel.locator('[type=submit]').click();await servicePanel.waitFor({state:'detached'});
    const serviceGrip=serviceRow.locator('.feature-grip');await serviceGrip.scrollIntoViewIfNeeded();
    const a=await serviceGrip.boundingBox(),b=await p.locator('[data-key=history] .feature-grip').boundingBox();
    const sx=a.x+a.width/2,sy=a.y+a.height/2,ty=b.y+b.height/2;
    if(engine===chromium&&width===320){
      const session=await c.newCDPSession(p);
      for(const [type,y] of [['touchStart',sy],['touchMove',(sy+ty)/2],['touchMove',ty],['touchEnd',null]])
        await session.send('Input.dispatchTouchEvent',{type,touchPoints:y==null?[]:[{x:sx,y,id:1}]});
      await session.detach();
    }else{await p.mouse.move(sx,sy);await p.mouse.down();await p.mouse.move(sx,ty,{steps:8});await p.mouse.up();}
    await p.waitForFunction(()=>document.querySelector('.platform-services [data-service]').dataset.service==='documents');
    await p.locator('[data-worktab=home]').click();
    const risk=p.locator('[data-key=tbm]'),toggle=risk.getByRole('switch');
    await toggle.click();await p.waitForFunction(()=>document.querySelector('[data-key=tbm] [role=switch]').getAttribute('aria-checked')==='true');
    await risk.locator('.feature-grip').click();const panel=p.locator('.feature-settings');
    await panel.locator('[data-role=field]').uncheck();await panel.locator('[type=submit]').click();await panel.waitFor({state:'detached'});
    const grip=risk.locator('.feature-grip');await grip.scrollIntoViewIfNeeded();
    const src=await grip.boundingBox(),dest=await p.locator('[data-key=incident]').boundingBox();
    const x=src.x+src.width/2,y=src.y+src.height/2,target=dest.y+dest.height/2,targetX=dest.x+dest.width/2;
    if(engine===chromium&&width===320){
      const session=await c.newCDPSession(p);
      const touch=(type,cy)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:cy==null?[]:[{x:type==='touchStart'?x:targetX,y:cy,id:1}]});
      await touch('touchStart',y);await touch('touchMove',(y+target)/2);await touch('touchMove',target);
      assert.ok(await risk.evaluate(n=>n.classList.contains('moving')&&!!n.style.transform));
      await touch('touchEnd');
    }else{
      await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(targetX,target,{steps:10});
      assert.ok(await risk.evaluate(n=>n.classList.contains('moving')&&!!n.style.transform));
      await p.mouse.up();
    }
    await p.waitForFunction(()=>document.querySelector('[data-module]').dataset.module==='tbm');
    assert.equal(await panel.count(),0);await p.reload();await p.waitForFunction(()=>!!currentUser()&&!!window.enlPlatformHome);
    await p.evaluate(mountHub);await p.waitForFunction(()=>document.querySelector('[data-module]')?.dataset.module==='tbm');
    assert.equal(await p.locator('.platform-services [data-service]').first().getAttribute('data-service'),'documents');
    await p.evaluate(()=>openUserModal({...currentUser(),id:'qa-staff',role:'manager'},currentUser()));const box=p.locator('#hqUserForm422 .platform-duties');await box.waitFor();
    await box.locator('[value=health]').check();await box.locator('[value=safety]').check();assert.equal(await box.locator(':checked').count(),2);await p.evaluate(()=>closeModal());
   }
   await p.locator('[data-module=incident]').click();await p.waitForFunction(()=>currentView!=='platform');await p.locator('[data-worktab=home]').click();await card.first().waitFor();
   await p.locator('.hub-support-card .platform-card').click();await p.locator('[data-platform-history-feed]').click();await p.locator('.activity-history').waitFor();await noOverflow(p);
   let warned=false;p.once('dialog',async d=>{warned=true;await d.dismiss()});await p.locator('[data-worktab=home]').click();await card.first().waitFor();assert.equal(warned,false,'history returns without prompting');
   await c.close();
  }
  console.log('PASS platform role menus, ordering, navigation, duties, shared history and viewport',engine.name(),width);
 }finally{await browser.close()}
}})().catch(e=>{console.error(e);process.exitCode=1});
