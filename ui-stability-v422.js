/* E&L Accident Report App v4.2.2 - stable shell + HQ editor */
(function(){
  'use strict';
  const VERSION='4.4.13-hq-email-edit1';
  const roleNorm=v=>String(v||'')==='final'?'manager':String(v||'');
  const escx=v=>typeof esc==='function'?esc(v):String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const actorOf=u=>{try{return window.enlCurrentActor?.()||{id:u?.id||u?.personnelId||u?.username||'',name:u?.name||'',role:roleNorm(u?.role),position:u?.position||u?.jobTitle||'',siteId:u?.siteId||''}}catch(e){return null}};
  const userKey=u=>String(u?.id||u?.personnelId||u?.username||'');

  function installCss(){
    if(document.getElementById('uiStability422Css'))return;
    const s=document.createElement('style');s.id='uiStability422Css';s.textContent=`
      #hqUserForm422 .sa415-grid>*{min-width:0}
      #hqUserForm422 input,#hqUserForm422 select{min-width:0;font-size:16px}
      #hqUserForm422 .help{color:#49637b;font-size:13px;line-height:1.6;overflow-wrap:anywhere}
      @media(min-width:761px){
        #enlPwaTop418{width:116px;min-width:116px;max-width:116px;font-size:0!important;transition:none!important;contain:layout paint;overflow:hidden}
        #enlPwaTop418>*{display:none!important}
        #enlPwaTop418::after{content:'🔔 알림 설정';font-size:12px;font-weight:950;line-height:1;white-space:nowrap}
        #enlPwaTop418.on::after{content:'● 알림 켜짐'}
      }
    `;document.head.appendChild(s);
  }

  function modalBusy(except=null){
    const root=document.getElementById('modalRoot');
    if(root&&root.children.length>0)return true;
    if(document.getElementById('enl418Overlay'))return true;
    const selector='.modal-overlay,.modal-backdrop,[role="dialog"],dialog[open]';
    if(!except)return !!document.querySelector(selector);
    return Array.from(document.querySelectorAll(selector)).some(el=>el!==except);
  }
  function transientViewBusy(){
    return ['field-inquiry','inquiry'].includes(currentView)&&!!document.querySelector('#view .wf412-page');
  }
  window.enlUiModalBusy=modalBusy;

  const baseRenderShell=window.renderShell;
  let mountedUserId='';

  function syncNavState(){
    const inquiry=document.querySelector('[data-wf-inquiry-nav]');
    if(transientViewBusy())return;
    inquiry?.classList.remove('on');
    document.querySelectorAll('[data-shell-view]').forEach(b=>b.classList.toggle('on',String(b.dataset.shellView||'')===String(currentView||'')));
  }

  if(typeof baseRenderShell==='function'){
    window.renderShell=function(u){
      if(!u||u.active===false)return baseRenderShell(u);
      const id=userKey(u),shell=document.querySelector('.app-shell.shell-v411'),root=document.getElementById('view');
      const systemShell=u.role==='safety'&&['more','system-admin'].includes(currentView);
      if(shell&&root&&mountedUserId===id&&shell.hasAttribute('data-system-shell')===systemShell){
        if(modalBusy()||transientViewBusy())return root;
        window.enlEnsureWorkspace?.(root,u)?.syncWorkView(root,u);
        syncNavState();
        const retained=shell.enlWorkspaceFrame?.restoreTabView?.(root);
        if(retained)return retained;
        try{
          if(typeof window.renderCurrentView==='function')return window.renderCurrentView(u)||root;
        }catch(e){console.warn('stable view render fallback',e)}
      }
      const out=baseRenderShell(u);
      mountedUserId=id;
      return out;
    };
    try{const u=currentUser?.();if(u&&document.querySelector('.app-shell.shell-v411'))mountedUserId=userKey(u)}catch(e){}
  }

  function localMerge(serverUser,passwordHash=''){
    if(!serverUser?.id)return null;
    if(!Array.isArray(data.users))data.users=[];
    let x=typeof userById==='function'?userById(serverUser.id):null;
    if(!x){x={id:serverUser.id,createdAt:serverUser.createdAt||nowISO()};data.users.push(x)}
    Object.assign(x,{
      username:serverUser.name,
      name:serverUser.name,
      role:roleNorm(serverUser.role),
      department:serverUser.department||'',
      position:serverUser.position||'',
      email:serverUser.email||'',
      pushEnabled:serverUser.pushEnabled!==false,
      emailEnabled:serverUser.emailEnabled!==false,
      siteId:null,
      active:serverUser.active!==false,
      updatedAt:serverUser.updatedAt||nowISO()
    });
    if(passwordHash)x.passwordHash=passwordHash;
    try{if(window.enlPersistAppData)window.enlPersistAppData();else saveData()}catch(e){}
    return x;
  }

  const previousOpenUserModal=window.openUserModal;
  window.openUserModal=function(user,u){
    const operator=u||currentUser?.();
    if(!user&&(currentView!=='personnel'||operator?.role!=='safety'||currentUser()?.id!==operator.id||
      document.getElementById('registrationSite')?.value!=='hq'))return;
    if(roleNorm(operator?.role)!=='safety')return typeof previousOpenUserModal==='function'?previousOpenUserModal(user,u):undefined;
    const isNew=!user,role=roleNorm(user?.role)||'hq_worker',self=user&&String(user.id||'')===String(operator?.id||'');
    openModal(`<div class="modal-head"><div><h2>${isNew?'본사 사용자 생성':'본사 근무자 정보 수정'}</h2><p>${isNew?'본사 로그인 계정을 생성합니다.':'이름과 소속, 연락처 및 계정 권한을 확인하세요.'}</p></div><button class="x" data-close>×</button></div><form id="hqUserForm422" class="sa415-person-edit"><div class="sa415-grid"><label class="lbl"><span>이름 *</span><input id="hqName422" value="${escx(user?.name||'')}" required></label><label class="lbl"><span>소속사업부</span><input id="hqDept422" value="${escx(user?.department||'')}"></label><label class="lbl"><span>직급</span><input id="hqPos422" value="${escx(user?.position||'')}"></label><label class="lbl"><span>역할군 *</span><select id="hqRole422" required ${self?'disabled':''}><option value="">선택</option><option value="safety" ${role==='safety'?'selected':''}>안전관리자</option><option value="hq_worker" ${role==='hq_worker'?'selected':''}>본사근로자</option><option value="manager" ${role==='manager'?'selected':''}>본사실무자</option><option value="executive" ${role==='executive'?'selected':''}>경영진</option></select></label><label class="lbl"><span>전화번호 (휴대폰)</span><input id="hqPhone422" type="tel" autocomplete="off" inputmode="tel" value="${escx(user?.phone||'')}" placeholder="010-0000-0000"></label><label class="lbl"><span>회사 이메일</span><input id="hqEmail422" type="email" autocomplete="email" value="${escx(user?.email||'')}" placeholder="name@company.com"></label><label class="lbl"><span>앱 푸시 알림</span><select id="hqPush422"><option value="1" ${user?.pushEnabled!==false?'selected':''}>ON</option><option value="0" ${user?.pushEnabled===false?'selected':''}>OFF</option></select></label><label class="lbl"><span>계정 상태</span><select id="hqActive422" ${self?'disabled':''}><option value="1" ${user?.active!==false?'selected':''}>활성</option><option value="0" ${user?.active===false?'selected':''}>비활성</option></select></label>${isNew?'<label class="lbl"><span>초기 비밀번호 *</span><input id="hqPw422" type="password" minlength="4" autocomplete="new-password" required placeholder="4자 이상"></label>':''}</div><div class="help" style="margin:10px 0">전화번호는 서명 알림톡, 회사 이메일은 본인 인증과 긴급사고 알림에 사용합니다.<br>${isNew?'생성 후 이용자가 우측 상단 프로필에서 직접 비밀번호를 변경할 수 있습니다.':'비밀번호는 명단에서 별도로 변경할 수 있습니다.'}</div><div class="sa415-person-actions"><button type="button" data-close>취소</button><button id="hqSave422" class="primary" type="submit">${isNew?'계정 생성':'변경사항 저장'}</button></div></form>`);
    const form=document.getElementById('hqUserForm422');if(!form)return;
    const phoneInput=form.querySelector('#hqPhone422');
    const title=form.querySelector('#hqPos422'),roleSelect=form.querySelector('#hqRole422');
    if(!self&&roleSelect&&title)title.addEventListener('change',()=>{
      if(roleSelect.value!=='safety'&&/^(이사|상무|전무|부사장)$/.test(title.value.trim()))roleSelect.value='executive';
    });
    window.enlPersonnelUI.bindPhone(phoneInput);
    const duties=window.enlDutyEditor?.(form,'hq',user?.id);
    form.onsubmit=async ev=>{
      ev.preventDefault();
      const name=document.getElementById('hqName422').value.trim(),department=document.getElementById('hqDept422').value.trim(),position=document.getElementById('hqPos422').value.trim();
      const selectedRole=self?role:document.getElementById('hqRole422').value,active=self?true:document.getElementById('hqActive422').value==='1';
      const email=document.getElementById('hqEmail422')?.value.trim()||'',pushEnabled=document.getElementById('hqPush422')?.value!=='0',emailEnabled=user?.emailEnabled!==false;
      const pw=isNew?(document.getElementById('hqPw422')?.value||''):'';
      if(!name)return alert('이름을 입력해 주세요.');
      if(isNew&&pw.length<4)return alert('초기 비밀번호는 4자 이상 입력해 주세요.');
      const raw=phoneInput.value.trim(),phone=raw.replace(/[- ]/g,''),expectedPhone=user?.phone||'';
      if(raw&&!/^010[0-9]{8}$/.test(phone)){alert('010으로 시작하는 휴대폰 번호 11자리를 입력해 주세요.');phoneInput.focus();return}
      if(!phone&&expectedPhone&&!confirm(name+' 님의 전자서명 알림톡 수신번호를 지울까요?'))return;
      if(phone&&(phone!==expectedPhone||name!==user?.name||email.toLowerCase()!==(user?.email||'').toLowerCase())&&
        !confirm(name+' 님의 알림톡 수신번호를 '+window.enlPersonnelUI.formatPhone(phone)+'로 저장할까요?'))return;
      const button=document.getElementById('hqSave422');if(button.disabled)return;button.disabled=true;button.textContent='저장 중…';
      try{
        const passwordHash=isNew?await sha256(pw):'';
        const payload={id:user?.id||uid('hq'),name,department,position,role:selectedRole,email,pushEnabled,emailEnabled,active};
        if(isNew||typeof user.phone==='string'||phone)Object.assign(payload,{phone,expectedPhone,expectedUpdatedAt:user?.updatedAt||undefined});
        Object.assign(payload,duties?.());
        if(passwordHash)payload.passwordHash=passwordHash;
        const r=await window.enlAuthApi({action:'hq_upsert',actor:actorOf(operator),user:payload},18000);
        localMerge({...r.user,id:r.user?.id||payload.id});
        try{await window.enlSyncHqUsers?.(currentUser?.()||operator)}catch(e){}
        closeModal();
        try{const u=currentUser?.()||operator;if(currentView==='system-admin')await window.enlRenderSystemAdmin(document.getElementById('view'),u,true);else if(currentView!=='personnel')window.renderShell?.(u)}catch(e){}
        alert(isNew?'본사 사용자 계정이 생성되었습니다.':'사용자 정보와 권한이 저장되었습니다.');
      }catch(e){
        if(button?.isConnected){button.disabled=false;button.textContent=isNew?'계정 생성':'변경사항 저장'}
        const m=String(e?.message||'');
        if(m==='invalid_phone')alert('010으로 시작하는 휴대폰 번호를 확인해 주세요.');
        else if(m==='hq_changed'){alert('계정 정보가 변경되었습니다. 최신 명단에서 다시 확인해 주세요.');closeModal();await window.enlSyncHqUsers?.(operator)}
        else if(m==='password_required')alert('초기 비밀번호를 입력해 주세요.');
        else if(m==='invalid_email')alert('이메일 주소 형식을 확인해 주세요.');
        else if(m==='forbidden')alert('안전관리자 권한을 확인하지 못했습니다. 다시 로그인해 주세요.');
        else alert('본사 사용자 정보를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
      }
    };
  };

  installCss();
  window.ENL_UI_STABILITY_VERSION=VERSION;
})();
