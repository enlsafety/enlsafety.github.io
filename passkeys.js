(()=>{
 'use strict';
 const endpoint='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-passkeys';
 const available=()=>location.origin==='https://safety.enlife.co.kr'&&window.isSecureContext&&window.PublicKeyCredential&&window.SimpleWebAuthnBrowser;
 const note={
  narrow:'조회 기간을 줄여 주세요. 한 번에 최대 32일, 1,000건까지 가능합니다.',
  update_required:'앱을 최신 버전으로 업데이트한 뒤 다시 시도하세요.',
  ink_cancel:'자필서명을 취소했습니다.',
  invalid_ink:'서명 칸에 다시 서명해 주세요.',
  consent_cancel:'전자서명 이용에 동의하지 않아 서명을 취소했습니다.',
  recovery:'안전관리자 승인과 신청 유형을 확인하세요. 승인 후 다시 열어 주세요.',
  unsupported:'safety.enlife.co.kr을 최신 Safari 또는 Chrome에서 열어 주세요.',
  limit:'1분 후 다시 시도하세요. 한 시간에 최대 5회까지 가능합니다.',
  session:'로그인 시간이 만료됐습니다. 다시 로그인해 주세요.',
  denied:'계정 또는 소속이 변경되었습니다. 다시 로그인해 주세요.',
  invalid_key:'사용할 수 없는 패스키입니다. 비밀번호로 로그인 후 다시 등록해 주세요.',
  new_code:'코드가 만료됐거나 사용되었습니다. 새 코드를 받아 주세요.',
  code:'인증번호를 확인해 주세요. 5회 틀리면 재발급이 필요합니다.',
  email_required:'등록된 회사 이메일이 필요합니다. 계정 정보를 확인해 주세요.',
  mail:'인증메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.',
  expired:'인증 시간이 지났습니다. 다시 시도해 주세요.',
  stale:'서명 대상이 변경됐습니다. 새로고침 후 내용을 다시 확인해 주세요.',
  passkey_required:'내 이름 → 간편 로그인 등록에서 패스키를 먼저 등록하세요.',
  local:'등록한 브라우저에서 이용하세요. 기기를 바꿨다면 비밀번호 로그인 후 다시 등록해 주세요.',
  storage:'이 브라우저에서 저장할 수 없습니다. 개인 정보 보호 모드와 저장 설정을 확인해 주세요.'
 };
 const message=e=>note[e?.message]||(['NotAllowedError','AbortError'].includes(e?.name)?'인증을 취소했거나 시간이 지났습니다.':e?.name==='InvalidStateError'?'기기에 저장된 패스키를 확인해 주세요.':'인증을 완료하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.');
 const requireSupport=()=>{if(!available())throw Error('unsupported')};
 function owner(u){
  const a=window.enlCurrentActor(u),d=window.enlDeviceAuth;
  if(!a||!d.validFor(a)||window.enlCurrentActor()?.id!==a.id)throw Error('session');
  return {identity:a,deviceSession:d.active().token};
 }
 async function api(action,params={},u){
  const auth=u?owner(u):null;
  const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-enl-app':'incident-report-v2'},
   body:JSON.stringify({...params,action,...auth}),cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(20000)});
  const data=await res.json();
  if(u&&owner(u).deviceSession!==auth.deviceSession)throw Error('session');
  if(!res.ok||!data.ok)throw Error(data.message);
  return data;
 }
 const vault=id=>'enl.passkey.v1.'+id;
 const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
 const key=unlock=>crypto.subtle.importKey('raw',bytes(unlock),'AES-GCM',false,['encrypt','decrypt']);
 // Local ciphertext and the server-held random key are deliberately separated.
 async function seal(u,id,unlock){
  const proof=u.role==='field'?u.pinHash:u.passwordHash;
  if(!proof)throw Error('session');
  const iv=crypto.getRandomValues(new Uint8Array(12)),enc=new TextEncoder();
  const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(id)},await key(unlock),enc.encode(proof));
  try{localStorage.setItem(vault(id),JSON.stringify({iv:[...iv],proof:[...new Uint8Array(sealed)]}))}catch{throw Error('storage')}
 }
 async function login(live){
  requireSupport();
  const {nonce,options}=await api('login_start');
  if(!live())return;
  const response=await SimpleWebAuthnBrowser.startAuthentication({optionsJSON:options});
  if(!live())return;
  const deviceKey=window.enlDeviceAuth.deviceKey('passkey');
  const data=await api('login_finish',{nonce,response,deviceKey});
  if(data.person)return {data};
  try{
   const {iv,proof}=JSON.parse(localStorage.getItem(vault(response.id)));
   const hash=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(iv),additionalData:new TextEncoder().encode(response.id)},await key(data.unlock),new Uint8Array(proof));
   return {data,proof:new TextDecoder().decode(hash)};
  }catch{throw Error('local')}
 }
 function askConsent(info,doc){
  const {terms,person,affiliation}=info;
  const {d,body,q}=panel('전자서명 이용 동의',affiliation+' · '+person);
  d.classList.add('pk-consent');
  const duty=doc.kind==='closing'?({author:'작성',chief:'확인',safety:'검토'})[doc.stage]:doc.decision==='reject'?'반려':doc.decision==='approve'?'승인':'서명';
  body.innerHTML='<div class="pk-once">최초 1회만 동의해 주세요.</div><section></section>'+
   '<form><label class="pk-check"><input type="checkbox" required autocomplete="off"><span>위 내용을 읽고 전자서명 이용에 동의합니다.</span></label>'+
   '<div class="pk-buttons"><button type="button" data-cancel>취소</button><button type="submit" class="pk-primary" disabled>동의하고 서명하기</button></div></form>';
  q('section').textContent=terms.text;
  const check=q('input'),submit=q('[type=submit]');
  if(doc.kind==='closing'||doc.decision)submit.textContent='동의하고 자필서명';
  const hint=q('[role=status]');
  hint.textContent='패스키 인증 후 '+(duty==='서명'?'문서 서명':duty+' 서명')+'과 동의가 함께 저장됩니다.';
  check.checked=false;
  check.onchange=()=>{submit.disabled=!check.checked};
  return new Promise((resolve,reject)=>{
   d.addEventListener('close',()=>{if(d.returnValue!=='accepted')reject(Error('consent_cancel'))},{once:true});
   q('[data-cancel]').onclick=()=>d.close();
   q('form').onsubmit=e=>{
    e.preventDefault();
    if(!d.open||submit.disabled||!check.checked)return;
    submit.disabled=true;
    resolve({checked:true,scope:info.scope,version:terms.version,digest:terms.digest});
    d.close('accepted');
   };
  });
 }
 function drawInk(u,doc){
  const duty=doc.kind==='closing'?({author:'작성',chief:'확인',safety:'검토'})[doc.stage]:doc.decision==='reject'?'반려':'승인';
  const {d,body,q,status}=panel('사고보고 '+duty+' 서명',u.name+' · '+(u.position||u.jobTitle||duty));
  d.classList.add('pk-ink');
  body.innerHTML='<p>아래 칸에 직접 서명해 주세요. 패스키 인증 후 '+(doc.decision==='reject'?'이번 반려 기록에 표시됩니다.':'이번 사고보고 결재란과 종결보고서 PDF에 표시됩니다.')+'</p>'+
   '<canvas width="1000" height="460" aria-label="손가락이나 펜으로 서명하는 칸"></canvas>'+
   '<div class="pk-edit"><button data-undo>한 획 취소</button><button data-erase>다시 쓰기</button></div>'+
   '<div class="pk-buttons"><button data-cancel>취소</button><button class="pk-primary" disabled>패스키로 서명</button></div>';
  const pad=q('canvas'),undo=q('[data-undo]'),erase=q('[data-erase]'),submit=q('.pk-primary'),ink=[];
  let pointer=null,points=0,overflow=false;
  function repaint(){
   const ok=window.ENLApprovalSheet.paintInk(pad,ink);
   undo.disabled=erase.disabled=pointer!==null||!ink.length;
   submit.disabled=!ok||overflow||pointer!==null;
   status.textContent=overflow?'입력 한도를 넘었습니다. 한 획을 취소하거나 다시 써 주세요.':!ok&&ink.length&&pointer===null?'조금 더 크게 서명해 주세요.':'';
  }
  function point(e){
   if(e.pointerId!==pointer||overflow)return;
   const r=pad.getBoundingClientRect(),a=ink.at(-1);
   const x=Math.round(1000*Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)));
   const y=Math.round(460*Math.max(0,Math.min(1,(e.clientY-r.top)/r.height)));
   if(a.length&&Math.hypot(x-a.at(-2),y-a.at(-1))<2)return;
   if(points>=3500)overflow=true;
   else{a.push(x,y);points++}
   repaint();
  }
  pad.onpointerdown=e=>{
   if(pointer!==null||!e.isPrimary||e.button!==0||overflow)return;
   if(points>=3500||ink.length>=64){overflow=true;repaint();return}
   e.preventDefault();pad.setPointerCapture(e.pointerId);pointer=e.pointerId;ink.push([]);point(e);
  };
  pad.onpointermove=point;
  pad.onpointerup=e=>{if(e.pointerId===pointer){point(e);pointer=null;repaint()}};
  function pop(){points-=(ink.pop()?.length||0)/2;overflow=false;repaint()}
  pad.onpointercancel=pad.onlostpointercapture=e=>{if(e.pointerId===pointer){pointer=null;pop()}};
  undo.onclick=pop;erase.onclick=()=>{ink.length=0;points=0;overflow=false;repaint()};
  repaint();
  return new Promise((resolve,reject)=>{
   d.addEventListener('close',()=>{if(d.returnValue!=='signed')reject(Error('ink_cancel'))},{once:true});
   q('[data-cancel]').onclick=()=>d.close();
   submit.onclick=()=>{
    if(!d.open||submit.disabled)return;
    submit.disabled=true;resolve(ink);d.close('signed');
   };
  });
 }
 async function sign(u,doc){
  requireSupport();
  const incident=doc.kind==='closing'||['approve','reject'].includes(doc.decision);
  const request={...doc,consentUI:1,inkUI:1,confirm:true},session=owner(u).deviceSession;
  let result=await api('sign_start',request,u);
  if(result.needsConsent||result.needsInk){
   if(result.needsConsent)request.acceptance=await askConsent(result,request);
   if(owner(u).deviceSession!==session)throw Error('session');
   if(incident){
    if(!window.ENLApprovalSheet?.paintInk)throw Error('update_required');
    request.ink=await drawInk(u,doc);
    if(owner(u).deviceSession!==session)throw Error('session');
   }
   result=await api('sign_start',request,u);
  }
  if(incident&&(!request.ink||!result.inkBound))throw Error('update_required');
  const {registered,nonce,options}=result;
  if(!registered)throw Error('passkey_required');
  const response=await SimpleWebAuthnBrowser.startAuthentication({optionsJSON:options});
  if(owner(u).deviceSession!==session)throw Error('session');
  return (await api('sign_finish',{nonce,response},u)).ticket;
 }
 const icon='<svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="6" r="3.6"/><path d="M1.5 20v-2.5c0-6.5 10-6.5 11-2.5M12 20H2"/><circle cx="18" cy="10" r="3.5"/><path d="M18 13.5v4l2 2-2 2-2-2V14"/></svg>';
 function panel(title,name){
  const d=document.createElement('dialog');
  d.className='enl-pk';d.setAttribute('aria-label',title);
  d.innerHTML=`<div class="pk-head"><i>${icon}</i><div><strong>${title}</strong><small></small></div><button aria-label="닫기" data-close>×</button></div><div class="pk-main"></div><div role="status" aria-live="polite"></div>`;
  const q=s=>d.querySelector(s),body=q('.pk-main'),status=q('[role=status]');
  q('small').textContent=name;
  let busy=false;
  q('[data-close]').onclick=()=>d.close();
  d.onclose=()=>d.remove();
  document.body.append(d);d.showModal();
  async function run(f){
   if(busy||!d.open)return;
   busy=true;body.inert=true;status.textContent='확인 중입니다.';
   try{await f()}catch(e){status.textContent=message(e)}finally{busy=false;body.inert=false}
  }
  function done(title,text){
   body.innerHTML='<h3></h3><p></p><button class="pk-primary">확인</button>';
   q('h3').textContent=title;q('p').textContent=text;status.textContent='';
   q('.pk-primary').onclick=()=>d.close();
  }
  return {q,d,body,status,run,done};
 }
 const dateKR=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
 const stamp=v=>new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const target=p=>p?{worker:p.personnel_id,workerName:p.name,workerSite:p.site_id}:{};
 async function setup(u,p,ui,next){
  const {d,q,body,status,run}=ui,a=target(p);
  const rec=await api('enrollment_status',a,u);
  if(!d.open)return;
  const worker=u.role==='worker';
  const reopen=()=>{d.close();next()};
  if(rec.prior&&(!rec.job?.approved||p&&!rec.job.own)){
   const waiting=rec.job&&rec.job.approved===null;
   const request=!waiting&&(p?u.role==='field':!worker);
   body.innerHTML='<p class="pk-state">'+(rec.active?'패스키 등록됨':'이전 등록 이력 있음')+'</p><p>'+
    (waiting?'안전관리자 승인 대기 중입니다. 승인 후 다시 열어 주세요.':rec.job?.approved?'신청한 현장관리자가 코드를 발급할 수 있습니다.':(rec.job?'요청이 반려됐습니다. ':'')+(request?'요청은 24시간 동안 유효합니다. 승인 후 본인 인증을 마쳐 주세요.':'재등록·해제는 소속 현장관리자가 대면 확인 후 신청합니다.'))+'</p>';
   if(request){
    body.insertAdjacentHTML('beforeend',(p?'<label class="pk-check"><input type="checkbox">대면으로 본인을 확인했습니다.</label>':'')+'<button class="pk-primary" data-op="replace">재등록 승인 요청</button>'+(rec.active?'<button class="pk-remove" data-op="remove">해제 승인 요청</button>':''));
    body.querySelectorAll('[data-op]').forEach(b=>b.onclick=()=>run(async()=>{
     if(p&&!q('input').checked){status.textContent='대면 확인이 필요합니다.';return}
     if(!confirm(rec.name+' 님의 '+b.textContent+'을 진행할까요?')){status.textContent='';return}
     await api('recover',{...a,operation:b.dataset.op,inPerson:!!p},u);reopen();
    }));
   }
   status.textContent='';return;
  }
  return rec;
 }
 async function protectedAction(u,doc){
  const ticket=await sign(u,doc);
  return api('office',{...doc,ticket,confirm:true},u);
 }
 function showReport(u,ui,rows){
  const {body,q,status,d}=ui;
  status.textContent='';
  if(!rows.length){body.innerHTML='<p>기간 내 완료한 전자서명이 없습니다.</p>';return}
  d.classList.add('pk-wide');
  body.innerHTML='<p>서명 완료 '+rows.length+'건 · 한국 시간</p><div class="pk-tools"><button data-print>일괄 인쇄 / PDF 저장</button><button data-json>검증 기록 저장</button></div><p>개인정보가 포함됩니다. 업무용 보관 장소에만 저장하세요.</p>';
  const content=document.createElement('div');
  for(const r of rows){
   const v=JSON.parse(r.signed_source),b=r.binding,x=['executive','closing'].includes(b.type),title=b.type==='closing'?'사고보고서 · '+({author:b.path.substitute?'작성 (소장 대행)':'작성',chief:'확인',safety:'검토'}[b.path.stage]):x?'사고보고서 · '+(b.decision==='approve'?'승인':'반려')+' · '+b.round+'차':v.title;
   const details=x?[v.siteName||v.siteId,v.title||v.eventType,v.occurredAt,v.reportDetails?.incidentHow||v.reportDetails?.incidentContent,v.corrective?.planDetail,v.corrective?.actionDetail,b.note].filter(Boolean).join('\n'):v.content;
   const tag=x?'사고보고':({tbm:'TBM',risk:'위험성평가',education:'안전보건교육',opinion:'종사자 의견청취'}[v.category]||'서명');
   const article=document.createElement('article');
   const line=(label,value)=>'<div><b>'+label+'</b>　'+esc(value)+'</div>';
   article.innerHTML='<small>이앤엘　/　전자서명 증빙　·　'+tag+'</small><h3>'+esc(title)+'</h3>'+
    line('서명자',r.signer+' · '+r.affiliation)+line('서명 시각',stamp(r.consumed_at))+line('문서 번호',b.id)+
    line(r.evidence?.method==='password'?'통합앱 비밀번호 확인':'패스키 확인',stamp(r.verified_at))+(r.terms_text?line('전자서명 이용 동의',r.version+' · '+stamp(r.received_at))+line('최초 서명 문서',r.first_document)+(r.first_signature?'<b>이 문서에 서명하면서 최초 동의함</b>':'')+'<section class="pk-terms-copy">'+esc(r.terms_text)+'</section>':line('기존 동의서',r.version+' · '+String(r.signed_on).slice(0,10)+' · 등록자 '+r.collector_name))+
    line('동의 기록 번호',r.consent_id)+line('문서 SHA-256',b.digest)+line('동의 내용 SHA-256',r.fingerprint)+
    '<h4>'+(x?'결재 정보 요약 · 원문은 검증 기록에 포함':'서명 문서 내용')+'</h4><section>'+esc(details)+'</section>'+
    '<h4>등록 및 승인 이력</h4>'+ (r.registration||[]).map(i=>line(({face_code:'대면 코드',mail_code:'메일 코드',register:'등록',remove:'해제',replace:'교체'})[i.event]||i.event,stamp(i.time))).join('')+
    (r.recovery||[]).map(h=>line(h.operation==='remove'?'해제':'재등록',h.requester+' → '+(h.reviewer||'대기')+(h.reviewed?' · '+(h.approved?'승인':'반려')+' '+stamp(h.reviewed):''))).join('');
   if(x&&r.evidence?.payload){
    const ink=JSON.parse(r.evidence.payload)[5];
    if(ink){
     const img=document.createElement('img');
     img.src=window.ENLApprovalSheet.inkImage(ink);img.alt='자필서명';
     img.style.cssText='display:block;width:160px;height:72px;object-fit:contain';
     article.querySelector('div').append(img);
    }
   }
   if(!r.terms_text){
   const view=document.createElement('button');view.textContent='이전 동의서 확인';
   view.onclick=()=>ui.run(async()=>{
    const data=await protectedAction(u,{kind:'scan',id:r.consent_id});
    if(data.fingerprint!==r.fingerprint)throw Error('stale');
    const img=document.createElement('img');img.alt='자필 동의서';img.src=data.scan;img.style.width='100%';view.replaceWith(img);status.textContent='';
   });article.append(view);
   }
   content.append(article);
  }
  content.className='pk-evidence';body.append(content);
  q('[data-print]').onclick=()=>{
   const w=window.open('','_blank');if(!w){status.textContent='인쇄를 위해 팝업을 허용하세요.';return}
   const doc=w.document;doc.title='이앤엘 전자서명 증빙';
   const style=doc.createElement('style');style.textContent='@page{size:A4;margin:16mm}body{font:11pt/1.65 sans-serif;color:#153453;overflow-wrap:anywhere}article+article{break-before:page}h3{font-size:17pt;border-bottom:2px solid #195487;padding-bottom:10px}small,h4,b{color:#175584}section{white-space:pre-wrap}div{break-inside:avoid}button{display:none}img{display:block;break-before:page;max-height:250mm;object-fit:contain}';
   doc.head.append(style);doc.body.append(content.cloneNode(true));w.opener=null;
   const images=[...doc.querySelectorAll('img[alt="자필서명"]')];
   if(!images.length){w.focus();w.print();return}
   Promise.all(images.map(img=>img.decode())).then(()=>{if(!w.closed){w.focus();w.print()}}).catch(()=>{w.close();status.textContent='서명을 불러오지 못해 인쇄를 보류했습니다. 다시 시도해 주세요.'});
  };
  q('[data-json]').onclick=()=>{
   const link=document.createElement('a');link.download='ENL-signatures-'+dateKR()+'.json';
   link.href=URL.createObjectURL(new Blob([JSON.stringify(rows)],{type:'application/json'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
 }
 function center(u){
  const ui=panel('전자서명 관리',u.name),{body,q,d,status,run}=ui;
  body.innerHTML='<button class="pk-primary" data-review>재등록·해제 승인</button><hr><h3>서명 증빙 일괄 출력</h3><p>근로자 서명 및 사고보고 결재와 최초 동의 기록을 서명일 기준으로 조회합니다.</p><form class="pk-period"><label>시작일<input type="date" required name="from" value="'+dateKR().slice(0,8)+'01"></label><label>종료일<input type="date" required name="to" value="'+dateKR()+'"></label><button class="pk-primary">패스키 인증 후 조회</button></form>';
  q('form').onsubmit=e=>{e.preventDefault();const x=Object.fromEntries(new FormData(e.target));run(async()=>{
   if(x.from>x.to||Date.parse(x.to)-Date.parse(x.from)>31*86400000)throw Error('narrow');
   showReport(u,ui,(await protectedAction(u,{kind:'export',...x})).rows);
  })};
  q('[data-review]').onclick=()=>run(async()=>{
   const {rows}=await api('queue',{},u);status.textContent='';
   body.innerHTML='<p>'+(rows.length?'대상자와 신청 내역을 확인하고 패스키로 처리하세요.':'승인 대기 중인 요청이 없습니다.')+'</p>';
   for(const r of rows){
    const block=document.createElement('article');body.append(block);
    block.innerHTML='<b>'+esc(r.affiliation)+' · '+esc(r.person)+' / '+(r.operation==='remove'?'해제':'재등록')+'</b><p>요청자 '+esc(r.requested_by)+'<br>'+stamp(r.requested_at)+'</p><button>승인</button> <button>반려</button>';
    block.querySelectorAll('button').forEach((button,i)=>button.onclick=()=>run(async()=>{
     if(!confirm(r.person+' 님의 요청을 '+button.textContent+'할까요?')){status.textContent='';return}
     await protectedAction(u,{kind:'review',id:r.id,approve:!i});block.remove();status.textContent='처리했습니다.';
    }));
   }
  });
 }
 function issue(u,p){
  const ui=panel('근로자 등록 코드',p.name+' · '+(p.job_title||'일반근로자'));
  const {q,d,body,status,run}=ui;
  run(async()=>{
   const rec=await setup(u,p,ui,()=>issue(u,p));if(!rec)return;
   status.textContent='';
  body.innerHTML='<p>대상자와 직접 만나 이름과 소속을 대조해 주세요. 코드는 본인에게만 보여 주세요.</p><label class="pk-check"><input type="checkbox">대면으로 본인을 확인했습니다.</label><button class="pk-primary" disabled>일회용 코드 발급</button>';
  q('input').onchange=e=>q('.pk-primary').disabled=!e.target.checked;
  q('.pk-primary').onclick=()=>run(async()=>{
   if(!q('input').checked)return;
   const res=await api('issue',{worker:p.personnel_id,workerName:p.name,workerSite:p.site_id,inPerson:true},u);
   body.innerHTML='<output></output><p>10분 안에 근로자 본인이 내 계정 → 간편 로그인 등록에서 입력하세요. 신청한 용도로 한 번만 사용할 수 있습니다.</p><button class="pk-primary">닫기</button>';
   q('output').textContent=res.code;status.textContent='닫으면 코드를 다시 볼 수 없습니다.';
   q('.pk-primary').onclick=()=>d.close();
   setTimeout(()=>{if(d.open)d.close()},600000);
  });
  });
 }
 function manage(u,updated){
  const worker=u.role==='worker';
  const ui=panel('간편 로그인 등록',u.name+' · '+(u.position||u.jobTitle||(worker?'일반근로자':'본사')));
  const {d,q,body,status,run,done}=ui;
  run(async()=>{
   const rec=await setup(u,null,ui,()=>manage(u,updated));if(!rec)return;
   const removeOnly=rec.job?.operation==='remove';
   const {registered,since}=await api('status',{},u);
   if(!d.open)return;
   body.innerHTML=`<p class="pk-state">${registered?'등록됨 · '+new Date(since).toLocaleDateString('ko-KR'):'등록 전'}</p>
    <p>${worker?'현장관리자 또는 안전관리자에게 대면 확인을 받고 등록 코드를 요청하세요.':'등록된 회사 이메일로 인증번호를 받아 주세요. 간편 로그인은 등록한 브라우저에서 이용할 수 있습니다.'}</p>
    <p>개인 기기에서만 등록하세요. ${worker?'근로자 서명에는 패스키가 필요합니다. ':''}${registered?'재등록하면 이전 패스키는 해제됩니다.':''}</p>
    <form><label>일회용 인증번호</label><div class="pk-code"><input aria-label="일회용 인증번호" required pattern="[0-9]{6}" maxlength="6" inputmode="numeric" autocomplete="one-time-code" placeholder="숫자 6자리">${worker?'':'<button type="button" data-mail>인증번호 받기</button>'}</div>
    <button class="pk-primary" type="submit" ${removeOnly?'hidden disabled':''}>${registered?'패스키 재등록':'패스키 등록하기'}</button>
    ${removeOnly?'<button class="pk-remove" type="submit" value="remove">간편 로그인 해제</button>':''}</form>`;
   status.textContent='';
   if(!worker)q('[data-mail]').onclick=()=>run(async()=>{
    await api('email',{},u);status.textContent='회사 이메일로 보냈습니다. 10분 안에 입력하세요.';
   });
   q('form').onsubmit=e=>{
    e.preventDefault();
    const remove=removeOnly,code=q('input').value;
    if(remove&&!confirm('간편 로그인을 해제할까요? 패스키로 서명한 기록은 그대로 유지됩니다.'))return;
    run(async()=>{
     if(remove){
      const r=await api('remove',{code},u);
      localStorage.removeItem(vault(r.id));done('패스키를 해제했습니다.','다음 로그인부터 비밀번호를 입력하세요.');
     }else{
      requireSupport();
      const {options,nonce,unlock}=await api('register_start',{code},u);
      if(!d.open)return;
      const response=await SimpleWebAuthnBrowser.startRegistration({optionsJSON:options});
      if(!d.open)return;
      if(unlock)await seal(u,response.id,unlock);
      const r=await api('register_finish',{nonce,response},u);
      if(r.replaced)localStorage.removeItem(vault(r.replaced));
      done('패스키를 등록했습니다.','다음부터 로그인 화면에서 간편 로그인을 누르고 기기 잠금을 해제하세요.');
     }
     updated?.();
    });
   };
  });
 }
 function guide(){
  const {q,body,d}=panel('간편 로그인','처음 등록하는 방법');
  body.innerHTML='<ol><li>비밀번호로 로그인합니다.</li><li>상단의 <b>내 이름 → 간편 로그인 등록</b>을 누릅니다.</li><li>본사와 현장관리자는 회사 이메일로 인증합니다. 근로자는 관리자에게 직접 본인 확인을 받고 등록 코드를 입력합니다.</li><li>개인 기기에서 지문, 얼굴 또는 잠금번호로 패스키를 등록합니다.</li><li>첫 문서에 서명할 때 전자서명 이용에 동의합니다.</li></ol><button class="pk-primary">확인</button>';
  q('.pk-primary').onclick=()=>d.close();
 }
 window.enlPasskeys={center,guide,login,issue,manage,sign,message,icon};
})();
