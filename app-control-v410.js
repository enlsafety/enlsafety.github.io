/* E&L Accident Report App v4.1.2 - role-aware refresh and global update controller */
(function(){
  'use strict';
  const META_URL='version.json';
  const GLOBAL_API='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-global-refresh';
  const CLIENT='incident-report-v2';
  const CURRENT_BUILD=document.querySelector('meta[name="enl-build"]')?.content||'4.1.2-r16';
  const VERSION=String(CURRENT_BUILD).replace(/-r\d+$/,'');
  const UPDATE_LABEL='최신버전으로 업데이트';
  const REFRESH_LABEL='새로고침';
  const CONTROL_POLL_MS=60000;
  const roleNorm=v=>String(v||'')==='final'?'manager':String(v||'');
  window.ENL_DEPLOY_VERSION=VERSION;window.ENL_STABLE_MODE=true;

  function actor(u=currentUser?.()){
    return u?{id:u.id||u.personnelId||u.username||'',name:u.name||'',role:roleNorm(u.role),position:u.position||u.jobTitle||'',siteId:u.siteId||''}:null;
  }
  async function sha256(text){
    const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(String(text||'')));
    return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
  }
  async function latestMeta(timeout=3500){
    const ctl=typeof AbortController!=='undefined'?new AbortController():null;
    const timer=ctl?setTimeout(()=>ctl.abort(),timeout):null;
    try{
      const r=await fetch(`${META_URL}?_=${Date.now()}`,{cache:'no-store',signal:ctl?.signal,headers:{'Cache-Control':'no-cache'}});
      if(!r.ok)throw new Error(`meta_${r.status}`);
      return await r.json();
    }finally{if(timer)clearTimeout(timer)}
  }
  function versionParts(v){return String(v||'0').split('.').map(x=>parseInt(x,10)||0)}
  function versionOlder(a,b){
    const aa=versionParts(a),bb=versionParts(b),n=Math.max(aa.length,bb.length);
    for(let i=0;i<n;i++){const av=aa[i]||0,bv=bb[i]||0;if(av<bv)return true;if(av>bv)return false}
    return false;
  }
  function newest(meta){
    const ver=String(meta?.currentStableVersion||''),build=String(meta?.build||'');
    if(!/^\d+\.\d+\.\d+$/.test(ver)||!/^stable-\d+-r\d+$/.test(build)||build.split('-')[1]!==ver.replace(/\./g,'')||meta.stableEntry!=='stable412.html')throw new Error('invalid_version_metadata');
    return {entry:'stable412.html',build,ver};
  }
  function isNewer(target){
    if(target.ver!==VERSION)return versionOlder(VERSION,target.ver);
    return Number(target.build.split('-r').pop())>Number(CURRENT_BUILD.split('-r').pop());
  }
  function goLatest(t){
    const now=Date.now(),u=new URL(t.entry,location.href);
    u.searchParams.set('_latest',t.build||t.ver||CURRENT_BUILD);
    u.searchParams.set('_ts',String(now));
    const direct=window.ENLHub?.inspectionLink?.(location.href);
    if(direct){
      u.searchParams.set('enlRoute',direct.key);
      u.searchParams.set('site',direct.site);
      u.searchParams.set('doc',direct.doc);
    }else{
      // A single-tab sign-in/update keeps a pending incident in that tab's explicit URL.
      const current=new URL(location.href),incident=current.searchParams.get('incident')?.trim();
      if(incident&&current.searchParams.getAll('incident').length===1){
        for(const key of ['incident','kind','push']){
          const value=current.searchParams.get(key);
          if(value!==null)u.searchParams.set(key,value);
        }
      }
    }
    try{location.replace(u.toString())}catch(e){location.href=u.toString()}
  }
  async function globalCall(method='GET',body=null,timeout=7000){
    const ctl=typeof AbortController!=='undefined'?new AbortController():null;
    const timer=ctl?setTimeout(()=>ctl.abort(),timeout):null;
    try{
      const r=await fetch(`${GLOBAL_API}${method==='GET'?`?_=${Date.now()}`:''}`,{method,headers:{'Content-Type':'application/json','X-ENL-App':CLIENT},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:ctl?.signal});
      const j=await r.json().catch(()=>({}));
      if(!r.ok||j?.ok===false){const e=new Error(j?.message||`global_http_${r.status}`);e.status=r.status;throw e}
      return j;
    }finally{if(timer)clearTimeout(timer)}
  }
  let applyingUpdate=false,checkingGlobal=false,manualCheck=false,pendingUpdate=null,deferredBuild='',checkStatus='확인 전';
  const localBuild='stable-'+CURRENT_BUILD.replaceAll('.','');
  const lastBuildKey='enl.lastAppliedBuild';
  let applied=false,firstVersion=false;
  try{
    const last=localStorage.getItem(lastBuildKey);
    firstVersion=!last;
    const requested=new URL(location.href).searchParams.get('_latest');
    applied=last!==CURRENT_BUILD&&(requested===localBuild||!!last&&(
      versionOlder(last.split('-r')[0],VERSION)||
      last.split('-r')[0]===VERSION&&Number(last.split('-r')[1])<Number(CURRENT_BUILD.split('-r')[1])
    ));
    localStorage.setItem(lastBuildKey,CURRENT_BUILD);
  }catch{}
  function showApplied(){
    if(applyingUpdate||!(applied||firstVersion)||pendingUpdate||updateBusy()||!currentUser?.())return;
    const message=applied?'업데이트 완료':'현재 앱 버전';
    applied=firstVersion=false;
    const toast=document.createElement('div');
    toast.id='enlUpdateApplied';toast.setAttribute('role','status');
    toast.textContent=message+' · v'+CURRENT_BUILD;
    document.body.append(toast);
    setTimeout(()=>toast.remove(),5500);
  }
  function syncBuildLabel(){
    const label=document.querySelector('[data-app-version] small');
    const text='v'+CURRENT_BUILD+' · '+checkStatus;
    if(label&&label.textContent!==text)label.textContent=text;
  }
  function updateBusy(){
    return document.visibilityState==='hidden'||!!document.querySelector('#unifiedReportForm,#reportForm,.modal,dialog[open]:not(#enlUpdateNotice)')||
      !!window.enlUiModalBusy?.(document.getElementById('enlUpdateNotice'))||!!window.enlIncidentHasUnsavedChanges?.();
  }
  function refreshUpdateNotice(){
    const existing=document.getElementById('enlUpdateNotice');
    if(applyingUpdate||!pendingUpdate||updateBusy()||deferredBuild===pendingUpdate.build){existing?.remove();return}
    document.getElementById('enlUpdateApplied')?.remove();
    if(existing?.dataset.build===pendingUpdate.build)return;
    existing?.remove();
    style();
    const panel=document.createElement('dialog');
    panel.id='enlUpdateNotice';panel.dataset.build=pendingUpdate.build;
    panel.setAttribute('aria-labelledby','enlUpdateTitle');
    panel.setAttribute('aria-describedby','enlUpdateDescription');
    panel.innerHTML='<strong id="enlUpdateTitle">새 버전이 있습니다</strong><p id="enlUpdateDescription">지금 업데이트하면 최신 버전으로 화면을 다시 엽니다.</p><div><button type="button" data-update-later autofocus>나중에</button><button type="button" data-update-now>지금 업데이트</button></div>';
    const description=panel.querySelector('#enlUpdateDescription');
    description.textContent='현재 v'+CURRENT_BUILD+' → v'+pendingUpdate.ver+'-r'+pendingUpdate.build.split('-r').pop();
    description.append(document.createElement('br'),'작성 중인 내용은 먼저 저장해 주세요.');
    const later=()=>{deferredBuild=panel.dataset.build;panel.close();panel.remove();refreshControls()};
    panel.querySelector('[data-update-later]').onclick=later;
    panel.oncancel=event=>{event.preventDefault();later()};
    panel.querySelector('[data-update-now]').onclick=()=>{
      if(applyingUpdate||!pendingUpdate||pendingUpdate.build!==panel.dataset.build||updateBusy()){refreshUpdateNotice();return}
      const target=pendingUpdate;
      // Closing the dialog restores focus and can trigger a render before navigation commits.
      applyingUpdate=true;
      panel.close();panel.remove();
      const allowRetry=()=>{
        applyingUpdate=false;
        deferredBuild=target.build;
        checkStatus='새 버전 있음';
        refreshControls();
      };
      try{
        const frame=document.querySelector('.app-shell')?.enlWorkspaceFrame;
        if(frame?.canSwitchAccount&&!frame.canSwitchAccount()){allowRetry();return}
        window.enlSaveBackgroundState?.(target.build);
        checkStatus='업데이트 중…';syncBuildLabel();
        goLatest(target);
        // If navigation stalls or is cancelled, offer a manual retry without reopening the dialog.
        setTimeout(allowRetry,15000);
      }catch{allowRetry()}
    };
    document.body.appendChild(panel);panel.showModal();
  }
  async function checkGlobalControl(manual=false){
    if(applyingUpdate||document.visibilityState==='hidden')return false;
    if(manual===true){manualCheck=true;checkStatus='확인 중…';syncBuildLabel();}
    if(checkingGlobal)return false;
    checkingGlobal=true;
    try{
      const target=newest(await latestMeta(8000));
      if(applyingUpdate)return false;
      pendingUpdate=isNewer(target)?target:null;
      checkStatus=pendingUpdate?'새 버전 있음':target.build===localBuild?'최신 버전':'배포 확인 중';
      if(manualCheck&&pendingUpdate){
        deferredBuild='';
        if(updateBusy())checkStatus='작업 후 업데이트';
        else document.querySelector('#userChip[aria-expanded="true"]')?.click();
      }
      refreshControls();return !!pendingUpdate;
    }catch(e){if(!applyingUpdate)checkStatus='확인 실패 · 재시도';return false}
    finally{checkingGlobal=manualCheck=false;syncBuildLabel()}
  }

  async function refreshWorkflowNow(){
    const u=currentUser?.(),a=actor(u);if(!u||!a)return;
    const inquiryOpen=!!document.getElementById('wf412InquiryList');
    if(inquiryOpen&&typeof window.enlRenderSafetyInquiry==='function'){
      try{await window.enlRenderSafetyInquiry('');return}catch(e){}
    }
    if(a.role==='safety')await window.enlRefreshInquiryCount?.(true);
  }
  let refreshing=false;
  async function refreshData(){
    if(refreshing||!currentUser?.())return false;refreshing=true;
    const buttons=[...document.querySelectorAll('[data-enl-refresh]')];buttons.forEach(b=>{b.disabled=true;b.textContent='갱신 중…'});
    try{
      if(typeof window.enlIncidentSyncNow==='function')await window.enlIncidentSyncNow();
      await refreshWorkflowNow();
      try{window.renderShell?.(currentUser?.())}catch(e){}
      return true;
    }catch(e){console.warn('data refresh skipped',e);return false}
    finally{refreshing=false;buttons.forEach(b=>{if(b.isConnected){b.disabled=false;b.textContent=REFRESH_LABEL}})}
  }

  async function safetyGlobalUpdate(){
    const u=currentUser?.(),a=actor(u);if(!u||a?.role!=='safety'){alert('최신버전 전체 업데이트는 안전관리자만 실행할 수 있습니다.');return false}
    if(!confirm('전체 사용자에게 최신 버전 업데이트를 요청할까요?'))return false;
    const pw=prompt('전체 업데이트 권한 확인을 위해 안전관리자 로그인 비밀번호를 입력해 주세요.');if(!pw)return false;
    const btn=document.querySelector('[data-enl-global-update]');if(btn){btn.disabled=true;btn.textContent='전체 업데이트 중…'}
    try{
      const target=newest(await latestMeta());
      await globalCall('POST',{action:'global-refresh',actor:a,passwordHash:await sha256(pw),version:target.build});
      pendingUpdate=isNewer(target)?target:null;deferredBuild='';refreshUpdateNotice();
      if(!pendingUpdate)alert('업데이트를 요청했습니다. 이 기기는 이미 최신 버전입니다.');return true;
    }catch(e){
      const m=String(e?.message||'');
      alert(m==='invalid_password'
        ?'안전관리자 비밀번호가 맞지 않습니다.'
        :(m==='server_error'||m.startsWith('global_http_5'))
          ?'전체 업데이트 서버에서 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.'
          :'전체 업데이트 서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.');
      return false;
    }finally{if(btn&&btn.isConnected){btn.disabled=false;btn.textContent=UPDATE_LABEL}}
  }
  window.enlForceLatestRefresh=safetyGlobalUpdate;
  window.enlRefreshDataNow=refreshData;
  window.enlCheckGlobalUpdate=checkGlobalControl;
  window.enlCheckLatestVersion=checkGlobalControl;

  function style(){if(document.getElementById('enlStableControlStyle410'))return;const s=document.createElement('style');s.id='enlStableControlStyle410';s.textContent=`
    #enlUpdateApplied{position:fixed;z-index:2147483600;bottom:calc(24px + env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);max-width:92vw;box-sizing:border-box;background:#153e62;color:white;font-size:14px;line-height:1.5;font-weight:700;text-align:center;white-space:nowrap;padding:11px 16px;border-radius:10px;box-shadow:0 4px 16px #0a254033;pointer-events:none}
    #app .user-menu:has([data-app-version]){max-height:calc(100dvh - 92px - env(safe-area-inset-bottom,0px));overflow:auto;overscroll-behavior:contain}
    #app .user-menu button[data-app-version]{display:block;background:#edf6ff;color:#174d78;font-weight:700;font-size:13px;line-height:1.45;min-height:44px;margin-bottom:4px}
    #app .user-menu button[data-app-version]:hover{background:#deeeff}
    #app [data-app-version] small{display:block;font-size:12px;font-weight:500;margin-top:2px}
    #enlUpdateNotice button{min-height:44px}
    #enlUpdateNotice{position:fixed;inset:0;margin:auto;height:fit-content;max-height:calc(100dvh - 32px);overflow:auto;width:min(340px,calc(100% - 24px));box-sizing:border-box;padding:16px;border:1px solid #adc2d0;border-radius:12px;background:white;color:#142f45;box-shadow:0 4px 24px #18324c33}#enlUpdateNotice::backdrop{background:rgba(20,42,62,.38)}#enlUpdateNotice p{margin:6px 0 12px;line-height:1.45}#enlUpdateNotice div{display:flex;justify-content:flex-end;gap:8px}#enlUpdateNotice button{padding:9px 12px;border:1px solid #9fb5c7;border-radius:8px;background:white;color:#173e60}#enlUpdateNotice [data-update-now]{background:#174d78;color:white}
    html,body{overscroll-behavior-y:none}.header-update-control{display:flex;align-items:center;gap:5px;margin-left:auto;margin-right:6px;white-space:nowrap}.header-version{font-size:10px;font-weight:900;color:#174d78;background:#eef8ff;border:1px solid #c9dfed;border-radius:999px;padding:6px 8px}.header-refresh-btn,.header-global-update-btn{border:1px solid #1e5d91;background:#fff;color:#174d78;border-radius:9px;padding:7px 9px;font-size:11px;font-weight:900;cursor:pointer}.header-global-update-btn{background:#1e5d91;color:#fff}.header-refresh-btn:disabled,.header-global-update-btn:disabled{opacity:.65;cursor:wait}@media(max-width:720px){.header-update-control{gap:3px;margin-right:2px}.header-version{padding:5px 6px;font-size:9px}.header-refresh-btn,.header-global-update-btn{padding:6px 7px;font-size:9px}}`;
    document.head.appendChild(s)
  }
  function injectHeader(){
    style();
    const u=currentUser?.(),top=document.querySelector('.topbar'),user=document.querySelector('.topbar .user-wrap');if(!u||!top||!user)return;
    const safety=roleNorm(u.role)==='safety';let box=document.getElementById('headerUpdateControl');
    if(!box){box=document.createElement('div');box.id='headerUpdateControl';box.className='header-update-control';(top.querySelector('.topbar-tools')||top).appendChild(box)}
    const postponed=pendingUpdate&&deferredBuild===pendingUpdate.build;
    const mobileMenu=matchMedia('(max-width:720px)').matches&&user.querySelector('.user-menu');
    const versionLabel=postponed&&!mobileMenu?'<button type="button" class="header-refresh-btn" data-resume-update>새 버전</button>':`<span class="header-version">v${VERSION}</span>`;
    const wanted=`${versionLabel}<button type="button" class="header-refresh-btn" data-enl-refresh aria-label="새로고침" title="새로고침">${REFRESH_LABEL}</button>`;
    const mode=[safety,!!postponed,!!mobileMenu].join('/');
    if(box.dataset.mode!==mode){box.innerHTML=wanted;box.dataset.mode=mode}
    let menuResume=user.querySelector('.user-menu [data-resume-update]');
    if(postponed&&mobileMenu&&!menuResume){menuResume=document.createElement('button');menuResume.type='button';menuResume.dataset.resumeUpdate='';menuResume.textContent='새 버전 업데이트';mobileMenu.insertBefore(menuResume,mobileMenu.querySelector('#logoutBtn'));}
    if(!(postponed&&mobileMenu))menuResume?.remove();
    const resume=box.querySelector('[data-resume-update]')||(postponed&&mobileMenu&&menuResume);if(resume)resume.onclick=()=>{mobileMenu?.classList?.add('hide');deferredBuild='';refreshControls()};
    const refresh=box.querySelector('[data-enl-refresh]');if(refresh)refresh.onclick=refreshData;
    const menu=user.querySelector('.user-menu');let update=menu?.querySelector('[data-enl-global-update]');
    if(menu&&!menu.querySelector('[data-app-version]')){
      const check=document.createElement('button');
      check.type='button';check.dataset.appVersion='';check.textContent='앱 버전 확인';
      const label=document.createElement('small');label.setAttribute('aria-live','polite');check.append(label);
      check.onclick=()=>checkGlobalControl(true);
      menu.insertBefore(check,menu.querySelector('button'));
    }
    syncBuildLabel();showApplied();
    if(safety&&menu&&!update){update=document.createElement('button');update.type='button';update.className='header-global-update-btn';update.dataset.enlGlobalUpdate='';update.textContent=UPDATE_LABEL;menu.insertBefore(update,menu.querySelector('#logoutBtn'));}
    if(update)update.onclick=safetyGlobalUpdate;
  }
  matchMedia('(max-width:720px)').addEventListener('change',()=>refreshControls());
  function removeLoginUpdate(){document.getElementById('loginLatestBtn')?.remove()}
  function footer(){const f=document.querySelector('.footer-note');const text=`${f?.closest('[data-system-shell]')?'이앤엘 안전보건관리 통합시스템':'이앤엘 사고보고앱'} v${VERSION}`;if(f&&f.textContent!==text)f.textContent=text}
  function refreshControls(){try{removeLoginUpdate();if(currentUser?.())injectHeader();else document.getElementById('headerUpdateControl')?.remove();footer();refreshUpdateNotice()}catch(e){console.warn('update control render skipped',e)}}
  let queued=false;
  const observer=new MutationObserver(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;refreshControls()})});
  observer.observe(document.getElementById('app')||document.body,{childList:true,subtree:true});

  let foregroundControlTimer=null;
  function scheduleForegroundControl(delay=100){
    if(foregroundControlTimer)clearTimeout(foregroundControlTimer);
    foregroundControlTimer=setTimeout(()=>{foregroundControlTimer=null;refreshControls();checkGlobalControl()},delay);
  }
  scheduleForegroundControl(2600);
  setInterval(checkGlobalControl,CONTROL_POLL_MS);
  window.addEventListener('pageshow',()=>scheduleForegroundControl(100));
  window.addEventListener('online',()=>scheduleForegroundControl(100));
  window.addEventListener('focus',()=>scheduleForegroundControl(150));
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')scheduleForegroundControl(100)});
  window.ENL_UPDATE_CONTROL_VERSION=`${CURRENT_BUILD}-session-continuity`;
})();