'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
require('../signature-model.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
  for(const [width,style] of [[390,2],[1440,0],[320,3],[820,3],[1440,4]]){
   const {c,p}=await tab(browser,width,'safety');
   const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5000);
   const result=await p.evaluate(()=>{
    const empty=enlCreateCauseEditor({reportDetails:{incidentHow:'검수용 경위'}});
    const saved=enlCreateCauseEditor({reportDetails:{environmentCause:'첫째',behaviorCause:'둘째',causeAnalysisNote:'셋째',causeAnalysisStatus:'analyzed'}});
    const note=saved.querySelector('textarea'),prior=note.value,before=enlCollectCause({root:saved});
    note.value='분석 완료';
    return [empty.querySelectorAll('textarea').length,empty.querySelector('textarea').value,prior,before.environmentCause,enlCollectCause({root:saved})];
   });
   assert.deepEqual(result,[1,'','첫째\n둘째\n셋째','첫째',{environmentCause:'',behaviorCause:'',causeAnalysisNote:'분석 완료',causeAnalysisStatus:'analyzed'}]);
   const person='홍태영',calls=[];
   await p.route('**/functions/v1/enl-incident-sync-v411',r=>{
    const b=r.request().postDataJSON();calls.push(b);
    return r.fulfill({json:b.action==='signature_access'?{ok:true,grant:'qa',stage:'executive',site:'검수',person,terms:'QA',termsId:'QA',document:{fields:[['사고 경위','검수용']],files:[]}}:{ok:true}});
   });
   if(width===1440)await p.evaluate(()=>{void window.enlPasswordSign('qa',{})});
   else await p.goto('http://ui.localhost/incident-sign.html#'+('a'.repeat(36)));
   await p.fill('.enl-sign-box input[name=pw]','qa-password');await p.click('.enl-sign-box form button');
   await p.click('.enl-pen-tabs button:nth-child(2)');
   if(process.env.SAVE_QA&&width===390)await p.locator('.enl-pen').screenshot({path:'../styles.png'});
   await noOverflow(p);
   assert.equal(await p.locator('.enl-pen-options button').count(),4);
   assert.ok(await p.locator('.sig-submit').isDisabled());
   await p.click('[data-style="2"]');await p.selectOption('.sig-action select','reject');
   assert.ok(await p.locator('.sig-submit').isDisabled());
   await p.selectOption('.sig-action select','approve');
   if(style){
    await p.click('.enl-pen-tabs button:nth-child(2)');await p.click('[data-style="'+style+'"]');
   }else{
    const pad=p.locator('.sig-canvas');await pad.scrollIntoViewIfNeeded();const {x,y}=await pad.boundingBox();
    await p.mouse.move(x+30,y+30);await p.mouse.down();await p.mouse.move(x+188,y+52,{steps:12});await p.mouse.up();
   }
   await p.check('.sig-check input');await p.click('.sig-submit');await p.waitForSelector('[data-finish]');
   const b=calls.find(x=>x.action==='signature_submit');assert.equal(b.signatureStyle,[0,0,2,1,4][style]);
   assert.ok(ENLSignature.matches(person,b.signatureStyle,b.ink));assert.deepEqual(errors,[]);
   await c.close();console.log('PASS incident approval and cause',width,style);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
