// Synthetic incidents only. No API, credentials or production writes.
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const reverse={workAction:'1톤 봉고차 리프트로 예지물 창고에 예지물 버리러 가다가',incidentHow:'후진중 뒤를 보지 못하여 밴트랙 장비 세워두는곳의 기둥에 충돌함',damagedItem:'밴트랙 장비 보관소 기둥',place:'코스관리 장비동'};
const deck={workAction:'5갱 장비를 운행하여 7홀 돌다리 이동중',incidentHow:'앞데크를 올리지 않은 상태로 이동 중 돌다리 돌담과 충돌',place:'티인구역과 페어웨이 사이 돌다리',damagedItem:'7000D 5갱'};
const examples=[
 [reverse,['1톤 봉고차','예지물','장비 보관소 기둥','고시인성 조끼','수신호'],/리프트|타구/],
 [deck,['앞데크','5갱','돌다리','돌담','보안경','귀마개'],/타구|후진/],
 [{workAction:'카트 주행',incidentHow:'전진 중 경계석에 부딪힘'},['카트','경계석'],/후진/],
 [{workAction:'그린 작업',incidentHow:'계단에서 미끄러져 넘어짐',causeAnalysisNote:'바닥 결빙'},['제빙','난간','안전화'],/타구/],
 [{incidentHow:'코스 작업 중 골프공에 맞음'},['타구','대피'],/차량/],
 [{incidentHow:'전기톱 사용 중 무릎 베임'},['절단방지','체인브레이크'],/감전/],
 [{incidentHow:'예초기 작업 중 돌이 튀어 유리 파손'},['정강이','비산','보안면'],/후진/],
 [{incidentHow:'차량 리프트에 손 끼임'},['동력 차단','리프트','장갑 사용 금지'],/후진/],
 [{incidentHow:'운반 중 허리 삐끗'},['운반대차','중량'],/차량/],
 [{incidentHow:'사다리에서 떨어짐'},['3점 접촉','턱끈'],/경기/],
 [{incidentHow:'지게차 운행 중 적재물과 충돌'},['지게차','보행','시야'],/후진/],
 [{incidentHow:'장비동 통로에서 미끄러짐',causeAnalysisStatus:'investigating',causeAnalysisNote:'결빙 추정'},['밑창'],/제빙/],
 [{incidentHow:'<img src=x onerror=alert(1)> 원인 미상'},['위험요인'],/img|후진|안전화/]
];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
  const p=await browser.newPage();p.setDefaultTimeout(3000);
  await p.route('**/*',r=>r.abort());
  await p.setContent('<!doctype html><html lang="ko"><body><div id="modalRoot"><div class="modal"></div></div></body></html>');
  await p.evaluate(()=>{
    window.data={users:[],incidents:[]};window.currentUser=()=>({role:'safety'});
    window.openModal=html=>document.querySelector('.modal').innerHTML=html;
    window.enlCommitOrNotify=async row=>{window.saved=row;return false};
    window.ENLFormDrafts={bind:form=>{form.addEventListener('input',()=>window.edited=true)}};
  });
  for(const path of ['report-v410.js','workflow-prevention-v429.js'])await p.addScriptTag({path});
  await p.evaluate(()=>{window.enlIncidentSummaryHtml=window.enlCumulativeReportHtml=()=>''});
  const show=async(reportDetails,corrective={},role='safety')=>p.evaluate(({reportDetails,corrective,role})=>{
    const row={id:'one',siteId:'qa',status:'approved',reportDetails,corrective};
    window.data.incidents=[row];window.openUnifiedCorrectiveModal(row.id,{role,siteId:'qa'});
    return document.getElementById('prev429PlanDetail')?.value;
  },{reportDetails,corrective,role});
  for(const [fields,required,excluded] of examples){
    const body=await show(fields,{planDetail:''});
    assert.deepEqual(body.split('\n').map(s=>s.slice(0,3)),['1. ','2. ','3. ','4. ']);
    for(const part of [...required,'TBM'])assert.ok(body.includes(part),part+' — '+body);
    assert.doesNotMatch(body,excluded);
    if(process.env.QA_SHOW&&[reverse,deck].includes(fields))console.log(body);
  }
  const original={planDetail:'기존 계획',status:'planned',ownerName:'담당자',dueDate:'2027-01-05'};
  assert.equal(await show(reverse,original),'기존 계획');
  const detail=p.locator('#prev429PlanDetail'),compare=p.locator('.plan-compare');
  await detail.fill('임시저장 문구');await compare.locator('summary').click();
  p.once('dialog',d=>d.dismiss());await p.locator('[data-use-plan]').click();assert.equal(await detail.inputValue(),'임시저장 문구');
  p.once('dialog',d=>d.accept());await p.locator('[data-use-plan]').click();
  assert.match(await detail.inputValue(),/봉고차/);assert.ok(await compare.isHidden());
  assert.deepEqual(await p.evaluate(()=>data.incidents[0].corrective),original);
  assert.equal(await p.evaluate(()=>window.saved),undefined);
  await p.locator('#prev429PlanForm button[type=submit]').click();
  const saved=await p.evaluate(()=>window.saved.corrective);
  assert.deepEqual(saved,{...original,planDetail:await detail.inputValue()});
  assert.equal(await show(deck,{},'manager'),undefined);
  console.log('PASS '+examples.length+' incidents, 4 lines, compare/cancel, save, read-only');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
