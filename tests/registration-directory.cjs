'use strict';
// Offline regression checks. All identities and API responses are synthetic.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  for(const width of [1280,768,390,320]){
   const p=await browser.newPage({viewport:{width,height:920},deviceScaleFactor:width===390?2:1});
   p.setDefaultTimeout(3000);
   const errors=[];
   p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
   p.on('dialog',d=>d.accept());
   await p.setContent('<meta charset="utf-8"><main id="view"></main><div id="modalRoot"></div>');
   for(const path of ['style.css','v3.css','responsive-v432.css','safety-ui.css','platform-hub.css','roster-import.css'])await p.addStyleTag({path});
   await p.evaluate(()=>{
    const me={id:'s',role:'safety',name:'관리'};
    const users=[{id:'t',name:'시험임원',role:'executive',position:'상무',department:'본사',email:'sample@example.org',phone:'',active:true},{id:'z',name:'시험직원',role:'hq_worker',phone:'01011112222',active:true}];
    const personnel=['상용직','일용직',null].map((employment_type,i)=>({site_id:'site1',personnel_id:''+i,phone:'010-1234-000'+i,employment_type,name:['테스트김','테스트이','테스트박'][i],job_title:'일반근로자',active:i!==2,access_role:'worker'}));
    Object.assign(window,{data:{users:[]},nowISO:()=>new Date().toISOString(),currentUser:()=>me,currentView:'personnel',saveData:()=>{},openModal:html=>modalRoot.innerHTML='<div class="modal">'+html+'</div>',closeModal:()=>modalRoot.replaceChildren(),
     enlIncidentApi:async()=>({sites:[{site_id:'site1',site_name:'테스트 사업장'}]}),
     enlAuthApi:async body=>{
      if(body.action==='hq_list')return {users:structuredClone(users)};
      if(body.action!=='hq_upsert')throw Error('unexpected request');
      window.submitted=body.user;Object.assign(users[0],body.user);return {user:body.user};
     },
     fetch:async(url,opts)=>{const b=JSON.parse(opts.body);if(b.action!=='personnel_pull')throw Error('unexpected request');
       return Response.json({personnel:b.siteId==='*'?personnel.filter(x=>x.name.includes(b.query)):personnel})}
    });
   });
   for(const path of ['roster-import.js','site-admin-v415.js','ui-stability-v422.js','personnel-management-v434.js'])await p.addScriptTag({path});
   await p.evaluate(()=>enlRenderPersonnelPage(currentUser()));
   const site=p.locator('#registrationSite'),q=p.locator('[data-name-phone]'),emp=p.locator('[data-employment]'),rows=p.locator('[data-roster] .pm434-row');
   const fit=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+' overflow');
   const lookup=p.locator('[data-site-search]'),role=p.locator('[data-role-filter]');
   await lookup.fill('사업');await lookup.press('Enter');assert.equal(await site.inputValue(),'site1');
   await lookup.fill('');await role.selectOption('worker');await rows.first().waitFor();assert.equal(await rows.count(),3);
   await role.selectOption('');await q.fill('테스트김');await p.locator('[data-go-site]').waitFor();
   await q.fill('테스트김 · 테스트 사업장');assert.equal(await lookup.inputValue(),'테스트 사업장');
   assert.equal(await site.inputValue(),'site1');
   await rows.first().waitFor();assert.equal(await rows.count(),1);await q.fill('');await fit();
   assert.equal(await rows.count(),3);await emp.selectOption({label:'일용직'});assert.equal(await rows.count(),1);
   await q.fill('12340001');assert.equal(await rows.count(),1);await q.fill('1234-0000');assert.equal(await rows.count(),0);
   await emp.selectOption('상용직');assert.equal(await rows.count(),1);
   const color=await p.locator('[data-pm434-edit]').evaluate(el=>getComputedStyle(el).backgroundColor);
   await q.fill('일반근로자');assert.equal(await rows.count(),0);
   await q.fill('');await site.selectOption('hq');await p.locator('[data-pm434-hq-edit="t"]').waitFor();
   assert.equal(await emp.isVisible(),false);
   await p.selectOption('[data-sort]','role');assert.match(await rows.first().innerText(),/경영진/);
   await role.selectOption('hq_worker');assert.equal(await rows.count(),1);assert.match(await rows.first().innerText(),/본사근로자/);
   await rows.first().locator('[data-pm434-hq-edit]').click();assert.equal(await p.inputValue('#hqRole422'),'hq_worker');
   await p.evaluate(()=>closeModal());await role.selectOption('');
   await q.fill('시험임원');assert.equal(await rows.count(),1);
   const edit=p.locator('[data-pm434-hq-edit="t"]');assert.equal(await edit.evaluate(el=>getComputedStyle(el).backgroundColor),color);await edit.hover();await fit();
   if(process.env.REVIEW)await p.screenshot({path:'roster'+width+'.png',fullPage:true});
   await edit.click();const phone=p.locator('#hqPhone422');
   await phone.fill('01012');await p.click('#hqSave422');assert.equal(await p.evaluate(()=>window.submitted),undefined);
   await phone.fill('01012345678');assert.equal(await phone.inputValue(),'010-1234-5678');await fit();
   if(process.env.REVIEW)await p.screenshot({path:'modal'+width+'.png'});
   await p.click('#hqSave422');await phone.waitFor({state:'detached'});
   assert.equal(await p.evaluate(()=>submitted.phone),'01012345678');
   await q.fill('5678');assert.equal(await rows.count(),1);await edit.click();assert.equal(await phone.inputValue(),'010-1234-5678');
   assert.equal(await p.evaluate(()=>data.users.some(u=>!!u.phone)),false);
   await p.evaluate(()=>{closeModal();currentUser=()=>({id:'f',role:'field',position:'현장소장',siteId:'site1'});return enlRenderPersonnelPage(currentUser())});
   assert.equal(await site.count(),0);await rows.first().waitFor();assert.equal(await q.count(),1);await emp.selectOption('일용직');assert.equal(await rows.count(),1);
   assert.deepEqual(errors,[]);console.log(width,'pass');await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
