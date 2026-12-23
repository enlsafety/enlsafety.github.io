'use strict';
const assert=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
const request='12345678-1234-4234-8234-123456789012';
(async()=>{
 for(const [engine,width,hq] of [[chromium,320,false],[chromium,1365,true],[webkit,390,true],[webkit,820,false]]){
  const browser=await engine.launch();
  try{
   const {p,c}=await tab(browser,width,'worker',[],false);
   const name='검수 근로자',siteId=hq?'hq':'s01',key=hq?'hq:qa':'site:qa',errors=[],calls=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/assets/brand/enl-name.webp*',r=>r.fulfill({path:'assets/brand/enl-name.webp'}));
   await p.route('**/assets/login-golf-r46.png*',r=>r.fulfill({path:'assets/login-golf-r46.png'}));
   await p.route('**/*',async r=>{
    if(r.request().method()!=='POST')return r.fallback();
    const b=r.request().postDataJSON(),reply=d=>r.fulfill({json:{ok:true,...d}});
    calls.push(b.action);
    if(b.action==='lookup')return reply({options:[{kind:hq?'hq':'site',accountKey:key,siteId,name,affiliationLabel:'가상 사업장',affiliationId:'dept:qa',requiresPassword:true,passwordOnly:true,workerOnly:true}]});
    if(b.action==='password_recovery_send'||b.action==='password_recovery_verify'){
     assert.equal(b.accountKey,key);assert.equal(b.email,'qa@enlife.co.kr');assert.ok(b.deviceKey);
     if(b.action==='password_recovery_send')return reply({});
     assert.equal(b.code,'001234');return reply({initial:true});
    }
    const person={personnel_id:'qa',site_id:siteId,site_name:'가상 사업장',name,access_role:'worker'};
    const token={expiresAt:new Date(Date.now()+900000).toISOString(),deviceSession:'a'.repeat(64)};
    if(b.action==='login_site'||b.action==='login_hq')return reply({...token,passwordPolicy:{initial:true},...(hq?{user:{id:key,name,role:'worker',siteId}}:{person})});
    if(b.action==='password_change_self')return reply({...token,deviceSession:'b'.repeat(64),passwordPolicy:{initial:false}});
    if(b.action==='worker_list'){
      assert.equal(b.deviceSession,'b'.repeat(64));
      return reply({person,rows:[{id:request,category:'risk',title:'위험성평가 검수',author_name:'안전',content:'확인',created_at:new Date().toISOString()}]});
    }
    return r.fallback();
   });
   await p.reload();
   await p.waitForFunction(()=>document.querySelector('.enl-system-mark')?.naturalWidth>0);
   await p.evaluate(k=>sessionStorage.setItem('enl.risk.request',k),request);
   await p.fill('#loginName411',name);await p.waitForSelector('#loginPassword411');
   assert.equal(await p.locator('#companyLocal411,.login-preview-email:visible').count(),0);
   assert.equal(await p.locator('.password-start').count(),0);await noOverflow(p);
   if(process.env.REVIEW)await p.locator('.login-card').screenshot({path:process.env.REVIEW+'/worker'+width+'.png'});
   await p.click('#recover411');await p.fill('[name=address]','qa@enlife.co.kr');
   await p.click('.recover411 [type=submit]');await p.fill('[name=code]','001234');await noOverflow(p);
   if(process.env.REVIEW)await p.locator('.recover411').screenshot({path:process.env.REVIEW+'/dialog'+width+'.png'});
   await p.click('.recover411 [type=submit]');await p.waitForSelector('.recover411',{state:'detached'});
   assert.match(await p.innerText('#loginStatus411'),/초기화/);
   assert.ok(await p.locator('.password-start strong').isVisible());await noOverflow(p);
   await p.fill('#loginPassword411','0008');await p.click('#loginSubmit411');await p.waitForSelector('#enl420New');
   assert.ok(!calls.includes('worker_list'));assert.equal(await p.locator('#workerPortal').count(),0);
   await p.fill('#enl420New','changed1');await p.fill('#enl420New2','changed1');await p.click('#enl420SelfForm [type=submit]');
   await p.waitForSelector('#workerPortal details[open]');assert.equal(await p.evaluate(()=>sessionStorage.getItem('enl.risk.request')),null);
   assert.deepEqual(errors,[]);console.log('PASS recovery and pending risk document',engine.name(),width);await c.close();
  }finally{await browser.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
