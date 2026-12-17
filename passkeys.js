(()=>{
 'use strict';
 const endpoint='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-passkeys';
 const available=()=>location.origin==='https://safety.enlife.co.kr'&&window.isSecureContext&&window.PublicKeyCredential&&window.SimpleWebAuthnBrowser;
 const note={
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
  passkey_required:'패스키 인증이 필요합니다. 화면을 새로고침해 주세요.',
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
  if(!registered)return '';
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
 function issue(u,p){
  const {q,d,body,status,run}=panel('근로자 등록 코드 발급',p.name+' · '+(p.job_title||'일반근로자'));
  body.innerHTML='<p>대상자와 직접 만나 이름과 소속을 대조해 주세요. 코드는 본인에게만 보여 주세요.</p><label class="pk-check"><input type="checkbox">대면으로 본인을 확인했습니다.</label><button class="pk-primary" disabled>일회용 코드 발급</button>';
  q('input').onchange=e=>q('.pk-primary').disabled=!e.target.checked;
  q('.pk-primary').onclick=()=>run(async()=>{
   if(!q('input').checked)return;
   const res=await api('issue',{worker:p.personnel_id,workerName:p.name,workerSite:p.site_id,inPerson:true},u);
   body.innerHTML='<output></output><p>10분 안에 근로자 본인이 내 계정 → 간편 로그인 등록에서 입력하세요. 등록 또는 해제에 한 번만 사용할 수 있습니다.</p><button class="pk-primary">닫기</button>';
   q('output').textContent=res.code;status.textContent='닫으면 코드를 다시 볼 수 없습니다.';
   q('.pk-primary').onclick=()=>d.close();
   setTimeout(()=>{if(d.open)d.close()},600000);
  });
 }
 function manage(u,updated){
  const worker=u.role==='worker';
  const {d,q,body,status,run,done}=panel('간편 로그인 등록',u.name+' · '+(u.position||u.jobTitle||(worker?'일반근로자':'본사')));
  run(async()=>{
   const {registered,since}=await api('status',{},u);
   if(!d.open)return;
   body.innerHTML=`<p class="pk-state">${registered?'등록됨 · '+new Date(since).toLocaleDateString('ko-KR'):'등록 전'}</p>
    <p>${worker?'현장관리자 또는 안전관리자에게 대면 확인을 받고 등록 코드를 요청하세요.':'등록된 회사 이메일로 인증번호를 받아 주세요. 간편 로그인은 등록한 브라우저에서 이용할 수 있습니다.'}</p>
    <p>개인 기기에서만 등록하세요. ${worker||u.role==='executive'?'등록 후 서명·결재에는 패스키가 필요합니다. ':''}${registered?'재등록하면 이전 패스키는 해제됩니다.':''}</p>
    <form><label>일회용 인증번호</label><div class="pk-code"><input aria-label="일회용 인증번호" required pattern="[0-9]{6}" maxlength="6" inputmode="numeric" autocomplete="one-time-code" placeholder="숫자 6자리">${worker?'':'<button type="button" data-mail>인증번호 받기</button>'}</div>
    <button class="pk-primary" type="submit">${registered?'패스키 재등록':'패스키 등록하기'}</button>
    ${registered?'<button class="pk-remove" type="submit" value="remove">간편 로그인 해제</button>':''}</form>`;
   status.textContent='';
   if(!worker)q('[data-mail]').onclick=()=>run(async()=>{
    await api('email',{},u);status.textContent='회사 이메일로 보냈습니다. 10분 안에 입력하세요.';
   });
   q('form').onsubmit=e=>{
    e.preventDefault();
    const remove=e.submitter?.value==='remove',code=q('input').value;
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
  body.innerHTML='<ol><li>비밀번호로 로그인합니다.</li><li>상단의 <b>내 이름 → 간편 로그인 등록</b>을 누릅니다.</li><li>본사와 현장관리자는 회사 이메일로 인증합니다. 근로자는 관리자에게 직접 본인 확인을 받고 등록 코드를 입력합니다.</li><li>개인 기기에서 지문, 얼굴 또는 잠금번호로 패스키를 등록합니다.</li></ol><button class="pk-primary">확인</button>';
  q('.pk-primary').onclick=()=>d.close();
 }
 window.enlPasskeys={guide,login,issue,manage,sign,message,icon};
})();
