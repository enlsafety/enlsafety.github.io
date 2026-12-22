/* Evaluation editor: server-authorized records, explicit saves and immutable revisions. */
(()=>{
 'use strict';
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 const btn=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;};
 const caption={initial:'최초 위험성평가',regular:'정기 위험성평가',event:'수시 위험성평가'};
 const errorText={record_changed:'다른 사용자가 먼저 저장했습니다. 입력 내용은 남아 있습니다. 최신 저장본을 확인한 뒤 다시 작성해 주세요.',folder_changed:'사업장 폴더가 변경됐습니다. 입력 내용을 확인하고 목록에서 다시 열어 주세요.',invalid_record:'평가일, 평가자, 위험성 등급과 제외 사유를 확인해 주세요. 상 또는 중 항목은 개선대책, 담당자와 조치기한이 필요합니다.',invalid_photo:'사진을 처리하지 못했습니다. 사진을 다시 선택해 주세요.'};
  async function preparePhoto(file){
   if(file.type==='application/pdf'||/\.pdf$/i.test(file.name))throw Error('photo_only');
   if(file.size>25000000)throw Error('too_large');
   const url=URL.createObjectURL(file);let img;
   try{img=await new Promise((resolve,reject)=>{const image=new Image(),timer=setTimeout(()=>reject(Error('timeout')),20000);image.onload=()=>{clearTimeout(timer);resolve(image);};image.onerror=()=>{clearTimeout(timer);reject(Error('decode'));};image.src=url;});}
   finally{URL.revokeObjectURL(url);}
   const canvas=el('canvas'),scale=Math.min(1,1400/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   let blob;for(const quality of [.85,.7,.55,.4]){blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));if(blob&&blob.size<=350000)break;}
   if(!blob||blob.size>350000)throw Error('too_large');const buffer=await blob.arrayBuffer(),digest=await crypto.subtle.digest('SHA-256',buffer);
   const id=[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join('');
   const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob);});
   return {id,mime:'image/jpeg',base64:data.split(',')[1]};
  }
 window.enlPrepareDocumentPhoto=preparePhoto;
 let templateFlight;
 function loadTemplates(){
  if(window.ENLRiskPaperTemplates)return Promise.resolve();
  if(!templateFlight)templateFlight=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='risk-paper-templates.js?v=4813-r144';
    script.onload=()=>resolve();script.onerror=()=>{script.remove();templateFlight=null;reject(Error('template_unavailable'));};
    document.head.append(script);
  });
  return templateFlight;
 }
 function mount(host,config,api){
  const {site,kind,period,templateId,user,onBack,isCurrent}=config;
  let dirty=false,busy=false,alive=true,token=0,documentData,content,revision=0,latest=0,photos=new Map(),history=[],template;
  const F=window.enlRiskFlow,E=window.enlDocumentEvidence;
  let editor,note,summary,sectionSelect,rowsHost,tab='',step=0,flow,details,seq,phase,signBox,issueList;
  const visits=[],versions=[];
  const staff=['field','safety'].includes(user.role);
  const fixes=()=>content.rows.filter(r=>!r.excluded&&['상','중'].includes(r.level));
  const errors=()=>F.issues(content,kind,period);
  const phaseName=()=>config.phases?.[phase]||({draft:'작성 중',review:'안전관리자 검토 대기',chief:'현장소장 확인 대기',president:'사장 최종결재 대기',final:'평가 완료'})[phase];
  const writable=()=>staff&&revision===latest&&phase==='draft';
  const changed=()=>{dirty=true;note.textContent='저장하지 않은 변경사항이 있습니다.';updateSummary();progress();};
  const canLeave=()=>!busy&&(!dirty||confirm('저장하지 않은 위험성평가 변경사항이 있습니다. 화면을 이동할까요?'));
  const beforeUnload=e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}};
  window.addEventListener('beforeunload',beforeUnload);
  const destroy=()=>{alive=false;token++;window.removeEventListener('beforeunload',beforeUnload);document.getElementById('risk-print-page')?.remove();};
  const current=()=>alive&&isCurrent();
  function field(label,obj,key,type='text',max=2000){
   const box=el('label',label),control=el(type==='textarea'?'textarea':'input');
   if(type!=='textarea')control.type=type;else control.rows=3;
   control.value=obj[key]??'';control.disabled=!writable();control.dataset.riskField=key;
   if(type!=='date')control.maxLength=max;
   control.oninput=()=>{obj[key]=control.value;changed();};box.append(control);return box;
  }
  function updateSummary(){
   if(!summary||!content)return;
   const applicable=content.rows.filter(r=>!r.excluded),rated=applicable.filter(r=>r.level);
   summary.textContent='전체 '+content.rows.length+'개 / 평가 '+rated.length+'개 / 미평가 '+(applicable.length-rated.length)+'개 / 제외 '+(content.rows.length-applicable.length)+'개';
  }
  async function save(state){
   if(busy||!writable())return;
   if(state==='submit'){
    const issue=errors().find(Boolean);if(issue){note.textContent=issue;note.scrollIntoView({block:'nearest'});return;}
    if(!confirm('실제 공지·참여·조치·공유 내용을 확인하고 결재를 요청할까요?'))return;
   }
   busy=true;editor.inert=true;const end=window.ENLProcessing?.begin();
   try{
    const used=new Set(content.improvements.flatMap(r=>[r.beforePhoto,r.afterPhoto]).filter(Boolean));
    const result=await api({action:'platform_risk_save',siteId:site.site_id,kind,period,templateId,revision,folderRevision:documentData.site.folder_revision,state,content,photos:[...photos.values()].filter(p=>p.fresh&&used.has(p.id)).map(({id,mime,base64})=>({id,mime,base64}))},60000);
    config.onSaved?.();dirty=false;revision=latest=result.revision;for(const p of photos.values())p.fresh=false;
    if(current())await load(undefined,'저장했습니다.',state==='draft'?step:6);
   }catch(e){if(current())note.textContent=errorText[e.message]||'저장하지 못했습니다. 입력 내용은 남아 있습니다. 연결을 확인하고 다시 저장해 주세요.';}
   finally{busy=false;if(editor)editor.inert=false;end?.();}
  }
  async function load(selectedRevision,success='',dest){
   const seq=++token;
   const loading=el('p','평가서를 불러오는 중입니다.','org-status');host.replaceChildren(loading);
   try{
    const [result]=await Promise.all([api({action:'platform_risk_open',siteId:site.site_id,kind,period,templateId,...(selectedRevision===undefined?{}:{revision:selectedRevision})})]);
    if(!current()||seq!==token)return;
    documentData=result;content=structuredClone(result.document.content);revision=result.document.revision;latest=result.latestRevision;history=result.history;template=result.template;photos=new Map((result.photos||[]).map(p=>[p.id,p]));dirty=false;
    phase=content.phase||(result.document.state==='completed'?'final':'draft');
    flow=content.flow??={};
    if(!revision&&config.incident){flow.incident=config.incident.id;flow.trigger=String(config.incident.day||'').slice(0,10)+' '+(config.incident.event||'사고');}
    if(dest===undefined)visits.length=0;
    step=dest??(phase==='draft'?Math.min(6,errors().findIndex(Boolean)<0?6:errors().findIndex(Boolean)):6);
    draw();if(success)note.textContent=success;
   }catch(e){if(current()&&seq===token)host.replaceChildren(el('p','평가서를 불러오지 못했습니다.','org-status'),btn('다시 불러오기',()=>load(selectedRevision)),btn('평가서 목록',()=>{if(canLeave())onBack();}));}
  }
  function finalSheets(){
   return window.ENLRiskPaperTemplates[templateId].sheets.filter(sheet=>!sheet.improvement||
    Object.values(content.improvements[Number(sheet.id.slice(-2))-1]).some(v=>v?.trim()));
  }
  function paper(sheet){return window.enlRiskPaper(sheet,{content,site:{site_name:content.siteName||site.site_name},kind,photoControl});}
  function drawRows(){
   tab=sectionSelect.value;rowsHost.replaceChildren();
   drawAdditionalRows();
  }
  function scopePicker(){
   const box=el('details',null,'rf-box'),choices=[],reason=el('textarea'),msg=el('p','','risk-message');
   reason.setAttribute('aria-label','수시평가 범위 외 사유');reason.placeholder='제외할 작업에 이번 변경이 영향을 주지 않는 이유';reason.maxLength=1000;
   box.append(el('summary','수시평가 대상 작업 선택'),el('p','변경·사고와 관련이 있는 작업을 선택하세요. 이미 평가한 작업은 유지됩니다. 선택하지 않은 미평가 작업에만 제외 사유를 적용합니다.'));
   const list=el('div',null,'rf-scope');
   for(const row of content.rows){
    if(row.excluded||row.level)continue;
    const label=el('label',row.section+' · '+row.number+'. '+row.task),c=el('input');
    c.type='checkbox';label.prepend(c);list.append(label);choices.push({row,c});
   }
   box.append(list,reason,msg,btn('대상 범위 적용',()=>{
    const outside=choices.filter(x=>!x.c.checked&&!x.row.excluded&&!x.row.level);
    if(!choices.some(x=>x.c.checked&&!x.row.excluded)&&!content.rows.some(x=>x.level&&!x.excluded)){msg.textContent='이번 평가 대상 작업을 선택하세요.';return}
    if(!outside.length||!reason.value.trim()){msg.textContent='제외 작업과 사유를 확인하세요.';return}
    if(!confirm(outside.length+'개 작업을 이번 수시평가 범위에서 제외할까요?'))return;
    for(const {row} of outside){row.excluded=true;row.excludeReason=reason.value.trim()}
    tab=content.rows.find(x=>!x.excluded)?.section;changed();page();
   }));
   return box;
  }
  function drawAdditionalRows(){

   for(const row of content.rows.filter(r=>r.section===tab)){
    const card=el('article',null,'risk-row');card.dataset.riskRow=row.id;card.dataset.level=row.level;card.classList.toggle('risk-excluded',row.excluded);
    const head=el('div',null,'risk-row-head');head.append(el('strong',row.number+'. '+(row.task||'추가 작업')));
    const excluded=el('label',null,'risk-exclude'),checkbox=el('input');checkbox.type='checkbox';checkbox.checked=row.excluded;checkbox.disabled=!writable();checkbox.setAttribute('aria-label',row.number+'번 평가 제외');
    checkbox.onchange=()=>{row.excluded=checkbox.checked;changed();drawRows();};excluded.append(checkbox,document.createTextNode(kind==='event'?'평가 범위 제외':'해당 작업 없음'));head.append(excluded);card.append(head);
    const grid=el('div',null,'risk-fields');if(row.id.startsWith('custom-'))grid.append(field('공정',row,'process'));else head.append(el('small',row.process));grid.append(field('세부 작업',row,'task'),field('유해위험요인',row,'hazard','textarea'));
    if(row.excluded)grid.append(field('제외 사유',row,'excludeReason','textarea'));
    else{
     const levelLabel=el('label','위험성 수준'),level=el('select');level.dataset.riskField='level';
     for(const [v,t] of [['','선택해 주세요'],['상','상 — 즉시 개선'],['중','중 — 개선 필요'],['하','하 — 현행 유지']])level.add(new Option(t,v));
     level.value=row.level;level.disabled=!writable();level.onchange=()=>{row.level=level.value;card.dataset.level=row.level;changed();};levelLabel.append(level);
     grid.append(levelLabel,field('개선대책',row,'measure','textarea'),field('담당자',row,'owner'),field('조치기한',row,'dueDate','date'));
    }
    card.append(grid);
    if(writable()&&row.id.startsWith('custom-'))card.append(btn('추가 작업 삭제',()=>{if(confirm('이 추가 작업을 삭제할까요?')){content.rows=content.rows.filter(r=>r!==row);changed();drawRows();}},'risk-remove'));
    rowsHost.append(card);
   }
  }
  function pick(label,obj,key,values,refresh=false){
   const l=el('label',label),input=el('select');input.add(new Option('선택하세요',''));
   for(const v of values)input.add(new Option(v,v));
   input.dataset.riskField=key;input.disabled=!writable();input.value=obj[key]||'';
   input.onchange=()=>{obj[key]=input.value;changed();if(refresh)page()};l.append(input);return l;
  }
  const controls={rep:['요구 없음','요구 있음'],walk:['현장 순회점검','순회점검 및 면담·설문','특별 사정으로 대체'],reason:['산업재해','중대재해','중대산업사고','시설 변경','신규 장비','원재료·화학물질 변경','정비·보수','작업방법 변경','아차사고','기타']};
  const help=[
   '실제 수행자와 교육 내역을 입력하세요. 장비 평가에는 해당 분야 전문가가 참여합니다.',
   '평가를 시작하기 전에 일정을 알리고 실제 안내한 방법과 시각을 남기세요.',
   '실제 작업자가 참여한 순회점검과 판단 내용을 기록하세요. 확인된 아차사고도 포함하세요.',
   '작업별로 현장을 확인해 등급을 선택하세요. 상·중은 개선 대상입니다. 법정 기준을 충족하고 위험을 허용할 수 있을 때만 하를 선택하세요.',
   '제거·대체, 공학적 조치, 관리적 조치, 보호구 순으로 검토하세요. 허용 수준까지 추가 개선하고 작업자와 함께 확인하세요.',
   '위험요인, 등급, 대책과 실제 결과를 전달하세요. 신규·변경 작업자는 작업 전까지 추가로 공유하세요.',
   '입력 내용과 근거를 검토하세요. 최종결재가 끝나면 고정된 평가표를 확인하고 출력할 수 있습니다.'
  ];
  const actionNames={submit:'현장 제출',chief:'현장소장 확인',approve:'승인',return:'반려',reopen:'정정 시작'};
  const request=(action,params={})=>api({action:'platform_risk_'+action,siteId:site.site_id,kind,period,templateId,revision,folderRevision:documentData.site.folder_revision,...params},60000);
  function progress(){
   if(!seq)return;
   issueList=errors();
   const first=issueList.findIndex(Boolean);
   const done=phase==='final'?9:phase==='president'?8:phase==='review'?7:phase==='chief'?6:first<0?6:first;
   seq.show(done);
   editor.querySelector('.org-chart-field-goal').textContent=phase==='draft'?(dirty?'저장 전 입력 기준':'저장본 기준')+' · '+done+' / 9단계':phaseName();
   E.guide(editor,seq.guidance,null,phase==='draft'?(issueList[first]||'제출 전 내용을 확인하세요.'):phaseName());
   editor.querySelectorAll('[data-rf-step]').forEach((b,n)=>{
    const selected=step===6?Math.min(8,Math.max(6,done)):step,ready=n<6?!issueList[n]:n<done;
    b.setAttribute('aria-pressed',String(selected===n));b.classList.toggle('ready',ready);
    b.lastElementChild.textContent=ready?(n<6?'입력 완료':'완료'):selected===n?'현재 단계':n<6?'입력 필요':'대기';
   });
  }
  function go(n,remember=true){
   if(busy)return;
   const next=Math.max(0,Math.min(6,n));
   if(remember&&next!==step){
    visits.push(step);if(visits.length>100)visits.shift();
   }
   step=next;page();details.scrollIntoView?.({block:'start'});
  }
  function backStep(){
   if(busy)return true;
   const output=details.querySelector('.rf-output');
   if(output?.childElementCount){output.replaceChildren();details.scrollIntoView?.({block:'start'});return true}
   if(!visits.length&&versions.length){
    if(canLeave()){const previous=versions.pop();load(previous.revision,'',previous.step)}
    return true;
   }
   if(!visits.length)return false;
   go(visits.pop(),false);return true;
  }
  function draw(){
   editor=el('section',null,'org-chart-view risk-editor');note=el('p','','risk-message');note.setAttribute('role','status');
   const header=el('div',null,'org-chart-header'),tools=el('section',null,'org-actions org-workflow');
   const head=el('div',null,'org-head'),title=el('div');title.append(el('h3',site.site_name+' / '+caption[kind]),el('p',(kind==='regular'?period+'년 · ':'')+template.name+' · '+phaseName()+(revision?' · '+revision+'차 저장본':' · 저장 전'),'risk-state'));
   head.append(title,btn('목록으로',()=>{if(canLeave())onBack()},'org-back'));header.append(head);
   if(history.length){
    const select=el('select');select.dataset.riskHistory='';select.setAttribute('aria-label','저장 이력');
    for(const h of history)select.add(new Option(h.revision+'차 · '+new Date(h.saved_at).toLocaleString('ko-KR')+' · '+h.actor_name+' · '+(config.phases?.[h.phase]||h.state),String(h.revision)));
    select.value=String(revision);select.onchange=()=>{if(canLeave()){versions.push({revision,step});load(Number(select.value))}else select.value=String(revision)};header.append(select);
   }
   if(revision!==latest)header.append(el('p','이전 저장본 · 조회 전용','org-status'));
   else if(!writable()&&phase==='draft')header.append(el('p','조회 전용','org-status'));
   seq=E.sequence(tools,'위험성평가',F.names,'실제 수행 내용을 입력하세요.',{navigate:go});
   editor.backStep=backStep;
   header.append(note);
   details=el('div',null,'org-chart-detail');editor.append(header,tools,details);host.replaceChildren(editor);page();
  }
  function page(){
   details.replaceChildren();summary=null;signBox=null;
   details.append(el('h4',(step+1)+'. '+(step===6?'검토 및 결재':F.names[step])),el('p',help[step],'risk-guide'));
   const grid=el('div',null,'risk-fields');details.append(grid);
   function add(...keys){
    for(const k of keys){
     const type=['notice','start','share','restart'].includes(k)?'datetime-local':['checked','plan'].includes(k)?'date':['lead','supervisor'].includes(k)?'text':'textarea';
     grid.append(controls[k]?pick(F.labels[k],flow,k,controls[k],true):field(F.labels[k],flow,k,type));
    }
   }
   if(step===0){
    grid.append(field('평가 대상 작업·구역',content,'target'),field('평가자',content,'evaluator'));
    if(kind==='initial')grid.append(field('첫 작업일',content,'openingDate','date'));
    if(kind==='regular')add('annual');
    if(kind==='event'){
     if(flow.incident)grid.append(el('p','사고보고 연계 · '+flow.incident,'org-status'));
     add('reason','trigger','restart');if(flow.reason==='중대재해')add('full');
    }
    add(...Object.keys(F.groups[0]));
    if(documentData.activeRule)details.append(el('p','본사 공통규정 제'+documentData.activeRule+'판 시행 중 · '+(documentData.ack?'현장소장 서명 완료':'현장소장 서명 대기'),'org-status'));
    else details.append(el('p','승인된 본사 공통규정이 없습니다. 적용할 규정과 근거를 확인해 주세요.','org-status'));
    if(writable()&&documentData.previous)details.append(btn('직전 평가의 작업·위험요인 가져오기',()=>{
     if(!confirm('항목별 작업과 위험요인만 불러올까요? 기존 입력 중인 작업별 평가 결과는 초기화됩니다.'))return;
     const prior=documentData.previous.rows;
     for(const row of content.rows){const p=prior.find(r=>r.id===row.id);if(p)Object.assign(row,{task:p.task,hazard:p.hazard,level:'',excluded:false,excludeReason:'',measure:'',owner:'',dueDate:'',doneDate:'',actual:'',residual:''})}
     for(const p of prior.filter(p=>p.id.startsWith('custom-')))if(content.rows.length<300&&!content.rows.some(r=>r.id===p.id))content.rows.push({id:p.id,number:p.number,process:p.process,section:p.section,task:p.task,hazard:p.hazard,level:'',measure:'',owner:'',dueDate:'',doneDate:'',excluded:false,excludeReason:''});
     changed();go(3)
    }));
   }
   if(step===1){
    add('start','notice','channel','rep');if(flow.rep==='요구 있음')add('repInfo');
    grid.append(field('평가일',content,'assessmentDate','date'));
    details.append(btn('일정 공지문 보기',()=>{const area=el('textarea');area.readOnly=true;area.rows=5;area.value=[site.site_name+' '+caption[kind]+' 실시 안내','일정 '+(flow.start||'미입력').replace('T',' '),'대상 '+(content.target||'미입력'),'담당 '+(content.evaluator||'미입력'),'해당 작업자는 현장 순회점검에 참여해 위험요인과 개선 의견을 알려주시기 바랍니다. 근로자대표는 참여를 요청할 수 있습니다.'].join('\n');details.append(area);area.select()}));
   }
   if(step===2){
    add('walk');if(flow.walk==='특별 사정으로 대체')add('exception');add('workers','findings','judgment');
   }
   if(step===3){
    summary=el('p','','risk-summary');details.append(summary);updateSummary();
    if(kind==='event'&&writable()&&flow.reason!=='중대재해')details.append(scopePicker());
    const nav=el('div',null,'risk-section-nav'),label=el('label','작업 구분');sectionSelect=el('select');sectionSelect.dataset.riskSection='';
    for(const s of [...new Set(content.rows.map(r=>r.section))])sectionSelect.add(new Option(s,s));
    if([...sectionSelect.options].some(o=>o.value===tab))sectionSelect.value=tab;
    sectionSelect.onchange=drawRows;label.append(sectionSelect);nav.append(label);
    if(writable())nav.append(btn('작업 추가',()=>{
     if(content.rows.length>=300)return;
     content.rows.push({id:'custom-'+crypto.randomUUID(),number:Math.max(...content.rows.map(r=>r.number))+1,section:sectionSelect.value,process:'',task:'',hazard:'',level:'',measure:'',dueDate:'',doneDate:'',owner:'',excluded:false,excludeReason:''});changed();drawRows();rowsHost.lastElementChild.scrollIntoView({block:'center'});
    }));
    details.append(nav);rowsHost=el('div',null,'risk-rows');details.append(rowsHost);drawRows();
    details.append(field('평가 메모',content,'notes','textarea'));
   }
   if(step===4){
    add('plan');
    if(fixes().length)add('planPeople','temporary','checked','checkers');
    if(kind!=='regular')add('delay');
    if(!fixes().length)details.append(el('p','현재 상·중으로 평가한 작업이 없습니다. 모든 작업의 등급을 확인하세요.','org-status'));
    for(const r of fixes()){
     const box=el('article',null,'risk-row');box.dataset.level=r.level;
     box.append(el('strong',r.number+'. '+r.task+' · '+r.level),el('p',r.measure+' / '+r.owner+' / '+r.dueDate));
     const fields=el('div',null,'risk-fields');fields.append(field('실제 이행 결과·추가 조치',r,'actual','textarea'),field('완료일',r,'doneDate','date'),pick('잔여 위험성',r,'residual',['상','중','하']));
     box.append(fields);details.append(box);
    }
    content.improvements.forEach((r,i)=>{
     const box=el('details',null,'rf-box'),fields=el('div',null,'risk-fields');
     box.append(el('summary','개선 전후 사진 '+(i+1)+' · 선택 사항'),fields);
     for(const [k,t] of Object.entries({number:'관련 평가번호',process:'공정',task:'작업',hazard:'위험요인',measure:'개선내용',date:'개선일자',reviewer:'확인자'}))fields.append(field(t,r,k,k==='date'?'date':'text'));
     fields.append(photoControl(r,'beforePhoto','개선 전 사진'),photoControl(r,'afterPhoto','개선 후 사진'));details.append(box);
    });
   }
   if(step===5){add(...Object.keys(F.groups[4]));details.append(resultList())}
   if(step===6)review();
   progress();
   const actions=el('div',null,'risk-save-actions rf-controls');
   if(step||visits.length)actions.append(btn('이전',()=>{if(!backStep())go(step-1,false)}));
   if(writable())actions.append(btn('임시저장',()=>save('draft'),'org-primary'));
   if(step<6)actions.append(btn('다음',()=>go(step+1)));
   details.append(actions);
   if(revision&&revision===latest&&[1,2,4,5,6].includes(step)){
    signBox=el('details',null,'rf-box');signBox.append(el('summary','근로자 전자서명 요청·이력'));
    signBox.ontoggle=()=>{if(signBox?.open)signs(signBox)};details.append(signBox);
   }
  }
  function resultList(){
   const box=el('details',null,'rf-box');box.append(el('summary','작업자 공유용 요약 · '+content.rows.filter(r=>!r.excluded).length+'건'));
   for(const r of content.rows.filter(r=>!r.excluded))box.append(el('p',[r.number+'. '+r.task,r.hazard,r.level||'등급 미정',r.measure,r.actual,r.residual?'잔여 '+r.residual:''].filter(Boolean).join(' / ')));
   return box;
  }
  function evidence(){
   const box=el('div',null,'rf-evidence');box.append(el('h3',(content.siteName||site.site_name)+' · '+caption[kind]+' 실시 기록'));
   box.append(el('p',[template.name,content.target,content.evaluator,content.assessmentDate].filter(Boolean).join(' · ')));
   if(content.openingDate)box.append(el('p','첫 작업일  ｜  '+content.openingDate));
   if(content.notes)box.append(el('p','평가 메모  ｜  '+content.notes));
   for(const [k,v] of Object.entries(F.labels))if(flow[k])box.append(el('p',v+'  ｜  '+flow[k].replace(/^(\d{4}-\d{2}-\d{2})T/,'$1 ')));
   if(flow.plan){
    const date=new Date(flow.plan+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+1);
    box.append(el('p','기록 보존 기준  ｜  '+date.toISOString().slice(0,10)+'부터 최소 3년 · 자동 삭제 없음'));
   }
   for(const r of fixes())box.append(el('p',r.number+'번 · '+r.task+' / '+r.actual+' / 잔여 '+(r.residual||'미확인')));
   for(const x of content.log||[])box.append(el('p',[x.revision+'차',actionNames[x.action],x.name,x.position,new Date(x.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}),x.note].filter(Boolean).join(' · ')));
   return box;
  }
  async function processAction(action,label){
   if(busy||dirty||!current())return;
   const reason=['return','reopen'].includes(action)?prompt(label+' 사유를 입력하세요.')?.trim():'';
   if(reason==null||(['return','reopen'].includes(action)&&!reason)||!confirm('현재 저장본을 본인 계정으로 '+label+'할까요?'))return;
   busy=true;editor.inert=true;
   try{await request(action,{reason});if(config.onSaved?.(action)===true)return;if(current())await load(undefined,label+' 처리했습니다.')}
   catch(e){note.textContent=errorText[e.message]||'처리하지 못했습니다. 최신 저장본과 권한을 확인하세요.'}
   finally{busy=false;editor.inert=false}
  }
  function review(){
   const issues=errors(),latestView=revision===latest;
   if(phase!=='final')issues.forEach((msg,n)=>{if(msg)details.append(btn(F.names[n]+' · '+msg,()=>go(n),'rf-line late'))});
   details.append(evidence(),resultList());
   const buttons=el('div',null,'risk-save-actions');details.append(buttons);
   const act=(op,label)=>buttons.append(btn(label,()=>processAction(op,label),op==='return'||op==='reopen'?'':'org-primary'));
   if(writable()&&!issues.some(Boolean))buttons.append(btn('제출 및 결재 요청',()=>save('submit'),'org-primary'));
   if(latestView){
    if(phase==='chief'&&documentData.chief)act('chief','현장소장 확인');
    if(phase==='review'&&user.role==='safety')act('approve','안전관리자 승인');
    if(phase==='president'&&documentData.president)act('approve','사장 최종결재');
    if(['chief','review'].includes(phase)&&user.role==='safety'||phase==='president'&&documentData.president)act('return','반려');
    if(phase==='final'&&user.role==='safety')act('reopen','정정 시작');
   }
   if(phase==='final'){
    const output=el('div',null,'rf-output');details.append(output);
    buttons.prepend(btn('최종 평가표 보기',async()=>{
     try{await loadTemplates();if(!output.isConnected)return;
      output.replaceChildren();for(const sheet of finalSheets())output.append(paper(sheet));
      appendExtra(output);output.scrollIntoView({block:'start'});
     }catch{note.textContent='평가표 양식을 불러오지 못했습니다. 다시 시도하세요.'}
    },'org-primary'),btn('출력하기',print));
   }
  }
  async function signs(box){
   const body=el('div');box.replaceChildren(el('summary','근로자 전자서명 요청·이력'),body);body.append(el('p','서명 현황을 불러오고 있습니다.'));
   try{
    const {rows,people}=await request('sign_list');
    if(!box.isConnected||!current())return;
    body.replaceChildren();
    const state={queued:'알림톡 대기',sending:'전송 중',unknown:'접수 확인 필요',accepted:'발송 접수',blocked:'템플릿 확인 필요',failed:'발송 실패',invalid:'번호 확인 필요',cancelled:'발송 취소'};
    const groups=new Map();
    for(const r of rows){
     if(!groups.has(r.id)){
      const entry=el('details');entry.append(el('summary',r.title+' / '+r.author_name),el('p',r.content));groups.set(r.id,entry);body.append(entry);
     }
     groups.get(r.id).append(el('p',r.assigned_name+' · '+(r.signed_at?'서명 완료 '+new Date(r.signed_at).toLocaleString('ko-KR'):'서명 대기')+' · '+(state[r.state]||'앱 서명함')));
    }
    if(!rows.length)body.append(el('p','요청 내역이 없습니다.'));
    if(!staff)return;
    if(!people.length){body.append(el('p','서명 가능한 현장 일반근로자가 없습니다.'));return}
    const purpose=el('select');purpose.setAttribute('aria-label','전자서명 종류');
    for(const [k,v] of Object.entries({notice:'실시 일정 확인',participate:'위험성평가 참여',effect:'개선 효과 확인',result:'평가 결과 공유',extra:'신규·변경 작업자 추가 공유'}))purpose.add(new Option(v,k));
    purpose.value=({1:'notice',2:'participate',4:'effect',5:'result',6:phase==='final'?'extra':'result'})[step]||'notice';
    body.append(el('p','현재 저장본을 근로자 서명함에 등록합니다. 실제 참여·전달 기록은 별도로 남기세요.'),purpose);
    const list=el('div',null,'rf-people'),all=el('input');all.type='checkbox';
    const label=el('label','전체 선택');label.prepend(all);list.append(label);
    for(const p of people){const l=el('label',p.name+(user.role==='safety'?(p.valid?' · '+p.suffix:' · 번호 확인'):'')),ch=el('input');ch.type='checkbox';ch.value=p.id;ch.name='riskPerson';l.prepend(ch);list.append(l)}
    all.onchange=()=>list.querySelectorAll('[name=riskPerson]').forEach(c=>c.checked=all.checked);
    body.append(list);
    const paid=el('input');paid.type='checkbox';
    if(user.role==='safety'){const option=el('label','알림톡도 발송 (유료)');option.className='rf-check';option.prepend(paid);body.append(option)}
    const msg=el('p','','risk-message');
    body.append(msg,btn('선택 대상에게 서명 요청',async()=>{
     if(busy||dirty){msg.textContent='변경한 내용을 먼저 저장하세요.';return}
     const ids=[...list.querySelectorAll('[name=riskPerson]:checked')].map(c=>c.value);
     if(!ids.length){msg.textContent='대상자를 선택하세요.';return}
     if(!confirm(site.site_name+' · '+purpose.selectedOptions[0].text+'\n'+ids.length+'명에게 '+(paid.checked?'서명 요청과 유료 알림톡을 발송':'앱 서명함에만 등록')+'할까요?'))return;
     busy=true;editor.inert=true;
     try{
      await request('sign_create',{purpose:purpose.value,ids,confirm:true,confirmPaid:paid.checked,count:ids.length,suffix:Object.fromEntries(people.map(p=>[p.id,p.suffix]))});
      if(current())await signs(box);
     }catch(e){msg.textContent=({invalid_record:'일정, 대상, 참여 및 평가 입력을 확인하세요.',invalid_phone:'수신번호 누락·중복·변경을 확인하세요.',duplicate_request:'이미 요청한 근로자가 포함되어 있습니다. 이력 확인 후 새 대상자만 선택하세요.',too_long:'서명 문서가 16,000자를 초과합니다.'})[e.message]||'요청 결과를 확인하지 못했습니다. 이력을 다시 확인하세요.'}
     finally{busy=false;editor.inert=false}
    },'org-primary'));
   }catch{body.replaceChildren(el('p','서명 내역을 불러오지 못했습니다. 닫았다가 다시 열어 주세요.'))}
  }
  function photoControl(row,key,label,printing=false){
   const box=el('div',null,'risk-photo');box.append(el('strong',label));const preview=el('div');box.append(preview);
   const paint=()=>{preview.replaceChildren();const p=photos.get(row[key]);if(p){const img=el('img');img.alt=label;img.src='data:'+p.mime+';base64,'+p.base64;preview.append(img);}else preview.append(el('p','등록된 사진 없음','org-status'));};paint();
   if(writable()&&!printing){
    const input=el('input');input.type='file';input.accept='image/jpeg,image/png,image/webp,image/heic,image/heif';input.setAttribute('aria-label',label+' 선택');
    input.onchange=async()=>{
     if(busy||!input.files[0])return;busy=true;const end=window.ENLProcessing?.begin();
     try{const p=await preparePhoto(input.files[0]);if(current()){photos.set(p.id,{...p,fresh:true});row[key]=p.id;changed();paint();}}
     catch(e){note.textContent='사진을 읽지 못했습니다. JPG 또는 PNG 사진을 선택해 주세요.';}
     finally{input.value='';busy=false;end?.();}
    };const choose=btn('사진 선택',()=>input.click());choose.disabled=!writable();const drop=window.enlDocumentEvidence.drop(input,choose,{deferred:true});drop.querySelector('.attachment-drop-hint').textContent='현장 개선 전후 사진을 끌어다 놓으세요. 사진파일만 등록할 수 있습니다.';drop.querySelector('.enl-document-drop-note').textContent='사진을 추가한 후 평가서를 저장하세요.';box.append(drop,btn('사진 제거',()=>{if(!busy){row[key]='';changed();paint();}},'risk-remove'));
   }return box;
  }
  function appendExtra(root){
   const extra=content.rows.filter(r=>r.id.startsWith('custom-'));
   if(extra.length){
    const page=el('section',null,'risk-print-sheet');page.append(el('h2','추가 기록'));

    for(const r of extra)page.append(el('p',[r.number,r.section,r.process,r.task,r.hazard,r.excluded?'제외: '+r.excludeReason:r.level,r.measure,r.dueDate,r.doneDate,r.owner].join(' / ')));
    root.append(page);
   }
  }
  async function print(){
   if(phase!=='final'||dirty||busy)return;
   const printRev=revision;
   try{await loadTemplates()}catch{note.textContent='양식을 다시 불러와 주세요.';return}
   if(!current()||printRev!==revision||phase!=='final')return;
   const root=el('div');root.id='risk-print-page';root.className='risk-fixed-print';
   for(const sheet of finalSheets()){
    const page=el('section',null,'risk-print-sheet');page.append(paper(sheet));root.append(page);
   }
   appendExtra(root);
   const record=el('section',null,'risk-print-sheet');record.append(evidence());root.append(record);
   document.getElementById('risk-print-page')?.remove();document.body.append(root);
   const rules=el('style','@page {size:A4 portrait;margin:7mm}');document.head.append(rules);
   const cleanup=()=>{root.remove();rules.remove();};window.addEventListener('afterprint',cleanup,{once:true});
   try{await Promise.all([...root.querySelectorAll('img')].map(im=>im.decode()));if(!current()||revision!==printRev){cleanup();return}window.print();}catch(e){cleanup();note.textContent='사진 또는 출력 준비에 실패했습니다.';}
  }
  load();return {canLeave,canSuspend:()=>!busy,destroy};
 }
 window.enlRiskEditor=mount;
})();
