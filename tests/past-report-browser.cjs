'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {tab}=require('./field-entry-table-browser.cjs');
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [1365,390]){
   const {p,c}=await tab(browser,width,'safety');
   p.on('dialog',d=>d.accept());
   await p.waitForFunction(()=>data.incidents.some(i=>i.id==='sample-1'));
   await p.evaluate(()=>{window.enlCommitOrNotify=async record=>{window.qaSaved=structuredClone(record);return true;};});
   for(const category of ['person','property']){
    await p.locator('[data-shell-view="report"]').click();
    assert.equal(await p.locator('[data-hist449]').count(),0);
    await p.locator('button[data-report-type="'+category+'"]').click();
    await p.locator('#damageGeneral410').check();
    const leave=p.locator('#leaveEstimate');
    if(category==='person'){
     assert.equal(await leave.inputValue(),'');
     assert.equal(await leave.evaluate(el=>el.required&&el.validity.valueMissing),true);
     assert.deepEqual(await leave.locator('option').evaluateAll(opts=>opts.map(o=>o.value)),['','unknown','none','under3','3plus','fatal']);
     await leave.selectOption(width>700?'fatal':'unknown');
    }else assert.equal(await leave.count(),0);
    const toggle=p.locator('#pastReportMode');
    assert.equal(await toggle.isChecked(),false);
    await toggle.check();await p.locator('#pastReportDrafter').fill('가상 기안자');
    for(const label of ['담당 기안자','담당 안전관리자'])assert.equal(await p.getByText(label,{exact:true}).count(),1);
    const geometry=await p.evaluate(()=>{
     const rect=selector=>document.querySelector(selector).getBoundingClientRect();
     const draft=rect('#pastReportDrafter'),safety=rect('#pastReportSafety');
     const box=rect('#pastReportMode'),caption=rect('label:has(> #pastReportMode) > span');
     return {dx:safety.x-draft.x,dy:safety.y-draft.y,widthDelta:safety.width-draft.width,
       checkboxAligned:caption.left>=box.right&&Math.abs((caption.top+caption.bottom-box.top-box.bottom)/2)<2};
    });
    assert.ok(geometry.checkboxAligned,'checkbox sits beside its caption');
    if(width>700){assert.ok(geometry.dx>0);assert.ok(Math.abs(geometry.dy)<=1,'paired names share their top edge');}
    else{assert.ok(Math.abs(geometry.dx)<=1&&geometry.dy>0,'stacked names share their left edge');}
    assert.ok(Math.abs(geometry.widthDelta)<=1);
    await p.locator('#pastReportSafety').fill('가상 안전관리자');
    await toggle.uncheck();assert.equal(await p.locator('#pastReportSafety').isDisabled(),true);
    await toggle.check();
    await p.locator('#reportSite').selectOption('s01');
    await p.evaluate(()=>{incidentPhotos=[{path:'qa/fixture.png',name:'가상 현장.png',mime:'image/png'}];});
    const values={occurredDate410:'2026-01-15',occurredTime410:'13:20',incidentPlace410:'가상 현장',workAction410:'운전',incidentHow410:'접촉',immediateAction:'정지'};
    Object.assign(values,category==='property'?{damagedItem410:'시설',damageDetail410:'파손'}:{injuredName:'가상 작업자',injuryDetail410:'찰과상'});
    for(const [id,val] of Object.entries(values))await p.locator('#'+id).fill(val);
    for(const select of await p.locator('#unifiedReportForm select:enabled').all()){
     if(!await select.inputValue())await select.selectOption({index:1});
    }
    await p.locator('#unifiedReportForm button[type="submit"]').click();
    await p.waitForFunction(type=>window.qaSaved?.category===type,category,{timeout:4000});
    const saved=await p.evaluate(()=>window.qaSaved);
    assert.deepEqual(saved.pastReport,{drafterName:'가상 기안자',safetyManagerName:'가상 안전관리자'});
    if(category==='person'){
     const fatal=width>700;
     assert.equal(saved.leaveEstimate,fatal?'fatal':'unknown');assert.equal(saved.legalReview,fatal);
     const signals=await p.evaluate(i=>({
      approval:legalBadge({...i,status:'approved'}),resolved:legalBadge({...i,leaveEstimate:'none'}),
      legacy:enlReportLeaveOptions('longterm'),three:computeLegalReview('person','moderate','3plus'),
      shorter:computeLegalReview('person','moderate','under3'),property:legalBadge({...i,category:'property'})
     }),saved);
     assert.match(signals.approval,fatal?/법정 보고 검토 필요/:/휴업기간 확인 필요/);
     assert.equal(signals.resolved,'');assert.equal(signals.three,true);
     assert.equal(signals.shorter,false);assert.equal(signals.property,'');assert.match(signals.legacy,/value="longterm"/);
    }
    assert.equal(saved.status,'reported');assert.equal(saved.approvedAt,null);
    const html=await p.evaluate(i=>[enlExecutiveSummaryHtml(i),ENLApprovalSheet.render({...i,corrective:{status:"approved"}}),enlCumulativeReportHtml(i)],saved);
    for(const doc of [html[0],html[2]]){assert.match(doc,/담당 기안자/);assert.match(doc,/담당 안전관리자/);}
    for(const doc of html){assert.match(doc,/가상 기안자/);assert.match(doc,/가상 안전관리자/);}
   }
   await c.close();
  }
  const {p}=await tab(browser,1365,'field');
  await p.locator('[data-field-task="accident_report"]').click();
  await p.locator('button[data-report-type="person"]').click();
  assert.equal(await p.locator('#pastReportMode').count(),0);
  console.log('PASS standard person/property forms, recorded names in summary/approval/PDF, field permissions, desktop and mobile');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
