'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {tab,cases,noOverflow}=require('./field-entry-table-browser.cjs');

const queues={
  incidents:['reported','supplement','supplement_submitted'],
  actions:['unplanned','planned','in_progress','submitted','rejected','returned'],
  'approval-wait':['parallel','president'],
  closed:['closed','historical']
};
function sample(id,status,correction,state,extra={}){
  return {...cases[0],id,status,corrective:correction?{status:correction,planDetail:'검수 계획'}:null,
    executiveApproval:state?{state,stage:id,roster:[{id:'sample-executive',position:'사장'}],signatures:[]}:null,...extra};
}
const rows=[
  ...queues.incidents.map(id=>sample(id,id)), sample('unplanned','approved'),
  ...['planned','in_progress','submitted','rejected'].map(id=>sample(id,'approved',id)),
  sample('returned','approved','submitted','rejected'),
  ...queues['approval-wait'].map(id=>sample(id,'approved','approved','pending')),
  sample('closed','closed','approved','approved'),
  sample('historical','closed',null,null,{historicalImport:{enabled:true,erpApproved:true,workflowExempt:true,transferState:'closed'}}),
  sample('void','approved','planned',null,{bulkInvalidation:{active:true}})
];
const actionDates={
  unplanned:['s01','2026-10-10'],planned:['s02','2026-10-22T23:30:00+09:00'],
  in_progress:['s01','2026-10-23T01:00:00+09:00'],submitted:['s02','2026-10-23'],
  rejected:['s01',null],returned:['legacy-site',null]
};
for(const row of rows){
  if(!actionDates[row.id])continue;
  [row.siteId,row.occurredAt]=actionDates[row.id];
  if(row.id==='returned')row.occurredDate='2026-10-25';
}
async function checkPreventionFilter(p,items,role){
  const site=p.getByRole('combobox',{name:'사업장',exact:true});
  const ids=()=>items.evaluateAll(ns=>ns.map(n=>n.dataset.prevCard||n.dataset.incId));
  const all=['returned','in_progress','submitted','planned','unplanned','rejected'];
  assert.equal(await site.inputValue(),'');
  assert.deepEqual(await ids(),all);
  await site.selectOption('s01');
  assert.deepEqual(await ids(),['in_progress','unplanned','rejected']);
  await p.evaluate(()=>renderShell(currentUser()));
  assert.equal(await site.inputValue(),'s01');
  if(role==='safety'){
    const status=p.locator('#prev429Status');
    await status.selectOption('in_progress');
    assert.deepEqual(await ids(),['in_progress']);
    await status.selectOption('');
  }
  await site.selectOption('s02');
  assert.deepEqual(await ids(),['submitted','planned']);
  const emptySite=await site.locator('option').evaluateAll(options=>options.map(o=>o.value).find(id=>id&&!['s01','s02','legacy-site'].includes(id)));
  assert.ok(emptySite,'directory includes sites without prevention records');
  await site.selectOption(emptySite);
  assert.deepEqual(await ids(),[]);
  await site.selectOption('legacy-site');
  assert.deepEqual(await ids(),['returned']);
  await site.selectOption('');
  assert.deepEqual(await ids(),all);
}
async function check(browser,role,width){
  const {p,c}=await tab(browser,width,role,rows);
  try{
    await p.waitForFunction(()=>data.incidents.some(i=>i.id==='historical'));
    await p.evaluate(()=>{currentView='home';renderShell(currentUser())});
    const nav=p.locator('.shell411-nav');
    const button=key=>nav.locator(key==='closed'?'[data-lifecycle-closed]':'[data-shell-view="'+key+'"]');
    assert.deepEqual(await nav.locator('button').evaluateAll(nodes=>nodes.map(n=>n.firstChild.textContent).filter(t=>['승인 전 사고','재발방지계획 및 조치','결재 대기','종결'].includes(t))),['승인 전 사고','재발방지계획 및 조치','결재 대기','종결']);
    assert.equal(await button('approval-wait').evaluate(n=>n.nextElementSibling.hasAttribute('data-lifecycle-closed')),true);
    for(const [key,expected] of Object.entries(queues)){
      await button(key).click();
      const sel=key==='closed'?'[data-lifecycle-open]':role==='safety'&&key==='actions'?'[data-prev-card]':'[data-inc-id]';
      const items=p.locator('#view '+sel);
      await items.first().waitFor({state:'attached'});
      assert.deepEqual((await items.evaluateAll(ns=>ns.map(n=>n.dataset.incId||n.dataset.prevCard||n.dataset.lifecycleOpen))).sort(),[...expected].sort(),role+' '+key);
      if(key==='actions')await checkPreventionFilter(p,items,role);
      await noOverflow(p);
      if(key==='actions'||key==='approval-wait'){
        await (key==='actions'&&role==='safety'?p.locator('[data-prev-open="unplanned"]'):items.first()).click();
        const modal=p.locator('#modalRoot .modal');await modal.waitFor();
        if(role==='manager')assert.equal(await modal.locator('#prev429PlanForm, #prev429ReviewForm').count(),0);
        await modal.locator('[data-close],button.x').first().click();
      }
    }
    if(role==='safety'){
      for(const [key,status,corrective,state] of [
        ['actions','approved',null,null],['approval-wait','approved','approved','pending'],
        ['actions','approved','submitted','rejected'],['approval-wait','approved','approved','pending'],
        ['closed','closed','approved','approved']
      ]){
        await p.evaluate(({status,corrective,state})=>{
          const record=data.incidents.find(i=>i.id==='reported');
          Object.assign(record,{status,corrective:corrective?{status:corrective,planDetail:'검수 계획'}:null,
            executiveApproval:state?{state,roster:[{id:'sample-executive',position:'사장'}],signatures:[]}:null});
          renderShell(currentUser());
        },{status,corrective,state});
        for(const stage of Object.keys(queues)){
          await button(stage).click();
          const matches=p.locator('#view [data-inc-id="reported"],#view [data-prev-card="reported"],#view [data-lifecycle-open="reported"]');
          assert.equal(await matches.count(),Number(key===stage),key+' transition '+stage);
        }
      }
    }
    console.log('PASS',role,width,'menu order, membership, detail and viewport');
  }finally{await c.close()}
}
(async()=>{const browser=await chromium.launch(process.env.CHROME_EXE?{executablePath:process.env.CHROME_EXE}:{});
  try{for(const [role,width] of [['safety',1365],['manager',390],['executive',820]])await check(browser,role,width)}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
