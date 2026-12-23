'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
(async()=>{
 const browser=await chromium.launch(process.env.CHROME_EXE?{executablePath:process.env.CHROME_EXE,args:['--no-sandbox']}:{});
 try{
  for(const [width,role,hq] of [[390,'worker',true],[1365,'worker',true],[390,'worker'],[320,'worker'],[820,'worker'],[1440,'worker'],[820,'field'],[1440,'safety']]){
   const {p,c}=await tab(browser,width,role,[],role!=='worker');
   const name='검수 근로자',siteId=hq?'hq':'s01',site_name='가람CC',now=new Date().toISOString(),errors=[],calls=[];
   const person={personnel_id:'qa-worker',site_id:siteId,site_name,name,access_role:'worker',job_title:'일반근로자',active:true};
   const rows=['tbm','education','risk','opinion'].map((category,i)=>({category,id:'r'+i,title:'검수용 문서 '+i,author_name:'검수자',content:'내용 <b>검수</b> '+('한글'.repeat(90)),created_at:now,digest:'abc'}));
   p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
   await p.route('**/*',async route=>{
    const req=route.request();if(req.method()!=='POST')return route.fallback();
    const b=req.postDataJSON();calls.push(b);
    const reply=json=>route.fulfill({json:{ok:true,...json}});
    if(hq&&b.action==='lookup')return reply({options:[{kind:'hq',accountKey:'hq:qa-worker',affiliationId:'dept:qa',affiliationLabel:'본사',role:'hq_worker',requiresPassword:true,passwordOnly:true,name}]});
    if(hq&&b.action==='login_hq')return reply({user:{id:'hq:qa-worker',name,role:'worker',siteId},deviceSession:'a'.repeat(64),expiresAt:new Date(Date.now()+900000).toISOString(),passwordPolicy:{initial:true}});
    if(b.action==='lookup')return reply({options:[{kind:'site',accountKey:'site:qa-worker',siteId,affiliationLabel:site_name,accessRole:'worker',requiresPassword:true,workerOnly:true,passwordOnly:true,name}]});
    if(b.action==='login_site')return reply({person,deviceSession:'a'.repeat(64),expiresAt:new Date(Date.now()+900000).toISOString(),passwordPolicy:{initial:true}});
    if(b.action==='password_change_self')return reply({deviceSession:'b'.repeat(64),expiresAt:new Date(Date.now()+900000).toISOString(),passwordPolicy:{initial:false}});
    if(b.action==='signature_template'){assert.ok(b.deviceSession);return reply({template:null})}
    if(b.action==='worker_list')return reply({person,rows});
    if(b.action==='worker_sign'){Object.assign(rows[hq?1:0],{signed_at:now,signed_name:name});return reply(rows[hq?1:0])}
    if(b.action==='sign_targets')return reply({sites:[{site_id:siteId,site_name}],site:siteId,people:[{id:'qa-worker',name}],requests:[]});
    if(b.action==='sign_create')return reply({count:1});
    return route.fallback();
   });
   try{
    if(role==='worker'){
     await p.evaluate(()=>{localStorage.removeItem('enl_setup_intro_seen_v1');sessionStorage.removeItem('enl_setup_intro_seen_v1')});
     await p.fill('#loginName411',name);await p.fill('#loginPassword411','1234');
     assert.equal(await p.locator('#companyLocal411').count(),0);
     await p.click('#loginSubmit411');await p.waitForSelector('dialog[open] #enl420New');
     assert.equal(await p.locator('#workerPortal,#enl420Current').count(),0);
     await noOverflow(p);
     await p.fill('#enl420New','12345');await p.fill('#enl420New2','12345');
     await p.click('#enl420SelfForm [type=submit]');
     assert.ok(!calls.some(b=>b.action==='password_change_self'));
     await p.fill('#enl420New','654321');await p.fill('#enl420New2','654321');
     await p.click('#enl420SelfForm [type=submit]');await p.waitForSelector('#workerPortal summary');
     await p.waitForTimeout(1100);
     assert.equal(await p.locator('.app-shell,#view,.topbar,#enl418Overlay,dialog[open],#userMenu').count(),0);
     assert.equal(await p.locator('#workerPortal summary').count(),hq?2:4);
     assert.ok(calls.find(b=>b.action==='worker_list')?.deviceSession);
     assert.ok(!calls.some(b=>['pull','subscribe','claim_password_reminder','email_code_send'].includes(b.action)));
     const logo=await p.locator('.wp-brand img').boundingBox();
     assert.ok(logo.width<=40&&logo.height<=40);
     assert.equal(await p.locator('.wp-cards button').count(),hq?2:4);
     if(width<1024){
      await p.click('[data-menu]');await p.click('.wp-drawer [data-nav=risk]');
      assert.equal(await p.locator('#workerPortal summary').count(),1);
      await p.click('.wp-caption [data-category]');
     }
     if(width<800)await p.click('[data-search]');
     await p.fill('.wp-search input','문서 1');
     assert.equal(await p.locator('#workerPortal summary').count(),1);
     await p.fill('.wp-search input','검색 결과 없음');
     await p.waitForSelector('.wp-empty');
     await p.click('.wp-caption [data-category]');
     assert.equal(await p.locator('#workerPortal summary').count(),hq?2:4);
     if(width<800)await p.click('[data-search]');
     await p.click(hq?'[data-category=education]':'[data-category=tbm]');await p.click('#workerPortal summary');
     await noOverflow(p);assert.equal(await p.locator('.ws-text b').count(),0);
     assert.equal(await p.locator('[name=signature]').count(),0);
     assert.equal(await p.locator('[data-enroll]').count(),0);
     const form=p.locator('#workerPortal details[open] form');
     await form.getByText('서명 선택 4종').click();
     assert.equal(await form.locator('[data-style]').count(),4);
     await noOverflow(p);
     await form.locator('[data-style="3"]').click();
     assert.ok(!(calls.some(b=>b.action==='worker_sign')));
     const draw=width===320||width===1440;
     if(draw){
      await form.getByText('직접 서명').click();
      const pen=form.locator('.enl-pen-canvas');await pen.scrollIntoViewIfNeeded();
      const {x,y}=await pen.boundingBox();await p.mouse.move(x+15,y+20);await p.mouse.down();await p.mouse.move(x+115,y+65,{steps:8});await p.mouse.up();
     }
     await form.locator('input').check();await form.locator('[type=submit]').click();
     await p.waitForFunction(()=>!document.querySelector('#workerPortal details[open]'));
     const sent=calls.find(b=>b.action==='worker_sign');
     assert.ok(sent.deviceSession&&sent.ink.length&&sent.consent&&!sent.passkeyTicket);
     assert.equal(sent.signatureStyle,draw?0:1);
     await p.evaluate(()=>{currentView='incidents';renderShell(currentUser());renderCurrentView(currentUser())});
     await p.waitForSelector('#workerPortal');await p.reload();await p.waitForSelector('#workerPortal summary');
     await p.click('[data-account]');await p.click('[data-password]');await p.waitForSelector('dialog[open] #enl420Current');
     await noOverflow(p);await p.fill('#enl420Current','654321');await p.fill('#enl420New','new5678');await p.fill('#enl420New2','new5678');
     await p.click('#enl420SelfForm [type=submit]');await p.waitForSelector('#enl420Current',{state:'hidden'});
     assert.deepEqual(calls.filter(b=>b.action==='password_change_self').map(b=>b.deviceSession),['a'.repeat(64),'b'.repeat(64)]);
     assert.equal(await p.locator('#workerInitial').count(),0);
     await p.click('[data-account]');await p.click('#logoutBtn');await p.waitForSelector('#loginName411');
     assert.equal(calls.find(b=>b.action==='device_logout')?.actor.role,'worker');
     if(hq)assert.equal(calls.find(b=>b.action==='device_logout').actor.id,'hq:qa-worker');
    }else{
     await p.click('#userChip');await p.click('#userMenu button:has-text("근로자 서명 요청")');
     await p.waitForSelector('.ws-dialog [data-all]');await noOverflow(p);
     await p.selectOption('.ws-dialog [name=category]','opinion');
     await p.fill('.ws-dialog [name=title]','검수');await p.fill('.ws-dialog [name=content]','검수 내용');
     await p.check('[data-all]');await p.click('.ws-dialog .ws-primary');
     await p.waitForSelector('.ws-dialog [role=status]:has-text("등록했습니다")');
     const b=calls.find(b=>b.action==='sign_create');assert.ok(b.deviceSession);assert.equal(b.siteId,siteId);assert.deepEqual(b.ids,['qa-worker']);
    }
    assert.deepEqual(errors,[]);console.log('PASS',width,hq?'hq_worker':role);
   }catch(e){console.error(width,role,errors,calls.map(b=>b.action), (await p.locator('body').innerText()).slice(0,380));throw e}
   finally{await c.close()}
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
