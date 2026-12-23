/* E&L Accident Report App v4.1.1 - authoritative authentication */
(function(){
  'use strict';
  const VERSION='4.7.3-r2-demo-suspended';
  // Reopen only after restoring the two entry pages; see docs/disabled-demo/README.md.
  const DEMO_ENABLED=false;
  const LOGIN_API='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-login-v411';
  const CLIENT='incident-report-v2';
  const MANAGER_POSITIONS=['현장소장','파트장','서무'];
  const norm=v=>String(v||'').replace(/\s+/g,'').trim().toLocaleLowerCase('ko-KR');
  const roleNorm=v=>String(v||'')==='final'?'manager':String(v||'');
  const ex=v=>typeof esc==='function'?esc(v):String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const siteLabel=id=>{try{return siteById?.(id)?.name||window.ENL_SITE_DIRECTORY?.find(s=>String(s.id)===String(id))?.name||id||'-'}catch(e){return id||'-'}};
  const deployedVersion=()=>document.querySelector('meta[name="enl-build"]')?.content||VERSION;

  const restoredUser=session?.worker||session?.manager||(session?.userId&&userById(session.userId));
  if(restoredUser&&!window.enlDeviceAuth.validFor(restoredUser)){
    window.enlClearRefreshSession?.('device_login_required');session=null;
  }
  currentUser=function(){
    try{
      if(session?.worker)return session.worker;
      if(session?.manager){if(session.manager.role==='final')session.manager.role='manager';return session.manager}
      if(session?.userId&&typeof userById==='function'){const u=userById(session.userId);if(u?.role==='final')u.role='manager';return u}
    }catch(e){}
    return null;
  };
  roleName=function(role){const r=roleNorm(role);return r==='hq_worker'?'본사근로자':r==='worker'?'일반근로자':r==='field'?'현장관리':r==='safety'?'안전관리자':r==='executive'?'경영진':r==='manager'?'본사실무자':'사용자'};
  function actor(u=currentUser?.()){return u?{id:u.id||u.personnelId||u.username||'',name:u.name||'',role:roleNorm(u.role),position:u.position||u.jobTitle||'',siteId:u.siteId||''}:null}
  window.enlCurrentActor=actor;

  function withActorProof(body){
    if(!['sign_targets','sign_create','email_gate_manage','email_gate_set','hq_list','hq_upsert','personnel_import','personnel_pull','personnel_upsert','personnel_retire','personnel_delete'].includes(body?.action))return body;
    const u=currentUser?.(),id=String(body?.actor?.id||'');
    if(!id||String(u?.id||u?.personnelId||'')!==id)return body;
    let stored=null,local=null;
    try{const candidate=session?.manager||session?.worker;if(String(candidate?.id||candidate?.personnelId||'')===id)stored=candidate}catch(e){}
    try{local=(data?.users||[]).find(x=>String(x?.id||'')===id)}catch(e){}
    const passwordHash=String(u?.passwordHash||stored?.passwordHash||local?.passwordHash||'').trim();
    const pinHash=String(u?.pinHash||stored?.pinHash||local?.pinHash||(roleNorm(u?.role)==='field'?passwordHash:'')).trim();
    return {...body,actorPasswordHash:body.actorPasswordHash||passwordHash||undefined,actorPinHash:body.actorPinHash||pinHash||undefined};
  }

  window.enlAuthWithActorProof=withActorProof;

  async function api(body,timeout=18000){
    const ctl=typeof AbortController!=='undefined'?new AbortController():null;
    const timer=ctl?setTimeout(()=>ctl.abort(),timeout):null;
    try{
      const r=await fetch(LOGIN_API,{method:'POST',headers:{'Content-Type':'application/json','X-ENL-App':CLIENT},body:JSON.stringify(withActorProof(body)),signal:ctl?.signal,cache:'no-store'});
      const j=await r.json().catch(()=>({}));
      if(!r.ok||j?.ok===false){const err=new Error(j?.message||`http_${r.status}`);err.status=r.status;throw err}
      return j;
    }finally{if(timer)clearTimeout(timer)}
  }
  window.enlAuthApi=api;

  function css(){
    if(document.getElementById('auth411Css'))return;
    const s=document.createElement('style');s.id='auth411Css';s.textContent=`
    :root{--enl-blue:#1e5d91;--enl-deep:#174d78;--enl-line:#bfd8ea;--enl-text:#19354b;--enl-muted:#61798b}
    .login-page.login-v411{min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:18px 12px;background:linear-gradient(155deg,#f9fdff,#eaf6ff 50%,#dceffc);box-sizing:border-box}.login-v411 .login-card{width:min(620px,100%);background:#fff;border:1px solid #cfe2ef;border-radius:24px;padding:26px;box-shadow:0 18px 48px rgba(32,87,128,.13);box-sizing:border-box}.login-v411 .login-brand{display:flex;align-items:center;gap:14px;margin-bottom:20px}.login-v411 .logo{width:64px;height:64px;min-width:64px;border-radius:18px;background:var(--enl-blue);color:#fff;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:950}.login-v411 h1{margin:0;color:var(--enl-deep);font-size:27px;line-height:1.2}.login-v411 .login-brand p{margin:6px 0 0;color:var(--enl-muted);font-size:14px}.login-v411 label{display:grid;gap:8px}.login-v411 label>span{font-size:17px;color:#193f5c;font-weight:950}.login-v411 #loginName411,.login-v411 #loginPassword411{width:100%;min-height:64px;border:2px solid #aecde2;border-radius:14px;padding:0 16px;background:#fff;color:#17354c;font-size:22px;font-weight:800;box-sizing:border-box;outline:none}.login-v411 #loginName411:focus,.login-v411 #loginPassword411:focus{border-color:#4b90bf;box-shadow:0 0 0 4px rgba(85,157,205,.14)}.login411-status{min-height:27px;margin-top:8px;color:#5e7688;font-size:14px;font-weight:750}.login411-status.ok{color:#216b48}.login411-status.warn{color:#b3262e}.login411-status.err{color:#a33a3a}.login411-aff{margin-top:5px;border:2px solid #c3dceb;border-radius:16px;background:#f8fcff;overflow:hidden}.login411-aff.login411-aff-duplicate{border-color:#d9363e;background:#fffafa;box-shadow:0 0 0 3px rgba(217,54,62,.10)}.login411-aff.login411-aff-duplicate summary{background:#fff0f1;color:#a92028}.login411-duplicate-warning{padding:10px 12px 0;color:#b3262e;font-size:13px;line-height:1.45;font-weight:900}.login411-aff.login411-aff-duplicate .login411-aff-btn{border-color:#e6a7ab}.login411-aff.login411-aff-selected:not(.login411-aff-duplicate){border-color:#1e5d91;background:#f6fbff;box-shadow:0 0 0 3px rgba(30,93,145,.08)}.login411-aff.login411-aff-selected:not(.login411-aff-duplicate) summary{background:#eaf6ff;color:#174d78}.login411-summary-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.login411-summary-arrow{flex:0 0 auto;margin-left:8px}.login411-aff summary{min-height:56px;padding:0 15px;display:flex;align-items:center;justify-content:space-between;cursor:pointer;color:#1d557d;font-size:17px;font-weight:950;background:#edf8ff}.login411-list{display:grid;gap:9px;padding:12px}.login411-aff-btn{width:100%;min-height:70px;display:flex;align-items:center;justify-content:space-between;gap:12px;border:1.5px solid #bad5e7;border-radius:14px;background:#fff;padding:12px 14px;text-align:left;color:#1e405a}.login411-aff-btn b{display:block;font-size:19px;color:var(--enl-deep)}.login411-aff-btn small{display:block;margin-top:4px;color:#6a8191;font-size:13px;font-weight:750}.login411-pw{margin-top:12px;padding:14px;border:2px solid #9dc6e2;border-radius:16px;background:#f0f9ff}.login411-selected{margin-bottom:10px;color:#174d78;font-weight:900}.login411-submit{width:100%;min-height:58px;margin-top:12px;border:0;border-radius:14px;background:var(--enl-blue);color:#fff;font-size:19px;font-weight:950}.login411-note{margin-top:12px;text-align:center;color:#83939f;font-size:11px}.login411-demo-entry{grid-column:1/-1;grid-row:6;margin-top:8px;min-height:55px;display:flex;align-items:center;justify-content:space-between;gap:12px;background:#f3f9fd;border:1.5px dashed #95bfdc;color:#1e5d91;border-radius:13px;padding:11px 14px;text-decoration:none;font-size:13px;font-weight:900}.login411-demo-entry small{font-size:10px;font-weight:600;color:#678596;display:block;margin-top:3px}.login411-demo-entry:hover{background:#e8f5ff;border-color:#2f82b7}@media(max-width:560px){.login-page.login-v411{align-items:flex-start;padding:10px 7px}.login-v411 .login-card{padding:18px 13px;border-radius:18px}.login-v411 .logo{width:56px;height:56px;min-width:56px}.login-v411 h1{font-size:23px}.login-v411 #loginName411,.login-v411 #loginPassword411{min-height:60px;font-size:21px}}
    `;document.head.appendChild(s);
  }

  let lookupTimer=null,lookupSeq=0,selected=null;
  function status(msg,kind=''){const detail=document.querySelector('#firstDevice411 [data-feedback]');if(detail)detail.textContent=msg||'';const e=document.getElementById('loginStatus411');if(e){e.textContent=msg||'';e.className=`login411-status ${kind}`.trim()}}
  function clearChoice(){
    selected=null;showInitialHelp(null);
    const remember=document.getElementById('rememberPw411');if(remember){remember.disabled=true;remember.checked=false;}
    for(const id of ['loginEmail411','loginAff411','loginPwWrap411','loginIdentity411']){
      const el=document.getElementById(id);if(el){el.hidden=id!=='loginAff411';el.replaceChildren();if(id==='loginAff411')el.textContent='이름 입력 후 자동 표시';}
    }
  }
  async function lookup(force=false,identity=''){
    const nameField=document.getElementById('loginName411');
    if(!nameField)return;
    const name=nameField.value.trim(),seq=++lookupSeq;
    clearChoice();
    if(!name||(!force&&name.length<2)){status('등록된 이름을 입력해 주세요.');return;}
    status('등록된 계정을 확인하고 있습니다.');
    try{
      const r=await api({action:'lookup',name,fixedAccount:true,accountKey:identity,knownEmail:identity?(identity.includes('@')?identity:identity+'@enlife.co.kr'):''});
      if(seq!==lookupSeq||!nameField.isConnected||nameField.value.trim()!==name)return;
      if(r.jointSites?.length){
        const panel=document.getElementById('loginIdentity411');panel.hidden=false;
        status('겸임 중인 사업장을 선택해 주세요.');
        for(const site of r.jointSites){
          const b=document.createElement('button');b.type='button';b.className='login411-aff-btn';b.textContent=site.label;
          b.onclick=()=>lookup(true,site.accountKey);panel.append(b);
        }
        return;
      }
      if(r.workerChoices?.length){
        const panel=document.getElementById('loginIdentity411');panel.hidden=false;
        status('동명이인이 있습니다. 본인 소속을 선택해 주세요.');
        for(const choice of r.workerChoices){
          const b=document.createElement('button');b.type='button';b.className='login411-aff-btn';b.textContent=choice.label+' · 일반근로자';
          b.onclick=()=>lookup(true,choice.accountKey);panel.append(b);
        }
        if(r.otherAccounts){
          const b=document.createElement('button');b.type='button';b.className='login411-aff-btn';b.textContent='관리자 계정';
          b.onclick=()=>lookup(true,'staff');panel.append(b);
        }
        return;
      }
      if(r.ambiguous||r.options?.length>1){
        status('동명이인이 있습니다. 등록된 회사 이메일 또는 공통 사용자 ID로 본인을 구분해 주세요.');
        const panel=document.getElementById('loginIdentity411');panel.hidden=false;
        panel.innerHTML='<form><label>회사 이메일 또는 공통 사용자 ID<input required autocomplete="off"></label><button type="submit">본인 계정 확인</button></form>';
        panel.querySelector('form').onsubmit=ev=>{ev.preventDefault();lookup(true,panel.querySelector('input').value.trim())};return;
      }
      const o=r.options?.[0];if(!o){status('등록된 이름을 찾지 못했습니다.','err');return;}
      const needsVerification=!o.passwordOnly&&o.hasEmail&&o.emailVerified!==true;
      if(seq!==lookupSeq||!nameField.isConnected||nameField.value.trim()!==name)return;
      selected=o;showInitialHelp(o);const aff=document.getElementById('loginAff411');aff.hidden=false;aff.textContent=o.affiliationLabel;
      const email=document.getElementById('loginEmail411');email.hidden=false;
      if(o.workerOnly){
        email.replaceChildren();email.hidden=true;
        if(!o.requiresPassword){status('비밀번호가 설정되지 않았습니다. 현장관리자에게 문의해 주세요.','err');return}
        status('교육·위험성평가 등 본인에게 배정된 서명 문서를 확인할 수 있어요.');
        renderPassword(o);document.getElementById('loginPassword411')?.focus();return;
      }
      if(o.passwordOnly){
        email.replaceChildren();
        status('시연 계정입니다. 비밀번호를 입력해 주세요.');
        renderPassword(o);document.getElementById('loginPassword411')?.focus();return;
      }
      email.innerHTML='<label for="companyLocal411">회사 이메일</label><div class="company-address"><input id="companyLocal411" placeholder="이메일 아이디" aria-label="회사 이메일 아이디" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="64"><b>@enlife.co.kr</b><button type="button" data-enroll>인증</button></div>';
      const local=email.querySelector('input'),enroll=email.querySelector('[data-enroll]');local.value=o.companyLocal||'';local.readOnly=!!o.hasEmail;enroll.hidden=!!o.hasEmail;
      enroll.onclick=()=>registerEmail(o,local,enroll);
      status(o.hasEmail&&!o.companyLocal?'기존 이메일 변경은 시스템 관리에서 가능합니다.':'등록된 소속을 확인했습니다.');
      if(!o.hasEmail)status('처음 로그인하려면 회사 이메일을 입력하고 인증해 주세요.');
      renderPassword(o);
      if(needsVerification){
        const box=document.getElementById('loginPwWrap411');
        box.hidden=true;enroll.hidden=false;enroll.dataset.deviceGate='';enroll.textContent='이메일 인증';
        enroll.onclick=()=>openDevicePrompt(o,box,enroll);
        status('이 아이디로 처음 로그인하려면 이메일 인증을 눌러 주세요.');
      }
      // An identity form is removed on submission, leaving focus on the document.
      if(document.activeElement===nameField||(identity&&document.activeElement===document.body)){
        (needsVerification?enroll:o.hasEmail?document.getElementById('loginPassword411'):local)?.focus();
      }
    }catch{if(seq===lookupSeq)status('계정 정보를 불러오지 못했습니다. 다시 시도해 주세요.','err');}
  }
  const initialHelp='<div class="password-start"><strong>초기 비밀번호는 <b>휴대폰 번호 뒤 4자리</b>입니다.</strong></div>';
  function showInitialHelp(o){
    const slot=document.querySelector('.login-v411 .login-start411');
    if(slot)slot.innerHTML=o?.phoneInitial===true?initialHelp:'';
  }
  function openRecovery(){
    const o=selected;
    if(!o?.accountKey){
      status('먼저 이름을 입력하고 본인 소속을 확인해 주세요.','err');
      document.getElementById('loginName411')?.focus();return;
    }
    const d=document.createElement('dialog');
    d.className='email-gate-dialog recover411';d.setAttribute('aria-labelledby','recoveryTitle');
    d.innerHTML=`<form><h2 id="recoveryTitle">비밀번호 찾기</h2><b data-person></b>
      <p>등록된 회사 이메일로 인증번호를 보내 드려요. 인증을 마치면 비밀번호가 <strong>휴대폰 번호 뒤 4자리</strong>로 초기화돼요.</p>
      <label>등록된 이메일<input type="email" name="address" placeholder="아이디@enlife.co.kr" required autocomplete="email" autocapitalize="off" maxlength="120"></label>
      <label data-otp hidden>인증번호 6자리<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" disabled></label>
      <p role="status" aria-live="polite"></p><button type="button" data-resend hidden>인증번호 다시 받기</button>
      <footer><button type="button" data-cancel>취소</button><button type="submit">인증번호 받기</button></footer></form>`;
    const form=d.querySelector('form'),note=form.querySelector('[role=status]'),submit=form.querySelector('[type=submit]');
    const address=form.elements.address,code=form.elements.code,resend=form.querySelector('[data-resend]');
    form.querySelector('[data-person]').textContent=[o.name,o.affiliationLabel].filter(Boolean).join(' · ');
    const errors={recovery_contact_required:'등록된 이메일 또는 휴대폰 번호가 없어요. 관리자에게 등록을 요청해 주세요.',
      recovery_email_mismatch:'등록된 회사 이메일과 일치하지 않아요. 주소를 확인해 주세요.',
      incorrect_code:'인증번호가 맞지 않아요. 다시 확인해 주세요.',code_locked:'입력 횟수를 초과했어요. 새 인증번호를 받아 주세요.',
      code_expired:'인증번호가 만료되었어요. 새 인증번호를 받아 주세요.',wait_resend:'이전 발송 후 1분이 지나면 다시 받을 수 있어요.',
      send_limit:'시간당 발송 한도에 도달했어요. 나중에 다시 시도해 주세요.',mail_unavailable:'메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.'};
    let busy=false;
    async function request(verify){
      if(busy||selected!==o||!d.open)return;
      busy=true;note.className='';form.inert=true;note.textContent=verify?'인증 중입니다.':'인증번호를 보내고 있습니다.';
      try{
        const r=await api({action:verify?'password_recovery_verify':'password_recovery_send',accountKey:o.accountKey,
          name:o.name,email:address.value.trim(),deviceKey:window.enlDeviceAuth.deviceKey(o.accountKey),code:verify?code.value:''},25000);
        if(selected!==o||!d.open)return;
        if(!verify){
          address.readOnly=true;code.disabled=false;code.required=true;code.value='';resend.hidden=false;
          form.querySelector('[data-otp]').hidden=false;submit.textContent='인증하고 초기화';
          note.textContent='메일을 확인하고 10분 안에 입력해 주세요.';return;
        }
        if(!r.initial)throw Error('reset_failed');
        if(pref(rememberAccount)===o.accountKey)forgetPassword();
        o.phoneInitial=true;if(selected===o)showInitialHelp(o);
        const pw=document.getElementById('loginPassword411');
        if(pw){resetPasswordField(pw);pw.value=''}
        const remember=document.getElementById('rememberPw411');if(remember)remember.checked=false;
        d.close();
        status('초기화됐어요. 휴대폰 번호 뒤 4자리로 로그인한 뒤 새 비밀번호를 설정해 주세요.','ok');
        if(pw?.getClientRects().length)pw.focus();else document.querySelector('[data-device-gate]')?.focus();
      }catch(e){
        note.className='err';note.textContent=errors[e.message]||'요청을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.';
        if(verify)code.select();
      }finally{form.inert=false;busy=false;if(d.open&&!code.disabled)code.focus()}
    }
    form.onsubmit=e=>{e.preventDefault();request(!code.disabled)};
    resend.onclick=()=>request(false);form.querySelector('[data-cancel]').onclick=()=>{if(!busy)d.close()};
    d.oncancel=e=>{if(busy)e.preventDefault()};
    d.onclose=()=>{form.reset();d.remove()};
    document.body.append(d);d.showModal();address.focus();
  }
  function openDevicePrompt(o,box,button){
    const form=box.querySelector('form');
    if(!form||selected!==o)return;
    const dialog=document.createElement('dialog');
    dialog.id='firstDevice411';dialog.className='email-gate-dialog';dialog.setAttribute('aria-labelledby','firstDeviceTitle411');
    dialog.innerHTML='<h2 id="firstDeviceTitle411">아이디 최초 이메일 인증</h2><p>로그인 비밀번호를 확인한 후 등록된 회사 이메일로 인증번호를 보내드립니다.</p>';
    if(o.phoneInitial===true)dialog.insertAdjacentHTML('beforeend',initialHelp);
    const feedback=document.createElement('p');feedback.dataset.feedback='';feedback.setAttribute('role','status');
    const footer=document.createElement('footer'),cancel=document.createElement('button'),submit=form.querySelector('[type=submit]');
    cancel.type='button';cancel.textContent='취소';
    submit.dataset.idleLabel='인증번호 받기';submit.textContent=submit.dataset.idleLabel;
    form.append(feedback,footer);footer.append(cancel,submit);dialog.append(form);button.closest('.login-card').append(dialog);
    cancel.onclick=()=>{if(!submit.disabled)dialog.close()};
    dialog.oncancel=e=>{if(submit.disabled)e.preventDefault()};
    dialog.onclose=()=>{
      if(selected===o&&box.isConnected){
        form.append(submit);footer.remove();feedback.remove();box.append(form);
        const pw=form.querySelector('[type=password]');if(pw)pw.value='';
        button.focus();
      }
      dialog.remove();
    };
    dialog.showModal();(form.querySelector('[type=password]')||submit).focus();
  }

  function registerEmail(o,local,button){
    const value=local.value.trim().toLowerCase();
    if(value.length>64||!/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*$/.test(value)){status('등록할 회사 이메일 아이디를 입력해 주세요.','err');local.focus();return;}
    const pw=document.getElementById('loginPassword411'), needsPassword=o.kind==='hq'||o.requiresPassword;
    const d=document.createElement('dialog');d.className='email-gate-dialog';d.setAttribute('aria-labelledby','emailGateTitle411');
    d.innerHTML='<form><h2 id="emailGateTitle411" tabindex="-1" autofocus>회사 이메일 인증</h2><p></p><label data-proof><span></span><input name="proof" type="password" maxlength="128" required></label><label data-otp hidden>인증번호 6자리<input name="code" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" autocomplete="one-time-code"></label><div role="status" aria-live="polite"></div><button type="button" data-resend hidden>인증번호 다시 받기</button><footer><button type="button" data-cancel>취소</button><button type="submit">인증번호 받기</button></footer></form>';
    const form=d.querySelector('form'), otp=form.querySelector('[data-otp]'), proof=form.querySelector('[data-proof]'), submit=form.querySelector('[type=submit]'), resend=form.querySelector('[data-resend]'), note=form.querySelector('[role=status]');
    if(!needsPassword)otp.insertAdjacentHTML('afterend','<label data-new-password hidden>앞으로 사용할 로그인 비밀번호<input name="newPassword" type="password" minlength="6" maxlength="32" placeholder="숫자 또는 문자 6자 이상" autocomplete="new-password"></label>');
    d.querySelector('p').textContent=value+'@enlife.co.kr';
    proof.firstChild.textContent=needsPassword?'본인 로그인 비밀번호':'일반근로자 최초 등록 비밀번호';
    if(needsPassword&&o.phoneInitial===true){proof.insertAdjacentHTML('beforebegin',initialHelp);form.elements.proof.placeholder='초기 비밀번호는 휴대폰 번호 뒤 4자리'}
    form.elements.proof.autocomplete=needsPassword?'current-password':'off';
    if(needsPassword&&pw?.value)form.elements.proof.value=pw.value;
    const messages={new_password_required:'앞으로 사용할 로그인 비밀번호를 입력해 주세요.',email_in_use:'이미 다른 사용자에게 등록된 이메일입니다. 본인 회사 이메일로 다시 시도해 주세요.',incorrect_code:'인증번호가 일치하지 않습니다.',code_expired:'인증번호가 만료됐습니다. 다시 받아 주세요.',code_locked:'5회 틀렸습니다. 새 인증번호를 받아 주세요.',invalid_login:'본인 확인 비밀번호를 확인해 주세요.',attempts_exceeded:'확인 횟수를 초과했습니다. 15분 후 다시 시도해 주세요.',wait_resend:'마지막 발송 1분 후에 다시 받을 수 있습니다.',send_limit:'시간당 발송 한도에 도달했습니다. 1시간 후 다시 시도해 주세요.',email_already_registered:'이미 등록된 계정입니다. 이름을 다시 조회해 주세요.',gate_not_configured:'안전관리자에게 최초 등록 비밀번호를 문의해 주세요.',mail_unavailable:'메일 발송을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.'};
    let busy=false;
    async function run(verify){
      if(busy||selected!==o||!d.open)return;
      busy=true;submit.disabled=resend.disabled=true;note.textContent=verify?'확인 중…':'인증번호를 보내고 있습니다…';
      try{
        const secret=form.elements.proof.value;
        const credentials=needsPassword?{passwordHash:await sha256(secret)}:{registrationPassword:secret};
        if(verify&&!needsPassword){
          const value=form.elements.newPassword.value;
          if(Array.from(value.replace(/\s/g,'')).length<6||!/[\p{L}\p{N}]/u.test(value)){note.textContent='숫자 또는 문자를 포함해 6자 이상 입력해 주세요.';return}
          credentials.newPasswordHash=await sha256(value);
        }
        await api({action:verify?'email_code_verify':'email_code_send',accountKey:o.accountKey,deviceKey:window.enlDeviceAuth.deviceKey(o.accountKey),name:o.name||document.getElementById('loginName411').value.trim(),affiliationId:o.affiliationId,companyLocal:value,code:verify?form.elements.code.value:undefined,...credentials});
        if(selected!==o||!d.open)return;
        if(verify){
          o.hasEmail=true;o.companyLocal=value;local.value=value;local.readOnly=true;button.hidden=true;
          if(!needsPassword){
            o.requiresPassword=true;renderPassword(o);
            document.getElementById('loginPassword411').value=form.elements.newPassword.value;
          }else if(pw&&!pw.value)pw.value=secret;
          status('회사 이메일이 등록됐습니다. 로그인해 주세요.','ok');d.close();document.getElementById('loginSubmit411')?.focus();
        }else{
          if(!needsPassword){form.querySelector('[data-new-password]').hidden=false;form.elements.newPassword.required=true}
          proof.hidden=true;otp.hidden=resend.hidden=false;form.elements.code.required=true;form.elements.code.value='';
          submit.textContent='인증 완료';note.textContent='메일로 보낸 6자리 인증번호를 10분 내에 입력해 주세요.';form.elements.code.focus();
        }
      }catch(err){note.textContent=messages[err.message]||'연결 상태를 확인하고 다시 시도해 주세요.';}
      finally{busy=false;submit.disabled=resend.disabled=false;}
    }
    form.onsubmit=e=>{e.preventDefault();run(!otp.hidden)};resend.onclick=()=>run(false);
    form.querySelector('[data-cancel]').onclick=()=>d.close();d.onclose=()=>{form.reset();d.remove()};
    document.body.append(d);d.showModal();if(form.elements.proof.value)run(false);else d.querySelector('h2').focus();
  }
  // A remembered login is separate from the signed-in session and still requires server verification.
  const rememberName='enl.login.rememberName',rememberAccount='enl.login.rememberPasswordFor';
  function pref(key,value){
    try{if(value===undefined)return localStorage.getItem(key)||'';
      if(value)localStorage.setItem(key,value);else localStorage.removeItem(key);
    }catch{}return '';
  }
  const ticketKey='enl.login.deviceCredential';
  function deviceStore(mode,operation){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open('enl-device-login',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('credentials');
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('credentials',mode);
        let result;
        tx.oncomplete=()=>{db.close();resolve(result?.result)};
        tx.onabort=()=>{db.close();reject(tx.error||new Error('storage_aborted'))};
        try{result=operation(tx.objectStore('credentials'))}catch(error){tx.abort();reject(error)}
      };
    });
  }
  function forgetPassword(){
    const ticket=pref(ticketKey);
    pref(rememberAccount,'');pref(ticketKey,'');
    if(ticket)deviceStore('readwrite',store=>store.delete(ticket)).catch(()=>{});
  }
  function resetPasswordField(input){
    if(input.dataset.restored==='native')input.value='';
    delete input.dataset.restored;
    input.required=true;input.placeholder='비밀번호를 입력하세요';
    const hint=document.getElementById('rememberStatus411');if(hint)hint.textContent='';
  }
  function bindRemember(field){
    const id=document.querySelector('#rememberId411'),password=document.querySelector('#rememberPw411');
    const name=pref(rememberName);id.checked=!!name;
    for(const box of [id,password])box.onchange=()=>{
      if(box.checked&&!confirm('본인만 사용하는 잠금 설정된 PC인가요? 공용 PC에서는 기억하기를 사용하지 마세요.'))box.checked=false;
      if(box===id){
        if(!id.checked){pref(rememberName,'');pref(rememberName+'.key','')}
        return;
      }
      const input=document.querySelector('#loginPassword411');
      if(input)input.autocomplete=box.checked?'current-password':'off';
      if(!box.checked){
        if(selected?.accountKey===pref(rememberAccount))forgetPassword();
        if(input)resetPasswordField(input);
      }
    };
    if(name){field.value=name;lookup(true,pref(rememberName+'.key'));}
  }
  async function saveDeviceProof(accountKey,proof,checked=true){
    const oldTicket=pref(ticketKey);
    let ticket='';
    try{
      ticket=crypto.randomUUID();pref(rememberAccount,accountKey);pref(ticketKey,ticket);
      if(pref(ticketKey)!==ticket)throw new Error('preferences_unavailable');
      const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(accountKey)},key,new TextEncoder().encode(proof));
      await deviceStore('readwrite',store=>{
        if(pref(ticketKey)!==ticket||pref(rememberAccount)!==accountKey)return;
        store.clear();return store.put({accountKey,key,iv,sealed,checked},ticket);
      });
    }catch{
      if(pref(ticketKey)===ticket)forgetPassword();
      if(oldTicket)await deviceStore('readwrite',store=>store.delete(oldTicket)).catch(()=>{});
      alert('로그인은 가능하지만 이 브라우저에 비밀번호 기억 설정을 저장할 수 없습니다. 사이트 데이터 저장 설정을 확인해 주세요.');
    }
  }
  async function rememberLogin(o,proof,usingSaved){
    if(document.querySelector('#rememberId411')?.checked){pref(rememberName,document.getElementById('loginName411').value.trim());pref(rememberName+'.key',o.accountKey);}
    if(proof&&!usingSaved&&document.querySelector('#rememberPw411')?.checked)await saveDeviceProof(o.accountKey,proof);
  }
  window.enlUpdateRememberedProof=async(accountKey,proof)=>{
    if(pref(rememberAccount)===accountKey)await saveDeviceProof(accountKey,proof);
  };
  // Older releases could remember consent without writing a device credential.
  let migration;
  window.addEventListener('pageshow',()=>{
    const user=typeof session!=='undefined'&&(session?.manager||session?.worker);
    if(!user||pref(ticketKey))return;
    const field=user.role==='field'||user.role==='worker';
    const account=(field?'site:':'hq:')+(user.id||user.personnelId);
    const proof=field?user.pinHash:user.passwordHash;
    if(pref(rememberAccount)===account&&/^[0-9a-f]{64}$/i.test(proof||''))migration=saveDeviceProof(account,proof,false);
  });
  async function restorePassword(o){
    const input=document.querySelector('#loginPassword411'),box=document.querySelector('#rememberPw411');
    box.disabled=!input;box.checked=!!input&&pref(rememberAccount)===o.accountKey;
    if(!input)return;
    input.autocomplete=box.checked?'current-password':'off';
    const hint=document.getElementById('rememberStatus411');
    let edited=false;
    input.addEventListener('input',()=>{
      if(!input.value&&!edited&&input.dataset.restored)return;
      edited=true;
      delete input.dataset.restored;
      input.required=true;input.placeholder='비밀번호를 입력하세요';hint.textContent='';
    });
    const eligible=()=>input.isConnected&&selected===o&&box.checked&&pref(rememberAccount)===o.accountKey&&!input.value&&!edited;
    if(!box.checked)return;
    const ticket=pref(ticketKey);
    if(ticket){
      input.dataset.restored=ticket;input.required=false;input.placeholder='●●●●●●●●';
      await migration;
      const record=await deviceStore('readonly',store=>store.get(ticket)).catch(()=>null);
      if(record?.accountKey!==o.accountKey&&eligible()&&pref(ticketKey)===ticket){
        resetPasswordField(input);
        pref(ticketKey,'');
        hint.textContent='이 기기에서 저장 정보를 찾을 수 없습니다. 비밀번호를 한 번 입력해 로그인해 주세요.';
      }
      return;
    }
    hint.textContent='기억하기는 켜져 있습니다. 비밀번호를 한 번 입력해 로그인하면 이 기기에 저장됩니다.';
    try{
      if(window.PasswordCredential&&navigator.credentials?.get){
        const c=await navigator.credentials.get({password:true,mediation:'silent'});
        if(eligible()&&c?.id===o.accountKey&&c.password){input.value=c.password;input.dataset.restored='native';hint.textContent='브라우저에 기억된 비밀번호로 로그인할 수 있습니다.'}
      }
    }catch{/* Leave the one-time entry instruction visible. */}
  }
  async function readDeviceProof(accountKey,ticket){
    await migration;
    const record=await deviceStore('readonly',store=>store.get(ticket));
    if(record?.accountKey!==accountKey||pref(ticketKey)!==ticket||pref(rememberAccount)!==accountKey)throw new Error('credential_unavailable');
    const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:new TextEncoder().encode(accountKey)},record.key,record.sealed);
    return {proof:new TextDecoder().decode(bytes),checked:record.checked===true};
  }
  function discardRejectedProof(error,ticket){
    if(error.message==='password_change_cancelled'&&!ticket){
      const field=document.getElementById('loginPassword411');
      if(field){field.value='';field.focus()}
    }
    if(error.message!=='invalid_login'||!ticket||pref(ticketKey)!==ticket)return;
    forgetPassword();
    const input=document.getElementById('loginPassword411');
    if(input){resetPasswordField(input);input.focus()}
  }
  // Only classify the actual password at entry. Never try to recover digits from a saved proof.
  async function prepareLogin(r,key,proof,fourDigits,live){
    const worker=r.person?.access_role==='worker'||r.user?.role==='worker';
    if(fourDigits!==true&&!((worker||fourDigits==null)&&r.passwordPolicy?.initial))return r;
    const p=r.person,user=p?{id:p.personnel_id,name:p.name,role:p.access_role,siteId:p.site_id,position:p.job_title}:r.user;
    if(!user||window.enlDeviceAuth.keyOf(user)!==key||!live())throw Error('account_changed');
    try{
      const {changed,newPasswordHash}=await window.enlRequirePasswordChange({user,proof,token:r.deviceSession,live,site:p?.site_name});
      if(!live())throw Error('account_changed');
      await window.enlUpdateRememberedProof?.(key,newPasswordHash);
      return {...r,...changed,changedProof:newPasswordHash};
    }catch(e){
      api({action:'device_logout',actor:actor(user),deviceSession:r.deviceSession}).catch(()=>{});
      throw e;
    }
  }
  function passwordLogin(o,request,live,fourDigits){
    return window.enlDeviceAuth.login(o,request,api,live,r=>prepareLogin(r,o.accountKey,request.passwordHash,fourDigits,live));
  }
  function bindLogin(){
    const field=document.getElementById('loginName411');
    if(!field||field.dataset.bound==='1')return;
    field.dataset.bound='1';
    document.getElementById('recover411').onclick=openRecovery;
    const quick=document.getElementById('enlPkLogin');
    quick.insertAdjacentHTML('afterbegin',window.enlPasskeys?.icon||'');
    document.getElementById('enlPkGuide').onclick=()=>window.enlPasskeys.guide();
    quick.onclick=async()=>{
      const card=quick.closest('.login-card'),live=()=>quick.isConnected&&!session?.manager&&!session?.worker;
      clearTimeout(lookupTimer);lookupSeq++;
      card.inert=true;status('기기에서 패스키 인증을 완료해 주세요.');
      try{
        const result=await window.enlPasskeys.login(live);
        if(!result||!live())return;
        const {data:d,proof}=result;
        if(d.person){
          window.enlDeviceAuth.capture(d.accountKey,await prepareLogin(d,d.accountKey,'',undefined,live));
          saveSiteSession(d.person);
        }else{
          const request={action:d.siteId?'login_site':'login_hq',accountKey:d.accountKey,name:d.name,siteId:d.siteId,affiliationId:d.affiliationId,passwordHash:proof};
          const verified=await passwordLogin(d,request,live);
          if(!live())return;
          if(verified.person)saveSiteSession(verified.person,verified.changedProof||proof);
          else{const user=mergeHq(verified.user,verified.changedProof||proof);session={loggedAt:nowISO(),manager:{...user}};saveSession()}
        }
        enterApp();
      }catch(e){if(live())status(e.message==='password_change_cancelled'?loginError(e):window.enlPasskeys?.message(e)||'새로고침 후 다시 시도해 주세요.','err')}
      finally{card.inert=false}
    };
    bindRemember(field);
    let previousValue;
    field.addEventListener('input',event=>{
      // Moving focus can commit the last Korean syllable and send the same input again.
      if(field.value===previousValue)return;
      previousValue=field.value;
      clearTimeout(lookupTimer);
      ++lookupSeq;clearChoice();status('이름 확인 중…');
      lookupTimer=setTimeout(()=>{if(field.isConnected)lookup(false)},event.isComposing?650:350);
    });
    field.addEventListener('keydown',event=>{
      if(event.key!=='Enter'||event.isComposing||event.keyCode===229)return;
      event.preventDefault();clearTimeout(lookupTimer);lookup(true);
    });
  }
  function renderLogin411(){
    if(history.state?.enlCard)history.replaceState(null,'');
    // A failed module cleanup must never leave a signed-out user's workspace onscreen.
    try{document.querySelector('.app-shell')?.enlWorkspaceFrame?.disposeWorkTabs?.()}
    catch(error){console.error('Workspace cleanup failed during sign-out',error)}
    css();if(document.querySelector('.login-v411')){bindLogin();return}
    app.innerHTML=`<div class="login-page login-v411"><img class="login-scene" src="assets/login-golf-r46.png" alt="" aria-hidden="true"><section class="login-intro" aria-label="이앤엘 안전보건관리 통합시스템 소개"><img src="assets/brand/enl-official.png" width="834" height="415" alt="이앤엘 Eighteen &amp; Life"><h2>이앤엘 안전보건관리<br>통합시스템</h2><p>안전한 코스관리, 건강한 일터가<br>최고의 코스 품질을 만듭니다.</p></section><div class="login-card"><div class="login-brand"><div class="login-shield"><img class="enl-system-mark" src="assets/brand/enl-name.webp" width="1860" height="688" alt="" aria-hidden="true"></div><div><h1>이앤엘 안전보건관리<br>통합시스템</h1><p>이름과 소속을 확인하고 로그인합니다.</p></div></div><label><span>이름</span><input id="loginName411" autocomplete="off" inputmode="text" enterkeyhint="next" autocorrect="off" autocapitalize="none" spellcheck="false" placeholder="이름을 입력하세요"></label><div id="loginEmail411" hidden></div><div class="login-preview-email"><div class="company-address"><input disabled aria-label="회사 이메일 아이디, 이름 입력 후 사용 가능" placeholder="이메일 아이디"><b>@enlife.co.kr</b><button disabled type="button">인증</button></div></div><div id="loginIdentity411" hidden></div><div id="loginStatus411" class="login411-status" role="status" aria-live="polite">이름 입력 후 소속과 계정 정보가 자동 확인됩니다.</div><div class="aff-field411"><span>소속사업장</span><div id="loginAff411" aria-label="소속사업장" aria-live="polite">이름 입력 후 자동 표시</div></div><div class="login-start411"></div><div id="loginPwWrap411" hidden></div><div class="login-preview-password"><label><span>비밀번호</span><input type="password" disabled aria-label="비밀번호, 이름 입력 후 사용 가능" placeholder="비밀번호를 입력하세요"></label><button class="login411-submit" type="button" disabled>로그인</button></div><section class="login-remember"><div><button type="button" id="recover411">비밀번호 찾기</button><label><input type="checkbox" id="rememberId411">아이디 기억하기</label><label><input type="checkbox" id="rememberPw411" disabled>비밀번호 기억하기</label></div><small>잠금 설정된 개인 PC에서만 사용하세요. 기억하기를 해제하면 이 기기의 저장된 로그인 정보를 지울 수 있습니다.</small></section><div class="pk-login-row"><button id="enlPkLogin" type="button">간편 로그인</button><button type="button" id="enlPkGuide">등록 방법</button></div><div class="login411-note">이앤엘 안전보건관리 통합시스템 v${ex(deployedVersion())}</div>${DEMO_ENABLED?`<a id="zerowizDemoEntry" class="login411-demo-entry" href="zerowiz-demo.html?v=2.0.0" target="_blank" rel="noopener noreferrer"><span>제로위즈 ERP 기술검토 데모<small>운영 사고·계정에 연결되지 않는 가상 업무 체험</small></span><span aria-hidden="true">→</span></a>`:''}</div></div>`;bindLogin();
  }
  renderLogin=renderLogin411;window.enlRenderLogin=renderLogin411;

  function enterApp(){
    currentView='platform';try{enlPlatformSection='hub';localStorage.setItem(ENL_PLATFORM_SECTION_KEY,'hub')}catch(e){}
    const u=currentUser();
    try{if(typeof window.enlRenderApp==='function')window.enlRenderApp(u);else if(typeof renderShell==='function')renderShell(u)}
    catch(e){console.error('post-login render failed',e);if(typeof window.enlRenderFatal==='function')window.enlRenderFatal(e);else alert('로그인은 완료됐지만 화면을 불러오지 못했습니다. 최신화 후 다시 시도해 주세요.')}
    if(u?.role==='worker')return;
    window.enlOfferDevicePasswordChange?.(u);
    setTimeout(()=>window.enlIncidentSyncNow?.(),250);
  }
  function saveSiteSession(person,passwordHash=''){
    const kind=person.access_role==='field'?'field':'worker';
    const p={id:String(person.personnel_id||person.id||''),personnelId:String(person.personnel_id||person.id||''),name:person.name,position:person.job_title||person.position||(kind==='field'?'현장관리':'일반근로자'),role:kind,siteId:person.site_id||person.siteId,active:person.active!==false};if(kind==='field'&&passwordHash)p.pinHash=passwordHash;
    session=kind==='worker'?{loggedAt:nowISO(),worker:p}:{loggedAt:nowISO(),manager:p};saveSession();return p;
  }
  window.enlLoginToJointSite=async(option,passwordHash,isCurrent,nextWorkspace,fourDigits)=>{
    const r=await passwordLogin(option,{action:'login_site',name:option.name,siteId:option.siteId,passwordHash,accountKey:option.accountKey},isCurrent,fourDigits);
    if(!isCurrent())return;
    const person=r.person;
    if(!person||'site:'+person.personnel_id!==option.accountKey||person.site_id!==option.siteId||norm(person.name)!==norm(option.name)||person.access_role!=='field'){
      window.enlDeviceAuth.clear();throw Error('account_changed');
    }
    document.querySelector('.app-shell')?.enlWorkspaceFrame?.disposeWorkTabs?.();
    const next=saveSiteSession(person,r.changedProof||passwordHash);
    if(nextWorkspace==='safetyCard'){
      const owner=JSON.stringify([next.id,next.role,next.siteId]);
      history.replaceState({enlHub:owner},'');
      history.pushState({enlModuleEntry:owner,enlCard:{owner,id:''}},'');
      history.pushState({enlModuleEntry:owner,enlCard:{owner,id:next.siteId,fromPicker:true}},'');
    }
    currentView='platform';
    try{enlPlatformSection='hub';localStorage.setItem(ENL_PLATFORM_SECTION_KEY,'hub');localStorage.setItem('enl_safety_view_refresh_v412','platform');}catch{}
    // A fresh shell cancels old-site requests and discards retained DOM and filters.
    location.reload();
  };
  function loginError(e){
    switch(e.message){
      case 'attempts_exceeded':return '비밀번호를 5회 잘못 입력했습니다. 15분 후 다시 시도해 주세요.';
      case 'invalid_login':return '비밀번호가 일치하지 않습니다. 현재 비밀번호를 다시 입력해 주세요.';
      case 'password_change_cancelled':return '비밀번호 변경을 취소했습니다. 변경 후 로그인할 수 있습니다.';
      case 'device_cancelled':return '이메일 인증을 취소했습니다.';
      case 'mail_unavailable':return '인증메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.';
      case 'device_client_update_required':return '로그인 화면을 새로고침한 후 다시 시도해 주세요.';
      case 'registration_code_required':return '등록코드를 확인해 주세요. 코드는 발급 후 30분간 유효합니다.';
      case 'account_changed':return '계정 정보가 변경됐습니다. 이름을 다시 입력해 주세요.';
      default:return !e.status?'서버에 연결하지 못했습니다. 연결 상태를 확인한 후 다시 시도해 주세요.':'서버에서 로그인 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    }
  }
  async function loginSite(option,passwordHash='',ticket='',fourDigits){
    const name=document.getElementById('loginName411')?.value.trim()||'';document.querySelectorAll('.login411-aff-btn').forEach(b=>b.disabled=true);status(`${option.affiliationLabel} 로그인 확인 중…`);
    let person;
    try{const r=await passwordLogin(option,{action:'login_site',name,siteId:option.siteId,passwordHash,accountKey:option.accountKey},()=>selected===option,fourDigits);passwordHash=r.changedProof||passwordHash;person=r.person;if(!person||norm(person.name)!==norm(name)||String(person.site_id)!==String(option.siteId))throw new Error('mismatch')}
    catch(e){if(selected!==option)return false;discardRejectedProof(e,ticket);document.querySelectorAll('.login411-aff-btn').forEach(b=>b.disabled=false);const btn=document.getElementById('loginSubmit411');if(btn){btn.disabled=false;btn.textContent=btn.dataset.idleLabel||'로그인'}status(loginError(e),'err');return false}
    if(selected!==option)return false;await rememberLogin(option,passwordHash,!!ticket);if(selected!==option)return false;saveSiteSession(person,passwordHash);enterApp();return true;
  }
  function renderPassword(o){
    const box=document.getElementById('loginPwWrap411'),needsPassword=o.kind==='hq'||o.requiresPassword;box.hidden=false;
    box.innerHTML='<form id="loginPwForm411" class="login411-pw">'+(needsPassword?'<label><span>비밀번호</span><input id="loginPassword411" inputmode="numeric" placeholder="비밀번호를 입력하세요" type="password" autocomplete="current-password" required></label><button type="button" id="loginKeyboard411">문자 키패드</button>':'')+'<small id="rememberStatus411" role="status"></small><button id="loginSubmit411" class="login411-submit" type="submit">로그인</button></form>';
    box.querySelector('form').onsubmit=loginPassword;
    if(needsPassword){const id=document.createElement('input');id.name='username';id.type='text';id.autocomplete='username';id.hidden=true;id.value=o.accountKey;box.querySelector('form').prepend(id);box.querySelector('[type=password]').name='password';}
    const keyboard=box.querySelector('#loginKeyboard411');
    if(keyboard)keyboard.onclick=()=>{
      const password=box.querySelector('#loginPassword411');
      password.inputMode=password.inputMode==='numeric'?'text':'numeric';
      keyboard.textContent=password.inputMode==='numeric'?'문자 키패드':'숫자 키패드';
      password.focus();
    };
    restorePassword(o);
  }
  function mergeHq(user,passwordHash=''){
    if(!user?.id||!user?.name)return null;if(!Array.isArray(data.users))data.users=[];
    const role=roleNorm(user.role);
    let x=data.users.find(v=>String(v.id)===String(user.id));
    if(!x){x={id:user.id,createdAt:nowISO()};data.users.push(x)}
    Object.assign(x,{username:user.name,name:user.name,role,department:user.department||'',position:user.position||'',email:user.email||'',pushEnabled:user.pushEnabled!==false,emailEnabled:user.emailEnabled!==false,siteId:null,active:user.active!==false,updatedAt:user.updatedAt||nowISO()});if(passwordHash)x.passwordHash=passwordHash;(window.enlPersistAppData||saveData)();return x;
  }
  async function loginPassword(ev){
    ev.preventDefault();const o=selected,name=document.getElementById('loginName411')?.value.trim()||'',pw=document.getElementById('loginPassword411')?.value||'',btn=document.getElementById('loginSubmit411');if(!o||!name)return;
    if(!o.hasEmail&&!o.passwordOnly){status('회사 이메일 인증을 먼저 완료해 주세요.','err');document.getElementById('companyLocal411')?.focus();return;}
    const input=document.getElementById('loginPassword411');
    const ticket=!pw&&document.querySelector('#rememberPw411')?.checked&&input?.dataset.restored;
    if((o.kind==='hq'||o.requiresPassword)&&!pw&&!ticket)return;
    btn.disabled=true;btn.textContent='확인 중…';status('로그인 정보를 확인하고 있습니다…');
    let hash,checkedTicket=false;
    try{
      if(ticket){const saved=await readDeviceProof(o.accountKey,ticket);hash=saved.proof;checkedTicket=saved.checked}
      else hash=pw?await sha256(pw):'';
    }
    catch{
      if(selected!==o)return;
      if(ticket&&pref(ticketKey)===ticket)pref(ticketKey,'');
      if(input)resetPasswordField(input);
      btn.disabled=false;btn.textContent=btn.dataset.idleLabel||'로그인';status('저장된 정보를 사용할 수 없습니다. 비밀번호를 다시 입력해 주세요.','err');input?.focus();return;
    }
    if(selected!==o)return;
    if(ticket&&(input.dataset.restored!==ticket||pref(ticketKey)!==ticket)){btn.disabled=false;btn.textContent=btn.dataset.idleLabel||'로그인';return}
    const fourDigits=ticket?(checkedTicket?false:undefined):/^[0-9]{4}$/.test(pw);
    if(o.kind==='site'){await loginSite(o,hash,ticket,fourDigits);return}
    let serverUser;
    try{const r=await passwordLogin(o,{action:'login_hq',name,affiliationId:o.affiliationId,passwordHash:hash,accountKey:o.accountKey},()=>selected===o,fourDigits);hash=r.changedProof||hash;serverUser=r.user;if(!serverUser)throw new Error('invalid_user')}
    catch(e){if(selected!==o)return;discardRejectedProof(e,ticket);btn.disabled=false;btn.textContent=btn.dataset.idleLabel||'로그인';status(loginError(e),'err');return}
    if(selected!==o)return;await rememberLogin(o,hash,!!ticket);if(selected!==o)return;if(serverUser.role==='worker'){
      if(serverUser.id!==o.accountKey||serverUser.siteId!=='hq')throw Error('account_changed');
      session={loggedAt:nowISO(),worker:serverUser};saveSession();enterApp();return;
    }
    const user=mergeHq(serverUser,hash);session={loggedAt:nowISO(),manager:{...user}};saveSession();enterApp();setTimeout(()=>{if(user.role==='safety')syncHqUsers(user)},350);
  }

  let hqSyncing=false;
  async function syncHqUsers(u=currentUser?.()){if(hqSyncing||roleNorm(u?.role)!=='safety')return;hqSyncing=true;try{const r=await api({action:'hq_list',actor:actor(u)}),remote=Array.isArray(r.users)?r.users:[],ids=new Set(remote.map(x=>String(x.id||'')));for(const x of remote)mergeHq(x,(data.users||[]).find(v=>v.id===x.id)?.passwordHash||'');if(Array.isArray(data.users)){const before=data.users.length;data.users=data.users.filter(v=>!['safety','manager','executive','final','hq_worker'].includes(roleNorm(v.role))||ids.has(String(v.id||''))||String(v.id||'')===String(u?.id||''));if(data.users.length!==before)(window.enlPersistAppData||saveData)()}try{window.dispatchEvent(new Event('enl-hq-users-synced'))}catch(e){}}catch(e){console.warn('HQ sync skipped',e)}finally{hqSyncing=false}}
  window.enlSyncHqUsers=syncHqUsers;

  openUserModal=function(user,u){const isNew=!user,role=roleNorm(user?.role)||'hq_worker';openModal(`<div class="modal-head"><div><h2>${isNew?'본사 사용자 생성':'본사 사용자 수정'}</h2></div><button class="x" data-close>×</button></div><form id="hqUserForm411"><div class="formgrid"><label class="lbl"><span>이름 *</span><input id="hqName411" value="${ex(user?.name||'')}" required></label><label class="lbl"><span>소속사업부</span><input id="hqDept411" value="${ex(user?.department||'')}"></label><label class="lbl"><span>직급</span><input id="hqPos411" value="${ex(user?.position||'')}"></label><label class="lbl"><span>역할군</span><select id="hqRole411"><option value="safety" ${role==='safety'?'selected':''}>안전관리자</option><option value="hq_worker" ${role==='hq_worker'?'selected':''}>본사근로자</option><option value="manager" ${role==='manager'?'selected':''}>본사실무자</option><option value="executive" ${role==='executive'?'selected':''}>경영진</option></select></label><label class="lbl"><span>회사 이메일</span><input id="hqEmail411" type="email" value="${ex(user?.email||'')}" placeholder="name@company.com" autocomplete="email"></label><label class="lbl"><span>앱 푸시 알림</span><select id="hqPush411"><option value="1" ${user?.pushEnabled!==false?'selected':''}>ON</option><option value="0" ${user?.pushEnabled===false?'selected':''}>OFF</option></select></label></div><div class="help" style="margin:10px 0">회사 이메일은 본인 인증과 긴급사고 알림에 사용합니다.</div><label class="lbl"><span>${isNew?'초기 비밀번호 *':'새 비밀번호 (선택)'}</span><input id="hqPw411" type="password" ${isNew?'required':''}></label><button class="primary full">저장</button></form>`);document.getElementById('hqUserForm411').onsubmit=async ev=>{ev.preventDefault();const name=document.getElementById('hqName411').value.trim(),department=document.getElementById('hqDept411').value.trim(),position=document.getElementById('hqPos411').value.trim(),role=document.getElementById('hqRole411').value,email=document.getElementById('hqEmail411').value.trim(),pushEnabled=document.getElementById('hqPush411').value!=='0',emailEnabled=user?.emailEnabled!==false,pw=document.getElementById('hqPw411').value,hash=pw?await sha256(pw):'';if(isNew&&!hash)return alert('비밀번호를 입력해 주세요.');try{const r=await api({action:'hq_upsert',actor:actor(u),user:{id:user?.id||uid('u'),name,department,position,role,email,pushEnabled,emailEnabled,active:true,passwordHash:hash}});mergeHq({...r.user,id:r.user?.id||user?.id},hash);await syncHqUsers(currentUser()||u);closeModal();renderShell(currentUser()||u);setTimeout(()=>window.enlRenderHqNotificationStatus?.(true),80)}catch(e){alert(e?.message==='invalid_email'?'이메일 형식을 확인해 주세요.':'본사 사용자 계정을 저장하지 못했습니다.')}}}
  window.openAdminPasswordReset=function(target,u){if(!target)return;openModal(`<div class="modal-head"><h2>비밀번호 설정</h2><button class="x" data-close>×</button></div><form id="hqPwReset411"><label class="lbl"><span>새 비밀번호 *</span><input id="hqNewPw411" type="password" required></label><button class="primary full">저장</button></form>`);document.getElementById('hqPwReset411').onsubmit=async ev=>{ev.preventDefault();const hash=await sha256(document.getElementById('hqNewPw411').value);try{await api({action:'hq_upsert',actor:actor(u),user:{id:target.id,name:target.name,department:target.department||'',position:target.position||'',role:roleNorm(target.role),active:target.active!==false,passwordHash:hash}});target.passwordHash=hash;(window.enlPersistAppData||saveData)();closeModal();renderShell(u)}catch(e){alert('비밀번호를 저장하지 못했습니다.')}}}

  css();
  window.ENL_AUTH_VERSION=VERSION;
})();
