(()=>{
 'use strict';
 const endpoint='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-passkeys';
 const available=()=>location.origin==='https://safety.enlife.co.kr'&&window.isSecureContext&&window.PublicKeyCredential&&window.SimpleWebAuthnBrowser;
 const note={
  narrow:'조회 기간을 줄여 주세요. 한 번에 최대 32일, 1,000건까지 가능합니다.',
  photo:'글자가 선명한 동의서 사진을 선택하세요. 짧은 변 650픽셀 이상, 20MB 이하가 필요합니다.',
  paper_invalid:'작성일과 동의서를 확인하세요. 이미 등록한 동의서는 교체할 수 없습니다.',
  paper_needed:'내 이름 → 간편 로그인 등록에서 자필 동의서를 먼저 등록하세요.',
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
  passkey_required:'내 이름 → 간편 로그인 등록에서 동의서와 패스키를 먼저 등록하세요.',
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
 async function sign(u,doc){
  const {registered,nonce,options}=await api('sign_start',{...doc,confirm:true},u);
  if(!registered)throw Error('passkey_required');
  requireSupport();
  const response=await SimpleWebAuthnBrowser.startAuthentication({optionsJSON:options});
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
 const template='<a class="pk-template" href="signature-consent.html?v=1" target="_blank" rel="noopener">자필 이용 동의서 인쇄 · PDF 저장 ↗</a>';
 const target=p=>p?{worker:p.personnel_id,workerName:p.name,workerSite:p.site_id}:{};
 async function scan(file){
  if(!file||!file.type.startsWith('image/')||file.size>20000000)throw Error('photo');
  const url=URL.createObjectURL(file),img=new Image();
  try{
   img.src=url;await img.decode();
   if(Math.min(img.width,img.height)<650)throw Error('photo');
   const c=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(img.width,img.height));
   c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);
   const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
   for(const quality of [.88,.8,.72]){const out=c.toDataURL('image/jpeg',quality);if(out.length<=1250000)return out}
   throw Error('photo');
  }catch{throw Error('photo')}finally{URL.revokeObjectURL(url)}
 }
 async function setup(u,p,ui,next){
  const {d,q,body,status,run}=ui,a=target(p);
  const rec=await api('paper_status',a,u);
  if(!d.open)return;
  const worker=u.role==='worker';
  const reopen=()=>{d.close();next()};
  if(!rec.original){
   body.innerHTML=template+(worker?'<p>양식에 자필로 서명한 후 현장관리자에게 제출해 주세요. 등록 코드는 대면 확인 후 받을 수 있습니다.</p>':
   '<p>종이 원본에 본인과 확인자가 서명한 뒤 전체 면을 촬영하세요. 신분증은 첨부하지 마세요.</p><form class="pk-paper"><label>동의서 작성일<input type="date" required max="'+dateKR()+'"></label><label>서명한 동의서 사진<input type="file" required accept="image/*"></label><img hidden alt="제출할 동의서"><label class="pk-check"><input type="checkbox" required>성명과 서명, 동의 표시를 확인했습니다.</label><button class="pk-primary">동의서 등록</button></form>');
   if(!worker){
    let photo;
    q('[type=file]').onchange=e=>run(async()=>{
     photo=null;q('img').hidden=true;
     photo=await scan(e.target.files[0]);q('img').src=photo;q('img').hidden=false;status.textContent='전체 내용과 서명이 선명한지 확인하세요.';
    });
    q('form').onsubmit=e=>{e.preventDefault();run(async()=>{
     if(!photo)throw Error('photo');
     if(!confirm(rec.site+' · '+rec.name+' 님의 동의서를 등록할까요? 등록 후 직접 교체할 수 없습니다.')){status.textContent='';return}
     await api('paper',{...a,scan:photo,version:rec.version,day:q('[type=date]').value,accept:true},u);reopen();
    })};
   }
   status.textContent='최초 1회 · '+rec.version;
   return;
  }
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
   status.textContent='동의서 등록 완료 · '+rec.version;return;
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
  if(!rows.length){body.innerHTML='<p>기간 내 패스키로 완료한 전자서명이 없습니다.</p>';return}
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
    line('패스키 확인',stamp(r.verified_at))+line('자필 동의서',r.version+' · '+String(r.signed_on).slice(0,10)+' · 등록자 '+r.collector_name)+
    line('동의서 번호',r.consent_id)+line('문서 SHA-256',b.digest)+line('동의서 SHA-256',r.fingerprint)+
    '<h4>'+(x?'결재 정보 요약 · 원문은 검증 기록에 포함':'서명 문서 내용')+'</h4><section>'+esc(details)+'</section>'+
    '<h4>등록 및 승인 이력</h4>'+ (r.registration||[]).map(i=>line(({face_code:'대면 코드',mail_code:'메일 코드',register:'등록',remove:'해제',replace:'교체'})[i.event]||i.event,stamp(i.time))).join('')+
    (r.recovery||[]).map(h=>line(h.operation==='remove'?'해제':'재등록',h.requester+' → '+(h.reviewer||'대기')+(h.reviewed?' · '+(h.approved?'승인':'반려')+' '+stamp(h.reviewed):''))).join('');
   const view=document.createElement('button');view.textContent='자필 동의서 확인';
   view.onclick=()=>ui.run(async()=>{
    const data=await protectedAction(u,{kind:'scan',id:r.consent_id});
    if(data.fingerprint!==r.fingerprint)throw Error('stale');
    const img=document.createElement('img');img.alt='자필 동의서';img.src=data.scan;img.style.width='100%';view.replaceWith(img);status.textContent='';
   });article.append(view);
   content.append(article);
  }
  content.className='pk-evidence';body.append(content);
  q('[data-print]').onclick=()=>{
   const w=window.open('','_blank');if(!w){status.textContent='인쇄를 위해 팝업을 허용하세요.';return}
   const doc=w.document;doc.title='이앤엘 전자서명 증빙';
   const style=doc.createElement('style');style.textContent='@page{size:A4;margin:16mm}body{font:11pt/1.65 sans-serif;color:#153453;overflow-wrap:anywhere}article+article{break-before:page}h3{font-size:17pt;border-bottom:2px solid #195487;padding-bottom:10px}small,h4,b{color:#175584}section{white-space:pre-wrap}div{break-inside:avoid}button{display:none}img{display:block;break-before:page;max-height:250mm;object-fit:contain}';
   doc.head.append(style);doc.body.append(content.cloneNode(true));w.opener=null;w.focus();w.print();
  };
  q('[data-json]').onclick=()=>{
   const link=document.createElement('a');link.download='ENL-signatures-'+dateKR()+'.json';
   link.href=URL.createObjectURL(new Blob([JSON.stringify(rows)],{type:'application/json'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
 }
 function center(u){
  const ui=panel('전자서명 관리',u.name),{body,q,d,status,run}=ui;
  body.innerHTML=template+'<button class="pk-primary" data-review>재등록·해제 승인</button><hr><h3>서명 증빙 일괄 출력</h3><p>근로자 서명과 사고보고서 경영진 결재를 서명일 기준으로 조회합니다.</p><form class="pk-paper"><label>시작일<input type="date" required name="from" value="'+dateKR().slice(0,8)+'01"></label><label>종료일<input type="date" required name="to" value="'+dateKR()+'"></label><button class="pk-primary">패스키 인증 후 조회</button></form>';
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
  const ui=panel('동의서 · 등록 코드',p.name+' · '+(p.job_title||'일반근로자'));
  const {q,d,body,status,run}=ui;
  run(async()=>{
   const rec=await setup(u,p,ui,()=>issue(u,p));if(!rec)return;
   status.textContent='자필 동의서 등록 완료';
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
    <p>개인 기기에서만 등록하세요. ${worker||u.role==='executive'?'서명·결재에는 패스키가 필요합니다. ':''}${registered?'재등록하면 이전 패스키는 해제됩니다.':''}</p>
    <form><label>일회용 인증번호</label><div class="pk-code"><input aria-label="일회용 인증번호" required pattern="[0-9]{6}" maxlength="6" inputmode="numeric" autocomplete="one-time-code" placeholder="숫자 6자리">${worker?'':'<button type="button" data-mail>인증번호 받기</button>'}</div>
    <button class="pk-primary" type="submit" ${removeOnly?'hidden disabled':''}>${registered?'패스키 재등록':'패스키 등록하기'}</button>
    ${removeOnly?'<button class="pk-remove" type="submit" value="remove">간편 로그인 해제</button>':''}</form>`;
   status.textContent='자필 동의서 등록 완료';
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
  body.innerHTML='<ol><li>비밀번호로 로그인합니다.</li><li>상단의 <b>내 이름 → 간편 로그인 등록</b>을 누릅니다.</li><li>자필 이용 동의서를 작성해 제출합니다.</li><li>본사와 현장관리자는 회사 이메일로 인증합니다. 근로자는 관리자에게 직접 본인 확인을 받고 등록 코드를 입력합니다.</li><li>개인 기기에서 지문, 얼굴 또는 잠금번호로 패스키를 등록합니다.</li></ol><button class="pk-primary">확인</button>';
  q('.pk-primary').onclick=()=>d.close();
 }
 window.enlPasskeys={center,guide,login,issue,manage,sign,message,icon};
})();
