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
  const button=key=>p.locator('[data-prevention-stage="'+key+'"]');
  for(const [key,expected] of [
    ['plan_missing',['unplanned']],['action_progress',['in_progress','planned','rejected']],
    ['action_review',['returned','submitted']],['',all]
  ]){
    assert.equal(await button(key).locator('b').innerText(),expected.length+'건');
    await button(key).click();
    assert.deepEqual(await ids(),expected);
    assert.equal(await button(key).getAttribute('aria-pressed'),'true');
  }
  await button('action_progress').click();
  await site.selectOption('s02');
  assert.deepEqual(await ids(),['planned']);
  await p.evaluate(()=>renderShell(currentUser()));
  assert.equal(await button('action_progress').getAttribute('aria-pressed'),'true');
  assert.equal(await button('plan_missing').locator('b').innerText(),'0건');
  await button('plan_missing').click();
  assert.deepEqual(await ids(),[]);
  await button('').click();
  await site.selectOption('s01');
  assert.deepEqual(await ids(),['in_progress','unplanned','rejected']);
  await p.evaluate(()=>renderShell(currentUser()));
  assert.equal(await site.inputValue(),'s01');
  {
    const status=p.locator('#prev429Status');
    await status.selectOption('planned');
    assert.deepEqual(await ids(),[]);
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
  const dataset=structuredClone(rows);
  for(const i of dataset.filter(i=>i.executiveApproval?.state==='pending')){
    i.executiveApproval.history=[{round:1,recall:{name:'검수자',note:'이전 회수 사유'}}];
    Object.assign(i.corrective,{planDetail:'1. 통행로를 분리한다.\n2. 안내 표지를 설치한다.',
      actionDetail:'1. 보행 통로를 구획했다.\n2. 입구에 안내 표지를 설치했다.',actionCompletedDate:'2026-10-30',
      afterPhotos:[{name:'조치 사진.png',mime:'image/png',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII='}]});
  }
  if(role!=='safety')for(const i of dataset){
    if(i.corrective&&i.corrective.status!=='approved')i.corrective={status:i.corrective.status};
  }
  const {p,c}=await tab(browser,width,role,dataset);
  try{
    await p.waitForFunction(()=>data.incidents.some(i=>i.id==='historical'));
    await p.evaluate(()=>{currentView='home';renderShell(currentUser())});
    const nav=p.locator('.shell411-nav');
    const button=key=>nav.locator(key==='closed'?'[data-lifecycle-closed]':'[data-shell-view="'+key+'"]');
    assert.deepEqual(await nav.locator('button').evaluateAll(nodes=>nodes.map(n=>n.firstChild.textContent).filter(t=>['승인 전 사고','재발방지계획 및 조치','결재 대기','종결'].includes(t))),['승인 전 사고','재발방지계획 및 조치','결재 대기','종결']);
    assert.equal(await button('approval-wait').evaluate(n=>n.nextElementSibling.hasAttribute('data-lifecycle-closed')),true);
    for(const [key,expected] of Object.entries(queues)){
      await button(key).click();
      const sel=key==='closed'?'[data-lifecycle-open]':key==='actions'?'[data-prev-card]':'[data-inc-id]';
      const items=p.locator('#view '+sel);
      await items.first().waitFor({state:'attached'});
      assert.deepEqual((await items.evaluateAll(ns=>ns.map(n=>n.dataset.incId||n.dataset.prevCard||n.dataset.lifecycleOpen))).sort(),[...expected].sort(),role+' '+key);
      if(key==='actions'){
        await checkPreventionFilter(p,items,role);
        assert.equal(await items.locator('.task-chip').count(),3);
        const plan=items.filter({has:p.locator('[data-prev-open="planned"]')});
        assert.equal(await plan.locator('.prev429-plan span').innerText(),role==='safety'?'검수 계획':'열람 제한');
        assert.ok(await plan.locator('.prev429-flow span:nth-child(2).done').count());
      }
      await noOverflow(p);
      if(key==='actions'||key==='approval-wait'){
        await (key==='actions'?p.locator('[data-prev-open="unplanned"]'):items.first()).click();
        const modal=p.locator('#modalRoot .modal');await modal.waitFor();
        if(role!=='safety')assert.equal(await modal.locator('#prev429PlanForm, #prev429ReviewForm').count(),0);
        if(key==='approval-wait'){
          await modal.locator('[data-executive-record]').waitFor();
          const summary=modal.locator('[data-incident-summary]').first();
          const plan=summary.locator('[data-approval-followup="plan"]'),result=summary.locator('[data-approval-followup="result"]');
          const recordId=await modal.getAttribute('data-incident-view');
          const saved=dataset.find(i=>i.id===recordId);
          assert.equal(await plan.locator('.approval-followup-text').innerText(),saved.corrective.planDetail);
          assert.equal(await result.locator('.approval-followup-text').innerText(),saved.corrective.actionDetail);
          assert.equal(await result.locator('[data-report-files="action"]').count(),1);
          assert.equal(await summary.locator('[data-report-files="action"]').count(),1);
          assert.doesNotMatch(await summary.locator(':scope > table').innerText(),/통행로를 분리|보행 통로를 구획/);
          assert.ok(await result.evaluate(el=>el.previousElementSibling.dataset.approvalFollowup==='plan'));
          const footer=modal.locator('[data-approval-decisions]');
          if(role==='executive'){
            assert.equal(await footer.getByRole('button',{name:'사장 최종결재'}).count(),1);
            await p.waitForFunction(()=>{
              const footer=document.querySelector('#modalRoot [data-approval-decisions]');
              return footer&&footer===footer.parentElement.lastElementChild&&footer.getBoundingClientRect().top>=footer.parentElement.querySelector('[data-approval-followup="result"]').getBoundingClientRect().bottom-1;
            });
          }else assert.equal(await footer.count(),0);
          assert.doesNotMatch(await modal.innerText(),/결재 회수 이력|이전 회수 사유/);
        }
        if(key==='approval-wait'&&role==='safety'){
          await modal.getByText('결재 회수',{exact:true}).click();
          const form=modal.locator('[data-approval-recall]');
          await form.getByLabel('회수 사유').fill('결재선 재확인');
          await p.evaluate(()=>{window.originalRecallApi=window.enlIncidentApi;window.enlIncidentApi=async b=>{
            if(b.action!=='approval_recall')return window.originalRecallApi(b);
            window.recallRequest=b;throw new Error('enl_sync_conflict_version');
          }});
          p.once('dialog',d=>d.accept());
          await form.getByRole('button',{name:'결재 회수하기'}).click();
          await form.getByRole('status').getByText(/결재 단계가 변경/).waitFor();
          assert.equal(await p.evaluate(()=>window.recallRequest.note),'결재선 재확인');
          await p.evaluate(()=>{window.enlIncidentApi=window.originalRecallApi});
        }else assert.equal(await modal.locator('[data-approval-recall]').count(),0);
        await modal.locator('[data-close],button.x').first().click();
      }
    }
    if(role==='safety'){
      for(const [key,status,corrective,state] of [
        ['actions','approved',null,null],['approval-wait','approved','approved','pending'],
        ['actions','approved','submitted','rejected'],['approval-wait','approved','approved','pending'],
        ['closed','closed','approved','approved']
      ]){
        const transition={status,corrective:corrective?{status:corrective,planDetail:'검수 계획'}:null,
          executiveApproval:state?{state,roster:[{id:'sample-executive',position:'사장'}],signatures:[]}:null};
        Object.assign(dataset.find(i=>i.id==='reported'),transition);
        await p.evaluate(transition=>{
          Object.assign(data.incidents.find(i=>i.id==='reported'),transition);
          renderShell(currentUser());
        },transition);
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
  try{for(const [role,width] of [['safety',1365],['safety',390],['manager',390],['executive',1365],['executive',820],['executive',390]])await check(browser,role,width)}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
