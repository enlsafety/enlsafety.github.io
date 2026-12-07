'use strict';
const $=s=>document.querySelector(s), el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
const base='https://zgwxzfvvpqgdedyobwmg.supabase.co/functions/v1/';
const panels=['login','desk','detail','sign'];
const labels={submit:'기안 제출',approve:'승인',reject:'반려'};
const phases={author:'기안자 서명',review:'안전관리자 사고 검토',corrective:'안전관리자 조치 확인',executive:'경영진 결재'};
let session='',user,options=[],selectedCase='',version=0,review=null,token=location.hash.slice(1),lines=[],pointer=null;

function panel(id){panels.forEach(k=>$('#'+k).hidden=k!==id);$('#logout').hidden=!session;}
function message(v){$('#message').textContent=v;}
const errors={participants_invalid:'기안자 성명, 사업장명, 경영진 명단과 사장 1명 포함 여부를 확인하세요.',already_enrolled:'이미 시범 그룹에 등록된 계정이 있습니다.',cause_required:'원인 분석 상태와 확인한 원인을 입력하세요.',login_required:'로그인이 필요합니다.',invalid_login:'계정 정보를 확인하세요.',pilot_members_only:'시범 참여 계정으로 로그인하세요.',not_recipient:'이 링크에 지정된 본인 계정으로 로그인하세요.',link_stale:'결재가 회수되었거나 문서 또는 결재 차례가 변경됐습니다. 최신 요청을 확인하세요.',link_invalid:'유효하지 않은 서명 링크입니다.',signature_required:'서명란에 직접 서명하세요.',signature_already_used:'이전에 사용한 서명입니다. 다시 작성하세요.',consent_required:'내용 확인 후 서명 의사를 표시하세요.',turn_changed:'처리 단계가 바뀌었습니다. 현황을 다시 확인하세요.',reason_required:'반려 또는 회수 사유를 입력하세요.'};
async function run(fn){try{message('');await fn();}catch(e){message(errors[e.message]||e.message||'처리 중 오류가 발생했습니다.');}}
async function api(target,body){
 const headers={'content-type':'application/json'};
 if(target==='login')body={...body,action:'account_'+body.action};
 if(session)headers['x-enl-session']=session;
 const url=base+'enl-incident-sign-stage';
 const r=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',referrerPolicy:'no-referrer'});
 let data;try{data=await r.json();}catch{throw Error('서버 연결을 확인하세요.');}
 if(!r.ok||data.ok===false)throw Error(data.error||data.message||'요청을 처리할 수 없습니다.');
 return data;
}
const call=(action,fields={})=>api('sign',{...fields,action});
const account=$('#account');
account.elements.name.oninput=()=>{options=[];$('#affiliation').hidden=$('#password').hidden=true;account.querySelector('button').textContent='소속 확인';};
account.onsubmit=e=>{e.preventDefault();run(async()=>{
 const name=account.elements.name.value.trim(),btn=account.querySelector('button');
 if(!options.length){
  options=(await api('login',{action:'lookup',name})).options;
  if(!options?.length)throw Error('등록된 계정을 찾을 수 없습니다.');
  account.elements.aff.replaceChildren(...options.map((o,i)=>new Option(o.affiliationLabel,String(i))));
  $('#affiliation').hidden=options.length===1;$('#password').hidden=false;btn.textContent='로그인';account.elements.pw.focus();return;
 }
 const o=options[Number(account.elements.aff.value)];
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(account.elements.pw.value));
 const passwordHash=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
 const data=await api('login',{action:o.kind==='hq'?'login_hq':'login_site',name,siteId:o.siteId,affiliationId:o.affiliationId,passwordHash});
 if(!data.sessionToken)throw Error('로그인 세션을 확인할 수 없습니다.');
 session=data.sessionToken;user=data.user||{role:data.person.access_role};account.elements.pw.value='';$('#logout').hidden=false;
 if(token)await openSign(token);else await home();
});};
$('#logout').onclick=()=>run(async()=>{try{await api('login',{action:'logout'});}finally{location.replace(location.pathname);}});
async function home(){history.replaceState(null,'',location.pathname+location.search);token='';review=null;selectedCase='';const data=await call('list');panel('desk');
 $('#setup').hidden=!data.setup;const list=$('#cases');list.replaceChildren();for(const row of data.cases){const li=el('li',''),btn=el('button',row.day+' / '+(row.status==='closed'?'종결':'사고 문서')+' / '+row.id.slice(-6));btn.className='back';btn.onclick=()=>run(()=>detail(row.id));li.append(btn);list.append(li);}
 if(!list.children.length)list.append(el('li','등록된 시범 사고가 없습니다.'));
 $('#draft').hidden=!['worker','field'].includes(user.role);
}
document.querySelectorAll('[data-home]').forEach(b=>b.onclick=()=>run(home));
$('#setup').onsubmit=e=>{e.preventDefault();run(async()=>{const v=Object.fromEntries(new FormData(e.target));await call('enroll',{author:v.author,site:v.site,executives:v.executives.split(',').map(s=>s.trim()).filter(Boolean)});await home();message('스테이징 참여자를 지정했습니다.');});};
$('#draft').onsubmit=e=>{e.preventDefault();run(async()=>{const data=await call('draft',Object.fromEntries(new FormData(e.target)));selectedCase=data.id;await openSign(data.link.token);});};
function personal(t){return location.origin+location.pathname+'#'+t;}
function makeForm(title,fields,onSubmit){
 const f=document.createElement('form');f.append(el('h3',title));
 for(const [key,label,type] of fields){const l=el('label',label),ctrl=document.createElement(type==='textarea'?'textarea':'input');ctrl.name=key;ctrl.required=true;if(ctrl.tagName==='INPUT')ctrl.type=type;if(type==='file')ctrl.accept='image/jpeg,image/png';l.append(ctrl);f.append(l);}
 const b=el('button',title);f.append(b);f.onsubmit=e=>{e.preventDefault();b.disabled=true;run(async()=>{try{await onSubmit(Object.fromEntries(new FormData(f)));await detail(selectedCase);}finally{b.disabled=false;}});};return f;
}
async function detail(id){
 const state=await call('status',{id});selectedCase=id;version=state.version;window.history.replaceState(null,'',location.pathname+location.search);token='';review=null;panel('detail');
 $('#state').textContent=phases[state.phase]||(state.state==='closed'?'사장 최종결재 완료':state.state==='rejected'?'사고보고 반려':'재발방지계획 및 현장조치 진행');
 const history=$('#history');history.replaceChildren(...state.receipts.map(r=>el('li',phases[r.phase]+' / '+r.actor_name+' / '+labels[r.decision]+' / '+new Date(r.signed_at).toLocaleString('ko-KR')+(r.reason?' / '+r.reason:''))));
 for(const [n,li] of Array.from(history.children).entries()){const r=state.receipts[n],exp=document.createElement('details'),sum=el('summary','서명 증빙 보기'),body=el('div','');exp.append(sum,body);exp.ontoggle=()=>{if(exp.open&&!body.childNodes.length)run(()=>viewEvidence(id,r.id,body));};li.append(exp);}
 if(!history.children.length)history.append(el('li','아직 서명이 없습니다.'));
 const area=$('#links');area.replaceChildren();for(const link of (await call('links',{id})).links){
  const div=el('div',''),a=el('a',link.name+' 서명 화면'),copy=el('button','개인 링크 복사');div.className='linkrow';a.href=personal(link.token);
  a.onclick=e=>{e.preventDefault();run(()=>openSign(link.token));};
  copy.className='back';copy.onclick=()=>run(async()=>{await navigator.clipboard.writeText(personal(link.token));message('개인별 링크를 복사했습니다.');});div.append(a,copy);area.append(div);
 }
 const f=$('#actionForms');f.replaceChildren();
 if(user.role==='safety'&&state.state==='approved'&&['','planned','rejected'].includes(state.corrective))f.append(makeForm('재발방지계획 등록',[['plan','계획','textarea'],['owner','담당자','text'],['due','기한','date']],v=>call('plan',{...v,id,version})));
 if(['field','worker'].includes(user.role)&&['planned','in_progress','rejected'].includes(state.corrective))f.append(makeForm('현장조치 등록',[['result','현장조치 결과','textarea'],['day','조치일','date'],['file','증빙 사진','file']],async v=>{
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
 for(const [key,title] of [['occurredAt','사고 발생일'],['incident','사고경위'],['causeNote','확인한 원인'],['plan','재발방지계획'],['result','현장조치 결과'],['actionDate','조치일'],['actionOwner','조치자']]){
  dl.append(el('dt',title),el('dd',doc[key]||'해당 단계에서 아직 등록되지 않았습니다.'));
 }
 const area=$('#document');area.replaceChildren(dl);for(const p of doc.photos){if(/^data:image\/(png|jpeg);base64,/.test(p.dataUrl)){const f=document.createElement('figure'),img=new Image();img.alt='현장조치 증빙 사진';img.src=p.dataUrl;f.append(img);area.append(f);}}
 const form=$('#decision');form.reset();form.elements.choice.replaceChildren(...r.choices.map(k=>new Option(labels[k],k)));form.elements.choice.onchange=()=>{const v=form.elements.choice.value;const cause=r.document.phase==='review'&&v==='approve';$('#cause').hidden=!cause;form.elements.causeStatus.required=cause;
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
 const d=form.elements.choice.value;if(!form.elements.agree.checked||!lines.length)throw Error('문서 확인 후 직접 서명하세요.');
 const result=await call('sign',{token,decision:d,reason:form.elements.reason.value,causeStatus:form.elements.causeStatus.value,causeNote:form.elements.causeNote.value,strokes:lines,docHash:review.docHash,consent:review.consent[d]});
 if(!result.completed)throw Error('서명 상태를 확인하세요.');resetInk();await detail(selectedCase);message(labels[result.decision]+' 서명이 저장됐습니다.');
 }finally{button.disabled=false;}});};
