'use strict';
// The single cause editor must never turn a narrative or corrective plan into a finding.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const dom=new JSDOM('<div id="modalRoot"></div>',{runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,doc=w.document,root=doc.querySelector('#modalRoot');
let role='safety',frame,confirmations=0;
const writes=[];
Object.assign(w,{structuredClone,data:{incidents:[]},currentUser:()=>({id:'qa',role,name:'QA'}),
 requestAnimationFrame:fn=>{frame=fn},confirm:()=>{confirmations++;return true},
 enlCommitOrNotify:async i=>{writes.push(i);return false}});
const cases=[
 ['접촉','카트가 시설물과 접촉'],['넘어짐','젖은 통행로에서 미끄러짐'],
 ['베임/찔림','예초기 날에 손가락 접촉'],['붕괴/전도','강풍에 안전망 지지대가 쓰러짐'],
 ['추락','사다리 위 작업 중 추락'],['타구','경기 진행 중 골프공에 맞음'],
 ['끼임','기계 회전체에 손이 끼임'],['기타',''],
 ['설비/시설 파손','좁은 구간에서 회전하다 뒷바퀴 파손'],['접촉','카트 후진 중 홀맵지주에 충돌'],
 ['부딪힘','운반 중 넘어져 휴대폰에 옆구리 부딪힘'],['넘어짐','노면에 물기는 없었고 이동 중 넘어짐'],
 ['넘어짐','호스에 발이 걸려 넘어짐'],['기타','</textarea><b>기타</b>']
];
const legacy='[사고 경위] 계단에서 발을 헛디뎌 넘어짐 [재발 방지 대책] 지게차 진입 금지';
const get=(el,sel)=>el.querySelector(sel);
const note=el=>get(el,'textarea'),pending=el=>get(el,'input[type=checkbox]');
const collect=el=>w.enlCollectCause({root:el});
async function run(){
 for(const file of ['incident-cause-model.js','incident-flow-v440.js'])w.eval(fs.readFileSync(file,'utf8'));
 for(const [eventType,incidentHow] of cases){
  const i={eventType,summary:legacy,reportDetails:{incidentHow},corrective:{rootCause:'과거 의견'}};
  const panel=w.enlCreateCauseEditor(i);
  root.replaceChildren(panel);
  assert.equal(panel.querySelectorAll('textarea').length,1);
  assert.equal(get(panel,'.wf440-context p').textContent,incidentHow||legacy);
  assert.equal(note(panel).value,'');
  assert.equal(pending(panel).checked,true);
  const draft=collect(panel);
  assert.equal(draft.causeAnalysisStatus,'investigating');
  for(const key of ['environmentCause','behaviorCause','causeAnalysisNote'])assert.ok(!draft[key]);
  pending(panel).click();
  assert.equal(collect(panel),null,'no empty confirmed cause');
  assert.ok(get(panel,'[role=alert]').textContent);
  assert.equal(panel.dataset.wf440Dirty,'1');
 }
 const old={environmentCause:'현장 기록',behaviorCause:'확인한 작업방법',causeAnalysisNote:'종합 의견',causeAnalysisStatus:'analyzed'};
 const panel=w.enlCreateCauseEditor({reportDetails:{...old}});
 root.replaceChildren(panel);
 assert.equal(note(panel).value,'현장 기록\n확인한 작업방법\n종합 의견');
 assert.equal(pending(panel).checked,false);
 pending(panel).click();
 assert.deepEqual({...collect(panel)},{...old,causeAnalysisStatus:'investigating'});
 note(panel).value='가'.repeat(4001);assert.equal(collect(panel),null);
 note(panel).value='가'.repeat(4000);assert.equal(collect(panel).causeAnalysisNote.length,4000);
 assert.equal(get(panel,'[role=alert]').textContent,'');
 const incident={id:'qa',status:'reported',reportDetails:{incidentHow:'작업 중 넘어짐'}};
 w.data.incidents=[incident];
 function open(){
  root.innerHTML='<div class="modal" data-incident-view="qa"><div class="modal-actions"></div></div>';
  frame();
 }
 for(role of ['field','manager','executive']){open();assert.ok(!get(root,'[data-wf440-cause]'))}
 role='safety';
 incident.recordMode='historical_transfer';open();assert.ok(!get(root,'[data-wf440-cause]'));
 delete incident.recordMode;open();
 const approve=get(root,'[data-wf440-final]'),save=get(root,'[data-wf440-cause-save]');
 pending(root).click();note(root).value='   ';save.click();approve.click();
 assert.equal(writes.length,0);assert.equal(confirmations,0);
 note(root).value='  현장 자료로 확인한 원인  ';
 note(root).dispatchEvent(new w.Event('input',{bubbles:true}));
 save.click();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(writes.length,1);assert.equal(writes[0].status,'reported');
 assert.match(get(root,'[data-wf440-cause-message]').textContent,/다시 시도/);
 assert.equal(note(root).value.trim(),'현장 자료로 확인한 원인');
 approve.click();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(confirmations,1);assert.equal(writes.length,2);assert.equal(writes[1].status,'approved');
 for(const item of writes)assert.deepEqual({...item.reportDetails},{...incident.reportDetails,environmentCause:'',behaviorCause:'',causeAnalysisNote:'현장 자료로 확인한 원인',causeAnalysisStatus:'analyzed'});
 assert.deepEqual(incident.reportDetails,{incidentHow:'작업 중 넘어짐'});
 console.log('PASS single cause editor, factual context only, investigation, legacy retention, roles, save and approval guards');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>w.close());
