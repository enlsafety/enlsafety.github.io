'use strict';
const assert=require('node:assert/strict'),{tab,noOverflow}=require('./field-entry-table-browser.cjs'),{chromium,webkit}=require('playwright');
const fixtures=[
 ['person',{injuredName:'고객',medicalCost:100}],
 ['property',{damagedItem:'고객 카트',repairCost:200}],
 ['person',{damageParty:'customer',customerCount:2,medicalCost:300}],
 ['property',{damageParty:'customer',customerCount:3,damagedItem:'골프백',repairCost:400}],
 ['person',{damageParty:'general',job:'고객 안내',medicalCost:500}],
 ['property',{damageParty:'general',damagedItem:'고객 안내판',repairCost:600}]
].map(([category,reportDetails],n)=>({id:'damage-'+n,siteId:'s01',category,reportDetails,occurredAt:'2026-01-10',status:'reported',eventType:'검수',_syncVersion:1,photos:[]}));
async function check(engine,width,role){
 const b=await engine.launch();
 try{
  const {p}=await tab(b,width,role,fixtures),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.waitForLoadState('networkidle');
  const result=await p.evaluate(async()=>{
   await window.enlIncidentPullNow(false);
   document.querySelector('.platform-hub')?.remove();currentView='stats';window.enlRenderApp(currentUser());
   const s=window.ENLIncidentAnalysis.summarize(data.incidents,'2026');
   return [s.total,s.person,s.property,s.customer,s.personCost,s.propertyCost,s.customerCost,s.cost];
  });
  assert.deepEqual(result,[6,1,1,4,500,600,1000,2100]);
  await p.locator('#stats426Year').selectOption('2026');
  await p.locator('[data-sd450-map]').waitFor();
  await noOverflow(p);
  if(process.env.SAVE_QA)await p.screenshot({path:'../stats300-'+width+'.png'});
  assert.deepEqual(await p.locator('[data-stats-filter] b').allTextContents(),['6건','1건','1건','4건']);
  for(const [k,n] of [['person',1],['property',1],['customer',4]]){
   await p.locator('[data-stats-filter='+k+']').click();
   assert.equal(await p.locator('#stats426Drill [data-inc-id]').count(),n);
  }
  await p.locator('button[data-cost-category=customer]').first().click();
  assert.equal(await p.locator('[data-cost-drill] [data-inc-id]').count(),4);
  await p.locator('[data-shell-view=analysis]').click();await p.locator('.analysis-kpis').waitFor();
  assert.deepEqual((await p.locator('.analysis-kpis article strong').allTextContents()).slice(0,4).map(s=>parseInt(s)),[6,1,1,4]);
  await noOverflow(p);assert.deepEqual(errors,[]);console.log('PASS',engine.name(),role,width,'exclusive counts and costs, drilldowns and analysis');
 }finally{await b.close()}
}
(async()=>{for(const cfg of [[chromium,1440,'safety'],[webkit,390,'executive'],[chromium,320,'manager'],[webkit,820,'safety']])await check(...cfg)})().catch(e=>{console.error(e);process.exitCode=1});
