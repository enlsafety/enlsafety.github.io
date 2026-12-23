'use strict';
const assert=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
const cases=Array.from({length:43},(_,n)=>{
  const category=n%2?'property':'person',customer=n<5;
  const reportDetails=category==='person'?{injuredName:n===0?'고객(검수)':n===2?'고객':'',job:n===4?'고객':'근로자',injuryDetail:'이동 중 넘어짐'}
    :{damagedItem:n===1?'고객카트':n===3?'고객 소유의 골프백':'작업 차량'};
  const day=new Date(Date.UTC(2026,9,1+n,2,0));
  return {id:'check'+n,category,siteId:n%3===0?'s02':'s01',eventType:category==='person'?'넘어짐':'접촉',
    reportDetails:{...reportDetails,incidentHow:customer?'이동 중 발생한 사고입니다.':'고객 카트를 피해 이동 중 발생했습니다. 고객 피해 없음.'},
    status:'approved',priority:'normal',_syncVersion:1,photos:[],occurredAt:day.toISOString(),updatedAt:new Date(Date.UTC(2026,11,21,-n)).toISOString()};
});
cases[0].occurredAt='2026-10-01';
cases[41].occurredDate=cases[41].occurredAt.slice(0,10);delete cases[41].occurredAt;
const desc=[...cases].reverse();
async function run(engine,width,role){
 const b=await engine.launch();
 try{
  const {p}=await tab(b,width,role,cases);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.waitForLoadState('networkidle');
  await p.evaluate(async()=>{
   await window.enlIncidentPullNow(false);document.querySelector('.platform-hub')?.remove();
   currentView='home';window.enlRenderApp(currentUser());
  });
  const tabFor=k=>p.locator('[data-overview-category="'+k+'"]'),list=p.locator('#overviewRecords411 [data-safety-inc]'),more=p.locator('.overview-more');
  const expect=async items=>assert.deepEqual(await list.evaluateAll(els=>els.map(e=>e.dataset.safetyInc)),items.map(i=>i.id));
  await list.first().waitFor();await p.evaluate(()=>document.fonts.ready);
  assert.match(await p.locator('[data-shell-view=home]').innerText(),/전체 사고목록/);
  assert.equal(await p.locator('.shell411-safety-home > :first-child #overviewRecords411').count(),1);
  const onlyList=async()=>{
   assert.equal(await p.locator('.shell411-safety-home > *').count(),1);
   assert.equal(await p.locator('#view :is(.shell411-stat,.site-overview,[data-safety-status],[data-safety-site])').count(),0);
   assert.equal(await p.locator('.incident-list411 > .overview-more:last-child').count(),1);
  };
  await onlyList();await expect(desc.slice(0,10));await noOverflow(p);
  assert.ok(await list.first().evaluate(el=>el.clientWidth>el.closest('.panel').clientWidth*.8&&el.clientHeight<270));
  assert.ok((await more.boundingBox()).y>(await list.last().boundingBox()).y);
  assert.equal(await p.locator('.overview-categories button').count(),5);
  if(process.env.SAVE_QA)await p.screenshot({path:'../overview-'+width+'.png'});
  for(const n of [20,30,40,43]){
   await more.click();await expect(desc.slice(0,n));
  }
  assert.ok(await more.isHidden());
  await tabFor('person').click();const people=desc.filter(i=>i.category==='person'&&+i.id.slice(5)>=5);
  await expect(people.slice(0,10));await more.click();await expect(people);assert.ok(await more.isHidden());
  await tabFor('property').click();const items=desc.filter(i=>i.category==='property'&&+i.id.slice(5)>=5);
  await expect(items.slice(0,10));await more.click();await expect(items);assert.ok(await more.isHidden());
  await tabFor('customer').click();await expect(desc.slice(-5));
  await p.locator('#overviewRecords411 .p-customer').first().waitFor();
  assert.equal(await p.locator('#overviewRecords411 .p-customer').count(),5);
  assert.equal(await p.locator('#overviewRecords411 :is(.p-person,.p-property)').count(),0);
  await onlyList();assert.ok(await more.isHidden());
  await tabFor('site').click();const select=p.locator('#overviewSite411');
  await select.selectOption('s02');await noOverflow(p);
  const site=desc.filter(i=>i.siteId==='s02');
  await expect(site.slice(0,10));await more.click();await expect(site);
  await onlyList();assert.ok(await more.isHidden());
  await select.selectOption('s03');await expect([]);assert.ok(await more.isHidden());
  await tabFor('all').click();await expect(desc.slice(0,10));await more.click();
  await p.evaluate(()=>{window.enlOpenIncidentReview=(id,write)=>window.qaDetail=[id,write]});
  await list.nth(13).click();assert.deepEqual(await p.evaluate(()=>window.qaDetail),[desc[13].id,role==='safety']);
  await onlyList();await noOverflow(p);
  if(role==='safety'){
   await p.locator('[data-shell-view=report]').click();
   await p.locator('[data-report-type=person]').waitFor();
   assert.deepEqual(await p.locator('[data-report-type]').evaluateAll(es=>es.map(e=>e.dataset.reportType)),['person','property']);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS',engine.name(),width,role,'date order, pages, exclusive customer, site, detail, list only');
 }finally{await b.close()}
}
(async()=>{for(const args of [[chromium,1440,'safety'],[webkit,390,'executive'],[chromium,320,'manager'],[webkit,820,'safety']])await run(...args)})().catch(e=>{console.error(e);process.exitCode=1});
