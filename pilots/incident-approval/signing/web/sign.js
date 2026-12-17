'use strict';
const $=s=>document.querySelector(s), el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
const embedded=new URLSearchParams(location.search).has('embedded');
const host=embedded?window.frameElement?.enlTestHost:null;
let roleSession='',caseId='',roleEpoch=0;
const panels=['detail','sign'];
const labels={submit:'기안 제출',approve:'승인',reject:'반려'};
const closingNames={author:'작성 · 서무',chief:'확인 · 현장소장',safety:'검토 · 안전관리자'};
const phases={author:'사고보고 제출',review:'안전관리자 사고 접수',corrective:'안전관리자 조치 확인',executive:'경영진 결재'};
let user,selectedCase='',version=0,review=null,token=location.hash.slice(1),lines=[],pointer=null;

function panel(id){panels.forEach(k=>$('#'+k).hidden=k!==id);}
function message(v){$('#message').textContent=v;}
const errors={not_assigned:'이 테스트 사고에 지정된 계정으로 로그인하세요.',forbidden:'이 역할은 아직 처리 차례가 아닙니다. 다른 검수 역할을 선택하세요.',server_error:'서버에서 처리하지 못했습니다. 다시 현황을 확인하세요.',daily_limit:'오늘의 검수 발송 한도에 도달했습니다.',invalid_plan:'계획, 담당자, 기한을 확인하세요.',invalid_result:'현장조치 결과와 날짜를 확인하세요.',safety_required:'안전관리자만 테스트 사고를 만들 수 있습니다.',test_owner_required:'테스트를 만든 안전관리자만 처리할 수 있습니다.',confirm_delete:'사고 상태가 바뀌었습니다. 다시 확인하세요.',invalid_destination:'테스트 이메일 또는 휴대전화번호를 확인하세요.',delivery_unavailable:'이미 처리했거나 효력이 끝난 알림입니다.',delivery_in_progress:'발송 처리 중입니다. 잠시 후 다시 시도하세요.',participants_invalid:'기안자 성명, 사업장명, 경영진 명단과 사장 1명 포함 여부를 확인하세요.',already_enrolled:'이미 시범 그룹에 등록된 계정이 있습니다.',cause_required:'원인 분석 상태와 확인한 원인을 입력하세요.',login_required:'로그인이 필요합니다.',invalid_login:'계정 정보를 확인하세요.',pilot_members_only:'시범 참여 계정으로 로그인하세요.',not_recipient:'이 링크에 지정된 본인 계정으로 로그인하세요.',link_stale:'결재가 회수되었거나 문서 또는 결재 차례가 변경됐습니다. 최신 요청을 확인하세요.',link_invalid:'유효하지 않은 서명 링크입니다.',signature_required:'서명란에 직접 서명하세요.',signature_already_used:'이전에 사용한 서명입니다. 다시 작성하세요.',consent_required:'내용 확인 후 서명 의사를 표시하세요.',turn_changed:'처리 단계가 바뀌었습니다. 현황을 다시 확인하세요.',reason_required:'반려 또는 회수 사유를 입력하세요.'};
async function run(fn){try{message('');await fn();}catch(e){message(errors[e.message]||e.message||'처리 중 오류가 발생했습니다.');}}
async function call(action,fields={}){
 if(!host)throw Error('운영 통합앱의 테스트 사고보고를 여세요.');
 const epoch=roleEpoch,data=await host.call({action,...fields,roleSession});
 if(epoch!==roleEpoch)throw Error('검수 역할이 변경됐습니다.');return data;
}
document.querySelectorAll('[data-home]').forEach(b=>b.onclick=()=>run(()=>detail(caseId)));
function personal(t){return host?host.url('test-sign',t):location.origin+location.pathname+'#'+t;}
function makeForm(title,fields,onSubmit){
 const f=document.createElement('form');f.append(el('h3',title));
 for(const [key,label,type] of fields){const l=el('label',label),ctrl=document.createElement(type==='textarea'?'textarea':'input');ctrl.name=key;ctrl.required=true;if(ctrl.tagName==='INPUT')ctrl.type=type;if(type==='file')ctrl.accept='image/jpeg,image/png';l.append(ctrl);f.append(l);}
 const b=el('button',title);f.append(b);f.onsubmit=e=>{e.preventDefault();b.disabled=true;run(async()=>{try{await onSubmit(Object.fromEntries(new FormData(f)));await detail(selectedCase);}finally{b.disabled=false;}});};return f;
}
async function detail(id){
 const links=await call('links',{id});const state=await call('status',{id});selectedCase=id;version=state.version;window.history.replaceState(null,'',location.pathname+location.search);token='';review=null;panel('detail');
 const summary=$('#summary'),doc=state.document;summary.replaceChildren();
 for(const [key,title] of [['incident','사고경위'],['plan','재발방지계획'],['result','현장조치 결과']]){summary.append(el('h3',title),el('p',doc[key]||'등록 전'));}
 $('#state').textContent=closingNames[doc.closingStage]||phases[state.phase]||(state.state==='closed'?'사장 최종결재 완료':state.state==='rejected'?'사고보고 반려':'재발방지계획 및 현장조치 진행');
 const history=$('#history');history.replaceChildren(...state.receipts.map(r=>el('li',(closingNames[r.closingStage]||phases[r.phase])+' / '+r.actor_name+' / '+labels[r.decision]+' / '+new Date(r.signed_at).toLocaleString('ko-KR')+(r.reason?' / '+r.reason:''))));
 for(const [n,li] of Array.from(history.children).entries()){const r=state.receipts[n],exp=document.createElement('details'),sum=el('summary','서명 증빙 보기'),body=el('div','');exp.append(sum,body);exp.ontoggle=()=>{if(exp.open&&!body.childNodes.length)run(()=>viewEvidence(id,r.id,body));};li.append(exp);}
 if(!history.children.length)history.append(el('li','아직 서명이 없습니다.'));
 const area=$('#links');area.replaceChildren();for(const link of links.links){
  const div=el('div',''),a=el('a',link.name+' · '+(closingNames[doc.closingStage]||phases[state.phase])),copy=el('button','개인 링크 복사');div.className='linkrow';a.href=personal(link.token);
  a.onclick=e=>{e.preventDefault();run(()=>openSign(link.token));};
  copy.className='back';copy.onclick=()=>run(async()=>{await navigator.clipboard.writeText(personal(link.token));message('개인별 링크를 복사했습니다.');});div.append(a,copy);area.append(div);
 }
 const controls=$('#testControls');controls.replaceChildren();
 if(state.owner){
  const btn=el('button','대기 중인 검수 알림톡 발송 (유료)');btn.onclick=()=>run(async()=>{btn.disabled=true;try{if(confirm('지정된 검수 수신 번호로 대기 중인 알림톡을 발송합니다. 요금이 발생합니다. 진행할까요?'))showDelivery(await call('solo_send',{confirmPaid:true}));}finally{btn.disabled=false;}});controls.append(btn);
  const purge=el('button','이 테스트 사고 전체 삭제');purge.className='back';purge.onclick=()=>run(async()=>{
   if(!confirm('테스트 사고 '+id.slice(-6)+'의 서명, 결재 이력, 첨부 사진과 발송 기록을 모두 삭제할까요? 복구할 수 없습니다.'))return;
   await call('purge',{id,version:state.version,confirmId:id});roleEpoch++;roleSession='';panel('');$('#roles').hidden=true;$('#delivery').textContent='';message('선택한 테스트 사고와 관련 자료를 삭제했습니다.');
  });controls.append(purge);
 }
 const f=$('#actionForms');f.replaceChildren();
 if(user.id==='solo-clerk'&&state.state==='draft'){
  const form=makeForm('기안 내용 수정',[['incident','사고경위','textarea']],v=>call('edit_draft',{id,...v}));form.elements.incident.value=state.document.incident;f.append(form);
 }
 if(state.managed&&user.role==='safety'&&state.phase==='review')f.append(makeForm('기안자에게 보완 요청',[['reason','보완 요청 사항','textarea']],v=>call('request_supplement',{...v,id,version})));
 if(state.managed&&user.id==='solo-clerk'&&['supplement','rejected'].includes(state.state)){
  if(state.reviewNote)f.append(el('p',state.reviewNote));
  f.append(makeForm('수정본 제출 준비',[['incident','수정한 사고경위','textarea']],v=>call('revise',{...v,id,version})));
 }
 if(user.role==='safety'&&state.state==='approved'&&['','planned','rejected'].includes(state.corrective))f.append(makeForm('재발방지계획 등록',[['plan','계획','textarea'],['owner','담당자','text'],['due','기한','date']],v=>call('plan',{...v,id,version})));
 if(user.id==='solo-chief'&&['planned','in_progress','rejected'].includes(state.corrective))f.append(makeForm('현장조치 등록',[['result','현장조치 결과','textarea'],['day','조치일','date'],['file','증빙 사진','file']],async v=>{
  if(v.file.size>500000)throw Error('500KB 이하의 JPG 또는 PNG 사진을 선택하세요.');const photo=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(v.file);});return call('action',{id,version,result:v.result,day:v.day,photo});
 }));
 if(user.role==='safety'&&state.phase==='executive')f.append(makeForm('결재 회수',[['reason','회수 사유','textarea']],v=>call('recall',{id,version,...v})));
}
async function viewEvidence(id,receiptId,where){
 const {evidence:r}=await call('receipt',{id,receiptId});const box=el('div','');box.className='evidence';
 const dl=el('dl','');for(const [title,value] of [['사고경위',r.snapshot.incident],['재발방지계획',r.snapshot.plan],['현장조치 결과',r.snapshot.result],['반려 사유',r.reason],['확인한 원인',r.decision_fields.causeNote],['서명 의사',r.consent],['문서 해시',r.document_hash]])if(value)dl.append(el('dt',title),el('dd',value));
 const image=document.createElement('canvas');image.width=600;image.height=200;image.setAttribute('aria-label',r.actor_name+'의 서명');const g=image.getContext('2d');g.lineWidth=3;g.lineJoin=g.lineCap='round';
 for(const stroke of r.strokes){g.beginPath();stroke.forEach(([x,y],i)=>g[i?'lineTo':'moveTo'](x*0.6,y*0.2));g.stroke();}
 box.append(dl,image);where.replaceChildren(box);
}
async function openSign(t){
 window.history.replaceState(null,'',location.pathname+location.search+'#'+t);
 const r=await call('open',{token:t});
 if(r.completed){panel('sign');$('#task').textContent='이미 서명이 완료됐습니다.';$('#document').replaceChildren();$('#decision').hidden=true;return;}
 review=r;token=t;selectedCase=r.document.id;panel('sign');$('#decision').hidden=false;
 $('#task').textContent=r.name+' / '+r.phase;const doc=r.document,dl=document.createElement('dl');
 for(const [key,title] of [['occurredAt','사고 발생일'],['incident','사고경위'],['reviewNote','보완 또는 반려 사유'],['causeNote','확인한 원인'],['plan','재발방지계획'],['result','현장조치 결과'],['actionDate','조치일'],['actionOwner','조치자']]){
  dl.append(el('dt',title),el('dd',doc[key]||'해당 단계에서 아직 등록되지 않았습니다.'));
 }
 const area=$('#document');area.replaceChildren(dl);for(const p of doc.photos){if(/^data:image\/(png|jpeg);base64,/.test(p.dataUrl)){const f=document.createElement('figure'),img=new Image();img.alt='현장조치 증빙 사진';img.src=p.dataUrl;f.append(img);area.append(f);}}
 const form=$('#decision');form.reset();$('#inkBlock').hidden=!!r.unsigned;form.elements.agree.required=!r.unsigned;
 $('#confirm').textContent=r.unsigned?(doc.phase==='author'?'보고 제출':'접수 또는 반려 처리'):'전자서명 제출';
 form.elements.choice.replaceChildren(...r.choices.map(k=>new Option(k==='approve'&&doc.closingStage?closingNames[doc.closingStage]:labels[k],k)));form.elements.choice.onchange=()=>{const v=form.elements.choice.value;const cause=r.document.phase==='review'&&v==='approve';$('#cause').hidden=!cause;form.elements.causeStatus.required=cause;
 form.elements.causeStatus.onchange=()=>{const required=cause&&form.elements.causeStatus.value==='analyzed';$('#causeNote').hidden=!required;form.elements.causeNote.required=required;form.elements.agree.checked=false;};form.elements.causeStatus.onchange();$('#reason').hidden=v!=='reject';form.elements.reason.required=v==='reject';$('#consent').textContent=r.consent[v];form.elements.agree.checked=false;resetInk();};form.elements.choice.onchange();
}
const canvas=$('#pad'),ctx=canvas.getContext('2d');
function draw(){const box=canvas.getBoundingClientRect(),ratio=window.devicePixelRatio||1;if(!box.width)return;canvas.width=Math.round(box.width*ratio);canvas.height=Math.round(box.height*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);ctx.lineWidth=2.4;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#152c40';for(const line of lines){ctx.beginPath();line.forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](x*box.width/1000,y*box.height/1000));ctx.stroke();}}
function resetInk(){lines=[];pointer=null;draw();}
function point(e){const b=canvas.getBoundingClientRect();return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height].map(n=>Math.round(Math.max(0,Math.min(1,n))*1000));}
canvas.onpointerdown=e=>{if(pointer!==null||lines.length>=40)return;e.preventDefault();pointer=e.pointerId;canvas.setPointerCapture(pointer);lines.push([point(e)]);draw();};
canvas.onpointermove=e=>{if(e.pointerId!==pointer)return;const line=lines.at(-1);if(line.length<1500)line.push(point(e));draw();};
canvas.onpointerup=canvas.onpointercancel=()=>{pointer=null;};window.addEventListener('resize',draw);$('#clear').onclick=resetInk;
$('#decision').onsubmit=e=>{e.preventDefault();const form=e.target,button=$('#confirm');if(button.disabled)return;button.disabled=true;run(async()=>{try{
 const d=form.elements.choice.value;if(!review.unsigned&&(!form.elements.agree.checked||!lines.length))throw Error('문서 확인 후 직접 서명하세요.');
 const result=await call(review.unsigned?'submit_initial':'sign',{token,decision:d,reason:form.elements.reason.value,causeStatus:form.elements.causeStatus.value,causeNote:form.elements.causeNote.value,strokes:lines,docHash:review.docHash,consent:review.consent[d]});
 if(!result.completed)throw Error('서명 상태를 확인하세요.');resetInk();await detail(selectedCase);message(result.unsigned?'처리 결과가 저장됐습니다.': '전자서명이 저장됐습니다.');
 }finally{button.disabled=false;}});};

const roles=$('#roles');
function showDelivery(data){
 const statuses={waiting:'차례 대기',ready:'발송 대기',claimed:'접수 확인 중',accepted:'솔라피 접수',unconfirmed:'발송 결과 확인 필요'};
 const kinds={SIGN:'서명요청',NOTICE:'업무알림'};
 const budget='모의 서명은 자동 발송되지 않습니다. '+(Number.isInteger(data.maxAttempts)?'알림톡 발송 시도 '+data.attempts+'건 / 승인 한도 '+data.maxAttempts+'건. ':'');
 $('#delivery').textContent=budget+Object.entries(kinds).map(([k,v])=>v+' '+(data.templates[k]?.state==='APPROVED'&&!data.templates[k]?.usable?'승인 · 연결 확인 필요':{APPROVED:'승인',PENDING:'검수 전',INSPECTING:'검수 중',REJECTED:'반려',MISSING_CONFIG:'연결 설정 확인 필요'}[data.templates[k]?.state]||'상태 확인 필요')).join(' / ')+' — '+data.accounts.map(a=>a.name+' '+statuses[a.state]).join(', ');
}
function clearRole(){
 roleEpoch++;roleSession='';user=null;token='';review=null;resetInk();panel('');message('');$('#acting').textContent='';
}
roles.elements.roleId.onchange=clearRole;
roles.onsubmit=e=>{e.preventDefault();const btn=roles.querySelector('button');btn.disabled=true;clearRole();
 run(async()=>{try{
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(roles.elements.pin.value));roles.elements.pin.value='';
 const pinProof=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
 const data=await call('solo_login',{roleId:roles.elements.roleId.value,pinProof,invite:host.route?.invite||''});
 if(host.route?.invite){host.route.invite='';roles.elements.roleId.disabled=false;}user=data.user;roleSession=data.roleSession;caseId=data.caseId;
 $('#acting').textContent=user.name+' 검수 중';showDelivery(await call('solo_info'));
 if(host.route?.token){const t=host.route.token;await openSign(t);host.route.token='';}else await detail(caseId);
 }finally{btn.disabled=false;}});};
run(async()=>{
 panel('');if(!host){roles.hidden=true;throw Error('운영 통합앱에서 지정된 본인 계정으로 로그인한 뒤 테스트 사고보고를 여세요.');}
 const data=await call('solo_info',{invite:host.route?.invite||''});if(!data.caseId){roles.hidden=true;throw Error('종료된 테스트입니다.');}
 if(data.direct){
  $('#entryHeading').textContent='본사 결재자 본인 확인';user=data.user;caseId=data.caseId;
  $('#acting').textContent=user.name+' 차장';roles.hidden=true;
  if(!data.available){message('안전관리자가 현장조치를 승인하면 결재가 열립니다. 그때 이 링크를 다시 여세요.');return;}
  if(host.route?.token)await openSign(host.route.token);else await detail(caseId);return;
 }
 if(data.selected&&data.accounts.some(a=>a.id===data.selected&&a.personal)){
  roles.hidden=true;message('지정된 차장의 본사 계정에서 열어야 하는 결재 링크입니다. 당사자에게 이 링크를 전달하세요.');return;
 }
 roles.hidden=false;
 roles.elements.roleId.replaceChildren(...data.accounts.filter(a=>!a.personal).map(a=>new Option(a.name+' / '+(a.site?'테스트사업장':'본사'),a.id)));
 roles.elements.roleId.value=data.selected||'solo-clerk';roles.elements.roleId.disabled=!!data.selected;caseId=data.caseId;showDelivery(data);
});
