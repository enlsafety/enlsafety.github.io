// Shared client and server rules. No defaults imply a completed field action.
(()=>{
 const kinds={initial:'최초',regular:'정기',event:'수시'};
 const rules={method:'목적·평가 방법·허용 기준',roles:'담당자와 책임자의 역할',when:'평가 시기',people:'근로자·근로자대표 참여 방법',share:'공지 및 결과 공유 방법',archive:'기록·보존 방법'};
 const groups=[
 {lead:'총괄 책임자',supervisor:'관리감독자',training:'수행자 교육 일자·대상·내용',expert:'설비·장비 전문가 또는 비해당 사유',rule:'적용 규정 또는 생략 근거',criteria:'허용 기준 및 판단 방법'},
 {notice:'사전 공지 일시',start:'실시 시작 일시',channel:'공지 대상·방법·증빙 위치',rep:'근로자대표 참여 요구',repInfo:'대표자·협의 내용 및 참여 기록'},
 {walk:'순회점검 방법',exception:'대체 사유 및 면담·설문 방법',workers:'실제 참여 근로자와 담당 작업',findings:'현장 점검 결과·아차사고·참여 의견',judgment:'위험성 판단 참여자와 의견',planPeople:'개선대책 수립 참여자와 의견'},
 {plan:'대책 수립 또는 평가 확정일',temporary:'잠정조치·추가 개선 이력',checked:'효과 확인일',checkers:'효과 확인 참여 근로자 및 확인 내용'},
 {share:'결과 공유 일시',audience:'공유 대상과 미전달자 후속 조치',proof:'공유 방법 및 증빙 위치',follow:'신규 채용·작업 변경 시 추가 공유 기록'},
 {reason:'수시평가 사유',trigger:'발생·변경 내용과 관련 작업',restart:'작업 시작·재개 예정 일시',full:'중대재해 후 전체 위험요인 재점검 결과',annual:'설비 노후·지식 변화·기존 대책 유효성 검토',incident:'연결 사고 번호',delay:'시기 미준수 사유 및 후속 조치'}
 ];
 const labels=Object.assign({},...groups);
 const names=['수행 체계','일정 공지','근로자 참여','작업별 위험성','개선·효과 확인','결과 공유','현장 제출','안전관리자 검토','사장 최종결재'];
 const issues=(c,kind,period,today=new Date(Date.now()+32400000).toISOString().slice(0,10))=>{
  const f=c.flow||{},out=Array(6).fill(''),active=c.rows.filter(r=>!r.excluded),fix=active.filter(r=>r.level==='상'||r.level==='중');
  const fail=(n,msg)=>{if(!out[n])out[n]=msg};
  const need=(n,...keys)=>keys.forEach(k=>{if(!f[k]?.trim())fail(n,labels[k]+' 항목을 입력해 주세요.')});
  need(0,'lead','supervisor','training','expert','rule','criteria');
  if(!c.target.trim()||!c.evaluator.trim())fail(0,'평가 대상과 평가자를 입력해 주세요.');
  if(kind==='initial'&&!c.openingDate)fail(0,'첫 작업일을 입력해 주세요.');
  if(kind==='regular')need(0,'annual');
  if(kind==='event'){
   need(0,'reason','trigger','restart');
   if(f.reason==='중대재해')need(2,'full');
  }
  need(1,'notice','start','channel','rep');
  if(f.rep==='요구 있음')need(1,'repInfo');
  if(!['요구 있음','요구 없음'].includes(f.rep))fail(1,'대표 참여 요구 여부를 확인해 주세요.');
  const day=v=>v?.slice(0,10)||'';
  if(f.notice>=f.start||day(f.notice)>today)fail(1,'실제 공지는 평가 시작보다 앞서야 합니다.');
  if(!c.assessmentDate||day(f.start)>c.assessmentDate||c.assessmentDate>today)fail(1,'평가일은 시작일 이후, 오늘까지로 지정해 주세요.');
  if(kind==='regular'&&!c.assessmentDate.startsWith(period+'-'))fail(1,period+'년 평가일을 입력해 주세요.');
  need(2,'walk','workers','findings','judgment');
  if(!['현장 순회점검','순회점검 및 면담·설문','특별 사정으로 대체'].includes(f.walk))fail(2,'참여 방법을 선택해 주세요.');
  if(f.walk==='특별 사정으로 대체')need(2,'exception');
  if(!active.length)fail(3,'한 가지 이상 작업을 평가하세요.');
  for(const r of c.rows){
   const id=r.section+' '+r.number+'번 ';
   if(r.excluded){if(!r.excludeReason.trim())fail(3,id+'제외 사유를 입력하세요.');continue}
   if(!r.level||!r.task.trim()||!r.hazard.trim())fail(3,id+'작업명, 위험요인, 등급을 확인하세요.');
   if(r.level==='하')continue;
   if(!r.measure.trim()||!r.owner.trim()||!r.dueDate)fail(3,id+'개선대책·담당자·기한을 지정하세요.');
   if(!r.doneDate||!r.actual?.trim()||r.residual!=='하')fail(4,id+'이행 결과와 완료일을 기록하고 허용 수준까지 개선하세요.');
   if(r.doneDate>today||r.doneDate>f.checked||r.doneDate<c.assessmentDate||r.doneDate<f.plan)fail(4,id+'평가일, 완료일, 효과 확인일 순서를 확인하세요.');
  }
  need(4,'plan');
  if(f.plan<c.assessmentDate||f.plan>today)fail(4,'평가일 이후 실제 대책 수립일을 입력하세요.');
  if(fix.length){
   need(4,'planPeople','checked','checkers');
   if(f.checked<f.plan||f.checked>today)fail(4,'대책 수립 후 효과 확인일을 입력하세요.');
  }
  const end=fix.length?f.checked:f.plan;
  if(kind==='initial'&&(end>c.openingDate||day(f.share)>c.openingDate)||kind==='event'&&(end>day(f.restart)||f.start>=f.restart||f.share>=f.restart))need(4,'delay');
  need(5,'share','audience','proof');
  if(day(f.share)<end||day(f.share)>today||f.share<f.start)fail(5,'개선 확인 후 실제 공유 일시를 기록하세요.');
  return out;
 };
 globalThis.enlRiskFlow={kinds,rules,groups,labels,names,issues};
})();
