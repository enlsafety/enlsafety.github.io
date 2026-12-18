/* E&L Accident Report App v4.2.5 - push ownership + post-login deep links */
(function(){
  'use strict';
  const VERSION='4.8.4-approval-mail-link';
  const CLAIM_API='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-push-claim-v425';
  const CLIENT='incident-report-v2';
  const SW_URL='/sw-v418.js?v='+encodeURIComponent(document.querySelector('meta[name="enl-build"]')?.content||'4.8.13-r60');
  const PREF_PREFIX='enl_push_preferences_v1_';
  const PENDING_TTL=30*60*1000;
  let claimAgain=false,claimBusy=false,lastClaimKey='',lastClaimAt=0,openBusy=false,lastUserId='';
  let readyTimer=null,pendingOpenTimer=null,claimTimer=null;
  let pendingRouteKey='',pendingRouteSeen=0;

  const roleNorm=v=>String(v||'')==='final'?'manager':String(v||'');
  const signedIn=()=>{try{return window.enlCurrentActor?.()||window.currentUser?.()||null}catch(e){try{return window.currentUser?.()||null}catch(_){return null}}};
  const actor=()=>{const u=signedIn();return u?.role==='worker'?null:u};
  const userId=u=>String(u?.id||u?.personnelId||u?.username||'');
  const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const urgent=i=>['urgent','immediate'].includes(String(i?.priority||''))||['major','potentialMajor','fatal'].includes(String(i?.severity||''));
  const isStandalone=()=>window.matchMedia?.('(display-mode: standalone)').matches===true||window.navigator.standalone===true;
  const deviceMeta=()=>({
    displayMode:isStandalone()?'standalone':'browser',
    notificationPermission:'Notification' in window?Notification.permission:'unsupported',
    platform:/iPad|iPhone|iPod/i.test(navigator.userAgent)?'iOS':/Android/i.test(navigator.userAgent)?'Android':/Windows/i.test(navigator.userAgent)?'Windows':/Macintosh|Mac OS X/i.test(navigator.userAgent)?'macOS':'기타',
    appVersion:VERSION,
    capturedAt:new Date().toISOString()
  });

  function defaultPrefs(u){
    const r=roleNorm(u?.role);
    if(r==='safety')return {incident_progress:true,action_progress:true,inquiry:true,management_views:true,urgent:true};
    if(r==='manager'||r==='executive')return {incident_progress:true,action_progress:true,inquiry:true,management_views:false,urgent:true};
    return {incident_progress:true,action_progress:true,inquiry:true,management_views:false,urgent:false};
  }
  function prefs(u){try{const x=JSON.parse(localStorage.getItem(PREF_PREFIX+userId(u))||'{}');return {...defaultPrefs(u),...(x&&typeof x==='object'?x:{}),__device:deviceMeta()}}catch(e){return {...defaultPrefs(u),__device:deviceMeta()}}}

  async function registerSw(){
    if(!('serviceWorker' in navigator))return null;
    try{await navigator.serviceWorker.register(SW_URL,{scope:'/',updateViaCache:'none'});return await navigator.serviceWorker.ready}catch(e){console.warn('push session SW update skipped',e);return null}
  }
  async function currentSubscription(){
    const reg=await registerSw();if(!reg||!('pushManager' in reg))return null;
    try{return await reg.pushManager.getSubscription()}catch(e){return null}
  }
  async function claimForCurrentUser(force=false){
    const u=actor();if(!u||!('Notification' in window)||Notification.permission!=='granted')return false;
    if(claimBusy){claimAgain=true;return false}
    claimBusy=true;
    try{
      let sub=await currentSubscription();
      if(!sub&&typeof window.enlEnsurePushSubscription==='function'){try{sub=await window.enlEnsurePushSubscription()}catch(e){}}
      if(!sub||userId(actor())!==userId(u))return false;
      const key=userId(u)+'|'+String(sub.endpoint||'');if(!force&&key===lastClaimKey&&Date.now()-lastClaimAt<15*60*1000)return true;
      const r=await fetch(CLAIM_API,{method:'POST',headers:{'Content-Type':'application/json','X-ENL-App':CLIENT},body:JSON.stringify({...window.enlIncidentAuthProof?.(),action:'claim',actor:u,subscription:sub.toJSON(),preferences:prefs(u),userAgent:navigator.userAgent}),cache:'no-store'});
      const j=await r.json().catch(()=>({}));if(!r.ok||j?.ok===false)throw new Error(j?.message||`http_${r.status}`);
      lastClaimKey=key;lastClaimAt=Date.now();return true;
    }catch(e){console.warn('push device ownership refresh skipped',e?.message||e);return false}
    finally{
      claimBusy=false;
      if(claimAgain||userId(actor())!==userId(u)){
        claimAgain=false;
        if(actor())queueMicrotask(()=>claimForCurrentUser(userId(actor())!==userId(u)));
      }
    }
  }
  window.enlPushClaimCurrentDevice=()=>claimForCurrentUser(true);

  // Keep the unfinished navigation in this tab's URL. No shared storage or peer window can claim it.
  function readPendingRoute(){
    let url;try{url=new URL(location.href)}catch(e){return null}
    if(url.searchParams.getAll('incident').length!==1)return null;
    const incidentId=String(url.searchParams.get('incident')||'').trim();
    if(!incidentId)return null;
    return {url,incidentId,kind:String(url.searchParams.get('kind')||'')};
  }
  function removePendingRoute(route){
    const url=route.url;
    for(const key of ['incident','kind','push'])url.searchParams.delete(key);
    try{history.replaceState(history.state,'',url.pathname+url.search+url.hash)}catch(e){}
  }
  function pending(){
    const route=readPendingRoute();
    if(!route){pendingRouteKey='';return null}
    const key=JSON.stringify([route.incidentId,route.kind,route.url.searchParams.get('push')]);
    if(key!==pendingRouteKey){pendingRouteKey=key;pendingRouteSeen=Date.now()}
    if(Date.now()-pendingRouteSeen>PENDING_TTL){removePendingRoute(route);pendingRouteKey='';return null}
    return route;
  }
  function clearPending(route){
    const current=readPendingRoute();
    if(current?.incidentId===route.incidentId&&current.kind===route.kind){
      removePendingRoute(current);pendingRouteKey='';
    }
  }
  function incidents(){try{return typeof data!=='undefined'&&Array.isArray(data?.incidents)?data.incidents:(Array.isArray(window.data?.incidents)?window.data.incidents:[])}catch(e){return []}}
  function incidentById(id){return incidents().find(x=>String(x?.id||'')===String(id))||null}
  function siteName(id){try{return typeof siteById==='function'?siteById(id)?.name||id||'-':window.ENL_SITE_DIRECTORY?.find(s=>String(s.id)===String(id))?.name||id||'-'}catch(e){return id||'-'}}
  function fmtx(v){try{return typeof fmt==='function'?fmt(v):(v?new Date(v).toLocaleString('ko-KR'):'-')}catch(e){return v||'-'}}
  function primeWorkflowIncident(id){
    try{const b=document.createElement('button');b.type='button';b.hidden=true;b.dataset.incId=String(id);document.body.appendChild(b);b.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:false}));b.remove()}catch(e){}
  }

  function urgentReadOnly(i){
    if(typeof openModal!=='function')return false;
    const d=i?.reportDetails||{},person=String(i?.category||'')==='person';
    const overview=typeof window.enlIncidentOverviewHtml==='function'?window.enlIncidentOverviewHtml(i,{hideMedical:true}):`<div style="padding:11px;border:1px solid #dbe5ed;border-radius:10px;background:#f8fbfe"><b>${esc(siteName(i?.siteId))}</b><br>${esc(fmtx(i?.occurredAt))}</div>`;
    const damage=person
      ? `<div><b>부상자</b><span>${esc(i?.injuredName||d.injuredName||'-')}</span></div><div><b>부상 내용</b><span>${esc(d.injuryDetail||'-')}</span></div>`
      : `<div><b>피해 물품</b><span>${esc(d.damagedItem||'-')}</span></div><div><b>피해 내용</b><span>${esc(d.damageDetail||'-')}</span></div>`;
    const attachments=typeof window.enlAttachmentGalleryHtml==='function'?window.enlAttachmentGalleryHtml(i?.photos||[]):'';
    openModal(`<div class="modal-head"><div><div class="ey">URGENT · REVIEW PENDING</div><h2>긴급사고 상세</h2><p>${esc(siteName(i?.siteId))} · ${esc(i?.eventType||'사고')} · ${esc(fmtx(i?.occurredAt))}</p></div><button class="x" data-close>×</button></div><div style="padding:0 14px 14px"><div style="margin:12px 0;padding:12px 13px;border:2px solid #e0aa49;border-radius:12px;background:#fff7e5;color:#6c4b13;font-weight:900;line-height:1.55">안전관리자 검토 전 긴급사고입니다. 관리자·경영진은 현재 내용을 읽기 전용으로 확인할 수 있으며, 최초 조회 시 안전관리자에게 알림이 전달됩니다.</div>${overview}<section class="inc411-section"><h3>피해 상황</h3><div class="inc411-section-body"><div class="inc411-kv">${damage}</div></div></section><section class="inc411-section"><h3>사고 경위</h3><div class="inc411-section-body"><div class="inc411-kv"><b>사고 직전 작업</b><span>${esc(d.workAction||'-')}</span></div><div class="inc411-kv"><b>발생 과정</b><span>${esc(d.incidentHow||i?.summary||'-')}</span></div><div class="inc411-kv"><b>즉시 조치</b><span>${esc(i?.immediateAction||'-')}</span></div><div class="inc411-kv"><b>재발방지대책</b><span>${esc(d.preventionPlan||'-')}</span></div></div></section>${attachments?`<section class="inc411-section"><h3>첨부 사진 · PDF</h3><div class="inc411-section-body">${attachments}</div></section>`:''}</div>`);
    const viewModal=document.querySelector('#modalRoot .modal');if(viewModal)viewModal.dataset.incidentView=i.id;
    try{window.enlBindAttachmentOpen?.(document.getElementById('modalRoot'),i?.photos||[])}catch(e){}
    return true;
  }

  const baseIncidentOpen=window.enlOpenIncidentReview;
  if(typeof baseIncidentOpen==='function')window.enlOpenIncidentReview=function(id,admin,u){
    const viewer=u||window.currentUser?.()||actor(),i=incidentById(id),r=roleNorm(viewer?.role);
    if(i&&['manager','executive'].includes(r)&&String(i.status||'')==='reported'&&urgent(i))return urgentReadOnly(i);
    return baseIncidentOpen.apply(this,arguments);
  };

  function showPendingReviewNotice(i){
    const title='사고가 안전관리자 검토대기 중입니다';
    const detail=`${siteName(i?.siteId)} · ${i?.eventType||i?.category||'사고'} · ${fmtx(i?.occurredAt)}`;
    const message='관리자·경영진은 검토대기 단계에서도 현재 보고내용을 읽기 전용으로 확인할 수 있습니다.';
    if(typeof openModal==='function')openModal(`<div class="modal-head"><div><div class="ey">REVIEW PENDING</div><h2>${esc(title)}</h2><p>${esc(detail)}</p></div><button class="x" data-close>×</button></div><div style="padding:14px"><div style="padding:14px;border:1px solid #cfdde7;border-radius:12px;background:#f7fbfe;color:#405f78;font-weight:850;line-height:1.6">${esc(message)}</div></div>`);
    else alert(`${title}\n${detail}\n\n${message}`);
  }

  function focusApproval(id){
    let observer,timer;
    const focus=()=>{
      const modal=document.querySelector('#modalRoot .modal');
      if(!modal||![modal.dataset.cumulativeIncident,modal.dataset.wf440Incident].includes(String(id)))return false;
      const panel=modal.querySelector('[data-executive-record]');if(!panel)return false;
      observer?.disconnect();clearTimeout(timer);panel.tabIndex=-1;
      panel.scrollIntoView({block:'start'});panel.focus({preventScroll:true});return true;
    };
    if(focus())return;
    observer=new MutationObserver(focus);observer.observe(document.getElementById('modalRoot')||document.body,{childList:true,subtree:true});
    timer=setTimeout(()=>observer.disconnect(),2000);
  }
  async function openPendingIncident(){
    if(openBusy)return;const p=pending(),u=actor();if(!p||!u)return;
    openBusy=true;
    try{
      try{await window.enlIncidentPullNow?.()}catch(e){}
      if(userId(actor())!==userId(u))return;
      const i=incidentById(p.incidentId);if(!i)return;
      const r=roleNorm(u.role);
      primeWorkflowIncident(i.id);
      await new Promise(resolve=>setTimeout(resolve,80));
      if(userId(actor())!==userId(u))return;
      try{
        const open=window.enlOpenIncidentReview||window.openIncidentModal;if(typeof open!=='function')return;
        open(i.id,r==='safety',window.currentUser?.()||u);
        if(!document.querySelector('#modalRoot .modal'))return;
        clearPending(p);
        if(p.kind==='executive_approval_requested')focusApproval(i.id);
      }catch(e){console.warn('push incident open failed',e)}
    }finally{openBusy=false}
  }

  function schedulePendingOpen(delay=220){
    if(pendingOpenTimer)clearTimeout(pendingOpenTimer);
    pendingOpenTimer=setTimeout(()=>{pendingOpenTimer=null;openPendingIncident()},delay);
  }
  function onUserReady(){
    const u=actor();const id=userId(u);
    if(!u){lastUserId='';return}
    if(id!==lastUserId){
      lastUserId=id;lastClaimKey='';lastClaimAt=0;
      if(claimTimer)clearTimeout(claimTimer);
      claimTimer=setTimeout(()=>{claimTimer=null;claimForCurrentUser(true)},120);
    }else{
      if(claimTimer)clearTimeout(claimTimer);
      claimTimer=setTimeout(()=>{claimTimer=null;claimForCurrentUser(false)},120);
    }
    schedulePendingOpen(220);
  }
  function scheduleUserReady(delay=120){
    if(readyTimer)clearTimeout(readyTimer);
    readyTimer=setTimeout(()=>{readyTimer=null;onUserReady()},delay);
  }

  pending();registerSw();
  const baseShell=window.renderShell;
  if(typeof baseShell==='function')window.renderShell=function(u){const out=baseShell.apply(this,arguments);scheduleUserReady(60);return out};
  window.addEventListener('pageshow',()=>scheduleUserReady(120));
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')scheduleUserReady(120)});
  scheduleUserReady(150);
  window.ENL_PUSH_SESSION_VERSION=VERSION;
})();
