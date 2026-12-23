'use strict';
const assert=require('node:assert/strict'),{tab,noOverflow}=require('./field-entry-table-browser.cjs'),{chromium,webkit}=require('playwright');
async function check(engine,width,role){
 const browser=await engine.launch();
 try{
  const {p}=await tab(browser,width,role),dialogs=[],errors=[];
  p.on('dialog',async d=>{dialogs.push(d.message());await d.accept()});p.on('pageerror',e=>errors.push(e.message));
  await p.waitForFunction(()=>data.incidents.length>0);
  await p.evaluate(()=>{window.enlCommitOrNotify=async i=>{window.qaSaved=structuredClone(i);return false;};});
  for(const type of ['person','property']){
   const person=type==='person';
   await p.evaluate(t=>{window.qaSaved=null;window.enlOpenIncidentReport(t,currentUser())},type);
   await p.waitForSelector('#damageGeneral410');
   const general=p.locator('#damageGeneral410'),customer=p.locator('#damageCustomer410'),count=p.locator('#customerCount410');
   assert.equal(await general.evaluate(e=>e.validity.valueMissing),true);
   assert.equal(await customer.evaluate(e=>e.closest('tr').rowIndex),0);
   await general.check();
   if(person)await p.locator('#injuredName').fill('가상 직원');
   await customer.check();
   assert.ok(await count.isVisible());
   if(person){assert.ok(await p.locator('#injuredName').isHidden());assert.ok(await p.locator('#job').isHidden())}
   for(const v of ['','0','-1','1.5','abc']){await count.fill(v);assert.equal(await count.evaluate(e=>e.checkValidity()),false)}
   await count.fill(person?'2':'3');await noOverflow(p);
   if(process.env.SAVE_QA&&person)await p.locator('.report410-damage').screenshot({path:'../damage-'+width+'.png'});
   if(role==='safety')await p.locator('#reportSite').selectOption('s01');
   const vals={occurredDate410:'2026-01-15',occurredTime410:'13:20',incidentPlace410:'검수 현장',workAction410:'운전',incidentHow410:'접촉',immediateAction:'정지',...(person?{injuryDetail410:'찰과상'}:{damagedItem410:'골프백',damageDetail410:'손잡이 파손'})};
   for(const [key,val] of Object.entries(vals))await p.locator('#'+key).fill(val);
   for(const select of await p.locator('#unifiedReportForm select:enabled').all())if(!await select.inputValue())await select.selectOption({index:1});
   await p.evaluate(()=>{incidentPhotos=[{path:'qa/fixture.png',name:'가상.png',mime:'image/png'}]});
   const submit=p.locator('#unifiedReportForm button[type=submit]');
   await submit.click();
   try{await p.waitForFunction(()=>!!window.qaSaved,null,{timeout:3000})}catch(e){
    console.error(dialogs,errors,await p.evaluate(()=>[...document.querySelectorAll('#unifiedReportForm :invalid')].map(e=>e.id)));throw e
   }
   const saved=await p.evaluate(()=>window.qaSaved),d=saved.reportDetails;
   assert.equal(saved.category,type);assert.equal(d.damageParty,'customer');assert.equal(d.customerCount,person?2:3);
   assert.ok(!JSON.stringify(saved).includes('가상 직원'));assert.match(saved.summary,person?/고객 2명/:/골프백 3개/);
   const html=await p.evaluate(i=>window.enlIncidentSummaryHtml(i),saved);assert.match(html,person?/2명/:/골프백 3개/);
   await general.check();assert.ok(await count.isHidden());
   if(person){assert.ok(await p.locator('#injuredName').isVisible());assert.ok(await p.locator('#injuredName').evaluate(e=>e.required))}
   await p.evaluate(()=>{window.qaSaved=null});await submit.click();await p.waitForFunction(()=>!!window.qaSaved);
   assert.equal(await p.evaluate(()=>window.qaSaved.reportDetails.damageParty),'general');
   assert.equal(await p.evaluate(()=>window.qaSaved.reportDetails.customerCount),null);
  }
  assert.deepEqual(errors,[]);console.log('PASS',engine.name(),width,role,'both forms, quantities, required fields, summary, switching');
 }finally{await browser.close()}
}
(async()=>{for(const config of [[chromium,1440,'safety'],[webkit,390,'field'],[chromium,320,'field'],[webkit,820,'safety']])await check(...config)})().catch(e=>{console.error(e);process.exitCode=1});
