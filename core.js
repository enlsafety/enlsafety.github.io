const APP_VERSION = '2.0.0';
const DB_KEY = 'enl_safety_v3';
const SESSION_KEY = 'enl_safety_session_v3';
const OLD_KEY = 'enl_accident_demo_v1';
const MAX_PHOTOS = 8;
const ATTACHMENT_API = 'https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-attachment-v411';
const ATTACHMENT_CLIENT = 'incident-report-v2';
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const DEMO_HASHES = {
  '1111':'0ffe1abd1a08215353c233d6e009613e95eec4253832a761af28ff37ac5a150c',
  '2222':'edee29f882543b956620b26d0ee0e7e950399b1c4222f5de05e06425b4c995e9',
  '3333':'318aee3fed8c9d040d35a7fc1fa776fb31303833aa2de885354ddf3d44d8fb69'
};
let data = loadData();
let session = loadSession();
let incidentPhotos = [];
let actionPhotos = [];
let currentView = '';
let accountMenuOpen = false;

const app = document.getElementById('app');
const incidentPhotoInput = document.getElementById('incidentPhotoInput');
const actionPhotoInput = document.getElementById('actionPhotoInput');

function uid(prefix='id'){return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`}
function nowISO(){return new Date().toISOString()}
function localDT(d=new Date()){return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
function esc(v=''){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function fmt(v){if(!v)return '-';if(/^\d{4}-\d{2}-\d{2}$/.test(v))return v;try{return new Intl.DateTimeFormat('ko-KR',{year:'2-digit',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v))}catch{return v}}
function dday(v){if(!v)return '-';const a=new Date(v);a.setHours(0,0,0,0);const b=new Date();b.setHours(0,0,0,0);const n=Math.ceil((a-b)/86400000);return n===0?'오늘':n>0?`D-${n}`:`D+${Math.abs(n)}`}
function siteById(id){return data.sites.find(s=>s.id===id)}
function userById(id){return data.users.find(u=>u.id===id)}
function currentUser(){return session?userById(session.userId):null}
function roleName(role){return role==='worker'?'일반근로자':role==='field'?'현장관리':role==='safety'?'안전관리자':role==='executive'?'경영진':role==='manager'||role==='final'?'관리자':'사용자'}
function categoryName(v){return v==='person'?'대인사고':v==='property'?'대물사고':'아차사고'}
function statusName(v){return v==='reported'?'검토대기':v==='approved'?'승인':'종결'}
function priorityName(v){return v==='urgent'?'긴급':v==='important'?'중요':'일반'}
function actionStatusName(v){return v==='planned'?'조치예정':v==='in_progress'?'조치중':v==='submitted'?'검토요청':v==='approved'?'조치완료':'미등록'}
function badge(cls,text){return `<span class="pill ${cls}">${esc(text)}</span>`}
function statusBadge(v){return badge(v==='reported'?'p-reported':v==='approved'?'p-approved':'p-closed',statusName(v))}
function priorityBadge(v){return v==='urgent'||v==='important'?badge('p-'+v,priorityName(v)):''}
function categoryBadge(v){return badge(v==='person'?'p-person':v==='property'?'p-property':'p-near',categoryName(v))}
function legalBadge(i){return i.legalReview?badge('p-review','법적 검토 필요'):''}
function actionBadge(i){const s=i.corrective?.status;return s?badge(s==='approved'?'p-done':'p-review',actionStatusName(s)):badge('p-normal','조치 미등록')}

function defaultData(){return {version:3,sites:[{id:'site-hq',name:'본사'},{id:'site-dongtan',name:'동탄 현장'},{id:'site-yongin',name:'용인 현장'},{id:'site-pyeongtaek',name:'평택 물류'},{id:'site-a',name:'A 골프장'},{id:'site-b',name:'B 골프장'}],users:[{id:'u-field-demo',username:'field01',name:'동탄 현장소장',role:'field',siteId:'site-dongtan',passwordHash:DEMO_HASHES['1111'],active:true,createdAt:nowISO()},{id:'u-safety-demo',username:'safety',name:'안전관리자',role:'safety',siteId:null,passwordHash:DEMO_HASHES['2222'],active:true,createdAt:nowISO()},{id:'u-final-demo',username:'manager',name:'최종관리자',role:'manager',siteId:null,passwordHash:DEMO_HASHES['3333'],active:true,createdAt:nowISO()}],incidents:[]}}
function migrateOld(base){try{const old=JSON.parse(localStorage.getItem(OLD_KEY)||'null');if(!old)return base;const siteMap={};for(const name of old.sites||[]){let s=base.sites.find(x=>x.name===name);if(!s){s={id:uid('site'),name};base.sites.push(s)}siteMap[name]=s.id}for(const o of old.incidents||[]){const category=(o.injuredName||'').trim()?'person':'near_miss',sev=o.severity==='중대'?'major':o.severity==='보통'?'moderate':'minor',leaveEstimate=category==='person'?'unknown':'none',priority=computePriority(category,sev,o.type||'기타',false,leaveEstimate);base.incidents.push({id:o.id||uid('inc'),siteId:siteMap[o.site]||base.sites[0].id,category,eventType:o.type||'기타',severity:sev,leaveEstimate,potentialMajor:false,injuredName:o.injuredName||'',job:o.job||'',summary:o.summary||'',immediateAction:o.immediateAction||'',photos:o.photos||[],reporterName:o.reporter||'현장소장',reporterId:null,occurredAt:o.occurredAt||nowISO(),createdAt:o.createdAt||nowISO(),updatedAt:o.updatedAt||nowISO(),status:o.status||'reported',priority,legalReview:false,safetyNote:o.safetyNote||'',approvedBy:o.approvedBy||'',approvedAt:o.approvedAt||null,closedAt:o.closedAt||null,corrective:null})}}catch(e){console.warn('old data migration skipped',e)}return base}
function loadData(){try{const v=JSON.parse(localStorage.getItem(DB_KEY)||'null');if(v?.version===3)return v}catch(e){}const d=migrateOld(defaultData());localStorage.setItem(DB_KEY,JSON.stringify(d));return d}
function saveData(){localStorage.setItem(DB_KEY,JSON.stringify(data));try{window.enlDataBroadcastChannel=window.enlDataBroadcastChannel||new BroadcastChannel('enl_safety_v3');window.enlDataBroadcastChannel.postMessage('update')}catch(e){}}
function loadSession(){try{return JSON.parse(localStorage.getItem(SESSION_KEY)||'null')}catch{return null}}
function saveSession(){if(session)localStorage.setItem(SESSION_KEY,JSON.stringify(session));else localStorage.removeItem(SESSION_KEY)}
async function sha256(text){const b=new TextEncoder().encode(text);const h=await crypto.subtle.digest('SHA-256',b);return [...new Uint8Array(h)].map(x=>x.toString(16).padStart(2,'0')).join('')}
function computePriority(category,severity,eventType,potentialMajor,leaveEstimate){const highRisk=['화재/폭발','붕괴/전도','감전','질식/중독','차량/중장비','추락'];if(severity==='major'||potentialMajor||leaveEstimate==='fatal'||leaveEstimate==='longterm'||highRisk.includes(eventType))return 'urgent';if(category==='person'||severity==='moderate'||leaveEstimate==='3plus')return 'important';return 'normal'}
function computeLegalReview(category,severity,leaveEstimate){return category==='person'&&(severity==='major'||leaveEstimate==='fatal'||leaveEstimate==='3plus'||leaveEstimate==='longterm')}

function defaultViewFor(user){return user.role==='field'?'report':user.role==='safety'?'dashboard':'approved'}
function render(){const u=currentUser();if(!u||!u.active){session=null;saveSession();renderLogin();return}if(!currentView)currentView=defaultViewFor(u);renderShell(u)}
function renderLogin(){app.innerHTML=`<div class="login-page"><div class="login-card"><div class="login-brand"><div class="logo system-brand-logo"><img class="enl-system-mark" src="assets/brand/enl-name.webp" width="1860" height="688" alt="" aria-hidden="true"></div><div><h1>이앤엘 사고보고</h1><p>현장 사고 · 개선조치 · 승인 관리</p></div></div><form id="loginForm"><label><span>아이디</span><input id="loginId" autocomplete="username" placeholder="아이디 입력" required></label><label><span>비밀번호</span><input id="loginPw" type="password" autocomplete="current-password" placeholder="비밀번호 입력" required></label><div id="loginError" class="login-error hide"></div><button class="primary" type="submit">로그인</button></form><div class="demo-box"><b>테스트 계정</b><div class="demo-row"><span>현장소장</span><span>field01 / 1111</span></div><div class="demo-row"><span>안전관리자</span><span>safety / 2222</span></div><div class="demo-row"><span>관리자</span><span>manager / 3333</span></div></div></div></div>`;document.getElementById('loginForm').onsubmit=doLogin}
async function doLogin(e){e.preventDefault();const id=document.getElementById('loginId').value.trim(),pw=document.getElementById('loginPw').value,h=await sha256(pw),u=data.users.find(x=>x.username===id&&x.active);if(!u||u.passwordHash!==h){const er=document.getElementById('loginError');er.textContent='아이디 또는 비밀번호를 확인해 주세요.';er.classList.remove('hide');return}session={userId:u.id,loggedAt:nowISO()};saveSession();currentView=defaultViewFor(u);render()}
function renderShell(u){const site=siteById(u.siteId)?.name||'전체 사업장';app.innerHTML=`<div class="app-shell"><header class="topbar"><div class="brand"><div class="logo system-brand-logo"><img class="enl-system-mark" src="assets/brand/enl-name.webp" width="1860" height="688" alt="" aria-hidden="true"></div><div><h1>사고보고</h1><p>현장 사고 접수 · 개선조치 · 승인 관리</p></div></div><div class="user-wrap"><button id="userChip" class="user-chip"><div class="avatar">${esc(u.name.slice(0,2))}</div><div><b>${esc(u.name)}</b><small>${roleName(u.role)} · ${esc(site)}</small></div><span class="chev">⌄</span></button><div id="userMenu" class="user-menu ${accountMenuOpen?'':'hide'}"><div class="who"><b>${esc(u.name)}</b><span>${roleName(u.role)} · ${esc(site)}</span></div><button id="changePwBtn">비밀번호 변경</button><button id="logoutBtn" class="danger">로그아웃</button></div></div></header><main class="main"><div class="role-banner">● ${roleBanner(u)}</div>${renderNav(u)}<div id="view"></div><div class="footer-note">이앤엘 사고보고 ${APP_VERSION}</div></main><div id="modalRoot"></div></div>`;document.getElementById('userChip').onclick=()=>{accountMenuOpen=!accountMenuOpen;document.getElementById('userMenu').classList.toggle('hide',!accountMenuOpen)};document.getElementById('logoutBtn').onclick=()=>{session=null;saveSession();currentView='';accountMenuOpen=false;render()};document.getElementById('changePwBtn').onclick=openPasswordModal;document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{currentView=b.dataset.view;renderShell(currentUser())});renderCurrentView(u)}
function roleBanner(u){if(u.role==='field')return `${siteById(u.siteId)?.name||'소속 사업장'} 사고 등록·누적기록·개선조치만 볼 수 있습니다.`;if(u.role==='safety')return '전체 사업장을 조회하고 사고 승인·수정·삭제·조치검토·현장/사용자 관리를 할 수 있습니다.';return '안전관리자가 승인한 사고만 조회할 수 있습니다.'}
function renderNav(u){const items=u.role==='field'?[['report','사고 보고하기'],['action','사고 조치하기'],['history','우리 사업장 기록']]:u.role==='safety'?[['dashboard','대시보드'],['incidents','전체 사고'],['actions','개선조치'],['sites','현장관리'],['users','사용자관리']]:[['approved','승인 사고 조회']];return `<nav class="navtabs">${items.map(([v,t])=>`<button data-view="${v}" class="${currentView===v?'on':''}">${t}</button>`).join('')}</nav>`}
function renderCurrentView(u){const root=document.getElementById('view');if(u.role==='field'){if(currentView==='report')return renderReport(root,u);if(currentView==='action')return renderFieldActions(root,u);return renderFieldHistory(root,u)}if(u.role==='safety'){if(currentView==='dashboard')return renderDashboard(root,u);if(currentView==='incidents')return renderAllIncidents(root,u);if(currentView==='actions')return renderSafetyActions(root,u);if(currentView==='sites')return renderSites(root,u);return renderUsers(root,u)}renderFinalApproved(root,u)}
function renderReport(root,u){const site=siteById(u.siteId);root.innerHTML=`<div class="grid2"><form id="reportForm" class="panel"><div class="section-head"><div><div class="ey">현장 즉시보고</div><h2>사고 보고하기</h2><p>현장소장은 본인 소속 사업장 사고만 등록합니다.</p></div></div><div class="formgrid"><label class="lbl"><span>사업장</span><input value="${esc(site?.name||'-')}" disabled></label><label class="lbl"><span>발생 일시 *</span><input id="occurredAt" type="datetime-local" value="${localDT()}" required></label><label class="lbl"><span>사고 구분 *</span><select id="category"><option value="person">대인사고</option><option value="property">대물사고</option><option value="near_miss">아차사고</option></select></label><label class="lbl"><span>사고 유형 *</span><select id="eventType">${eventTypeOptions()}</select></label><label class="lbl"><span>사고 정도 *</span><select id="severity"><option value="minor">경미</option><option value="moderate">보통</option><option value="major">중대</option></select></label><label class="lbl"><span>치료/휴업 예상</span><select id="leaveEstimate"><option value="unknown">미확인</option><option value="none">휴업 없음</option><option value="under3">3일 미만 예상</option><option value="3plus">3일 이상 예상</option><option value="longterm">장기치료/중상 가능</option></select></label><label class="lbl"><span>사고자 성명</span><input id="injuredName"></label><label class="lbl"><span>직종/업무</span><input id="job"></label></div><label class="lbl"><span>사고 내용 *</span><textarea id="summary" rows="4" required></textarea></label><label class="lbl"><span>현장 즉시조치 *</span><textarea id="immediateAction" rows="3" required></textarea></label><label class="lbl"><span><input id="potentialMajor" type="checkbox" style="width:auto;margin-right:6px">중대사고 잠재위험</span></label>${photoPickerHtml('incident')}<button class="primary full" type="submit">사고보고 등록</button></form><aside class="panel"><h2>우리 사업장 현황</h2><div id="fieldStats" class="cards"></div><div id="fieldRecent"></div></aside></div>`;incidentPhotos=[];renderPhotoThumbs('incident');bindPhotoButtons();document.getElementById('reportForm').onsubmit=e=>submitIncident(e,u);renderFieldMini(u)}
function eventTypeOptions(selected=''){const arr=['넘어짐','부딪힘','맞음(날아옴)','베임/찔림','끼임','추락','차량/중장비','감전','화재/폭발','붕괴/전도','질식/중독','근골격','설비/시설 파손','기타'];return arr.map(x=>`<option ${x===selected?'selected':''}>${x}</option>`).join('')}

function attachmentProof(){const u=currentUser?.()||{},su=typeof session!=='undefined'?(session?.manager||session?.worker||{}):{};const same=String(u.id||u.personnelId)===String(su.id||su.personnelId);return {actorPasswordHash:u.passwordHash||(same?su.passwordHash:undefined),actorPinHash:u.pinHash||(same?su.pinHash:undefined)}}
function attachmentActor(){const u=currentUser?.();return u?{id:u.id||u.personnelId||u.username||'',name:u.name||'',role:u.role==='final'?'manager':u.role||'',position:u.position||u.jobTitle||'',siteId:u.siteId||''}:null}
function ensureAttachmentStyle(){if(document.getElementById('enlAttachmentStyle411'))return;const s=document.createElement('style');s.id='enlAttachmentStyle411';s.textContent=`.attach-grid411{display:grid;grid-template-columns:repeat(auto-fill,minmax(125px,1fr));gap:9px}.attach-card411{position:relative;min-width:0;min-height:104px;border:1px solid #ccd9e4;border-radius:12px;background:#f8fbfd;overflow:hidden;display:flex;align-items:center;justify-content:center;text-align:center;padding:9px;box-sizing:border-box}.attach-card411 .attach-preview411>img{display:block;width:100%;height:100%;min-width:0;min-height:0;object-fit:contain;border-radius:8px}.attach-file411{display:grid;gap:5px;justify-items:center;color:#36536f;font-size:12px;font-weight:800;word-break:break-all}.attach-preview411{width:100%;height:126px;min-width:0;display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:8px;background:#eef4f8}.attach-pdf-preview411{width:100%;height:100%;border:0;background:#fff;pointer-events:none}.attach-preview-loading411{font-size:11px;color:#6e8293;font-weight:800;padding:8px}.attach-icon411{font-size:30px}.attach-open411{position:absolute;inset:0;border:0;background:transparent;cursor:pointer}.attach-remove411{position:absolute;right:5px;top:5px;z-index:2;width:27px;height:27px;border:0;border-radius:999px;background:rgba(25,50,72,.78);color:#fff;font-weight:900}.attach-gallery411{margin-top:12px}.attach-meta411{font-size:11px;color:#75879a}@media(max-width:620px){.attach-preview411{height:116px}}`;document.head.appendChild(s)}
function attachmentKind(a){if(typeof a==='string')return /^(?:data:application\/pdf)|\.pdf(?:$|[?#])/i.test(a)?'pdf':'image';return a?.kind||(String(a?.mime||'').includes('pdf')?'pdf':'image')}
function attachmentName(a,i=0){if(typeof a==='string')return `사진 ${i+1}`;return a?.name||`${attachmentKind(a)==='pdf'?'PDF':'사진'} ${i+1}`}
function attachmentDirectUrl(a){if(typeof a==='string')return a;if(!a||typeof a!=='object')return '';return a.previewUrl||a.url||a.storageUrl||a.dataUrl||''}
function persistAttachment(a){if(typeof a==='string')return a;if(!a||typeof a!=='object')return a;const {previewUrl,previewExpiresAt,signedUrl,...rest}=a;if(rest.path){delete rest.url;delete rest.storageUrl;delete rest.dataUrl;delete rest.base64}return rest}
function fileToBase64(file){return file.arrayBuffer().then(buf=>{const bytes=new Uint8Array(buf);let binary='';const chunk=0x8000;for(let i=0;i<bytes.length;i+=chunk)binary+=String.fromCharCode(...bytes.subarray(i,i+chunk));return btoa(binary)})}
const evidenceDocumentExtensions=new Set('hwp hwpx doc docx xls xlsx ppt pptx txt csv odt ods odp zip'.split(' '));
function fileExtension(name){return String(name||'').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]||''}
function inferMime(file){
  const ext=fileExtension(file.name);
  if(evidenceDocumentExtensions.has(ext))return 'application/octet-stream';
  if(ext==='pdf')return 'application/pdf';
  const byExtension={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',heic:'image/heic',heif:'image/heif'};
  return byExtension[ext]||file.type||'';
}
async function attachmentRequest(body,timeout=60000){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);try{return await fetch(ATTACHMENT_API,{method:'POST',headers:{'Content-Type':'application/json','X-ENL-App':ATTACHMENT_CLIENT},body,cache:'no-store',signal:controller.signal})}finally{clearTimeout(timer)}}
async function uploadAttachment(file,scope,options={}){
  const actor=attachmentActor();if(!actor)throw new Error('로그인 정보를 확인하지 못했습니다.');
  const mime=inferMime(file);const documentFile=scope==='incident'&&evidenceDocumentExtensions.has(fileExtension(file.name));
  if(!(mime.startsWith('image/')||mime==='application/pdf'||documentFile))throw new Error('지원하지 않는 파일 형식입니다. 사진, PDF 또는 지원 문서를 선택해 주세요.');
  const prepared=!documentFile&&window.ENLImageOptimizer?await window.ENLImageOptimizer.prepare(file,options):{file,optimization:null},upload=prepared.file;
  if(upload.size>MAX_ATTACHMENT_BYTES)throw new Error('화질을 유지한 파일이 8MB를 넘습니다. 원본을 별도 보관하고 8MB 이하의 파일을 선택해 주세요.');
  const base64=await fileToBase64(upload),body=JSON.stringify({...attachmentProof(),action:'upload',actor,scope,file:{name:upload.name||'file',mime:inferMime(upload),size:upload.size,base64,optimization:prepared.optimization}});
  let r;try{r=await attachmentRequest(body)}catch(e){throw new Error('파일 전송이 완료되지 않았습니다. 연결을 확인한 뒤 같은 파일을 다시 선택해 주세요.')}const j=await r.json().catch(()=>({}));
  if(!r.ok||j?.ok===false)throw new Error(j?.message==='file_too_large'?'파일은 8MB 이하만 등록할 수 있습니다.':'파일 업로드에 실패했습니다. 같은 파일을 다시 선택해 재시도해 주세요.');
  const a=j.attachment;if(!a?.path)throw new Error('첨부파일 저장 결과를 확인하지 못했습니다. 다시 시도해 주세요.');
  if(prepared.optimization&&!a.optimization)a.optimization=prepared.optimization;
  try{const urls=await signAttachments([a.path]);if(urls[a.path])a.previewUrl=urls[a.path]}catch(e){}
  return a;
}
async function signAttachments(paths){const actor=attachmentActor();if(!actor||!paths.length)return{};const r=await attachmentRequest(JSON.stringify({...attachmentProof(),action:'sign',actor,paths}),20000);const j=await r.json().catch(()=>({}));return r.ok&&j?.ok!==false?(j.urls||{}):{}}
function writeResponsiveImageViewer(w,url,name='사고사진'){
  if(!w)return false;
  const safeUrl=esc(url),safeName=esc(name||'사고사진');
  w.document.open();
  w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=8,user-scalable=yes,viewport-fit=cover"><meta name="theme-color" content="#0b1117"><title>${safeName}</title><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;height:100dvh;overflow:hidden;background:#0b1117;color:#fff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.viewer{position:fixed;inset:0;display:grid;grid-template-rows:auto minmax(0,1fr);background:#0b1117}.bar{min-height:52px;padding:calc(7px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right)) 7px calc(10px + env(safe-area-inset-left));display:flex;align-items:center;gap:7px;background:rgba(11,17,23,.96);border-bottom:1px solid rgba(255,255,255,.12);z-index:5}.title{min-width:0;flex:1;font-size:14px;font-weight:850;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bar button{min-width:44px;min-height:38px;border:1px solid rgba(255,255,255,.22);border-radius:9px;background:#18232d;color:#fff;font-size:13px;font-weight:850;padding:0 11px}.stage{position:relative;min-width:0;min-height:0;width:100%;height:100%;overflow:auto;overscroll-behavior:contain;touch-action:pan-x pan-y pinch-zoom;-webkit-overflow-scrolling:touch;background:#05080b}.canvas{min-width:100%;min-height:100%;display:flex;align-items:center;justify-content:center}.photo{display:block;max-width:none;max-height:none;object-fit:contain;user-select:none;-webkit-user-select:none;-webkit-user-drag:none}.hint{position:absolute;left:50%;bottom:calc(12px + env(safe-area-inset-bottom));transform:translateX(-50%);pointer-events:none;background:rgba(0,0,0,.56);border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:7px 11px;font-size:11px;font-weight:750;white-space:nowrap;opacity:.9}.loading{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#cbd7e0;font-size:14px}@media(min-width:700px){.bar{min-height:60px;padding-top:calc(9px + env(safe-area-inset-top));padding-bottom:9px}.title{font-size:16px}.bar button{min-height:42px;font-size:14px}.hint{font-size:12px}}@media(min-width:1100px){.bar{padding-left:max(18px,env(safe-area-inset-left));padding-right:max(18px,env(safe-area-inset-right))}.bar button{min-width:50px}}@media(orientation:landscape) and (max-height:600px){.bar{min-height:46px;padding-top:calc(5px + env(safe-area-inset-top));padding-bottom:5px}.bar button{min-height:34px}.hint{bottom:calc(7px + env(safe-area-inset-bottom))}}</style></head><body><div class="viewer"><div class="bar"><div class="title">${safeName}</div><button type="button" id="fit">화면맞춤</button><button type="button" id="actual">원본크기</button><button type="button" id="close">닫기</button></div><div class="stage" id="stage"><div class="canvas" id="canvas"><div class="loading" id="loading">원본 사진을 불러오는 중입니다…</div><img class="photo" id="photo" src="${safeUrl}" alt="${safeName}" draggable="false"></div><div class="hint" id="hint">처음에는 화면에 꽉 맞춰 표시됩니다 · 필요하면 핀치 확대</div></div></div><script>(function(){const stage=document.getElementById('stage'),canvas=document.getElementById('canvas'),img=document.getElementById('photo'),loading=document.getElementById('loading'),hint=document.getElementById('hint');let mode='fit',lastTap=0;function center(){requestAnimationFrame(()=>{stage.scrollLeft=Math.max(0,(canvas.scrollWidth-stage.clientWidth)/2);stage.scrollTop=Math.max(0,(canvas.scrollHeight-stage.clientHeight)/2)})}function sizeFit(){if(!img.naturalWidth||!img.naturalHeight)return;const sw=Math.max(1,stage.clientWidth),sh=Math.max(1,stage.clientHeight),scale=Math.min(sw/img.naturalWidth,sh/img.naturalHeight);const w=Math.max(1,Math.round(img.naturalWidth*scale)),h=Math.max(1,Math.round(img.naturalHeight*scale));img.style.width=w+'px';img.style.height=h+'px';canvas.style.width=sw+'px';canvas.style.height=sh+'px';canvas.style.minWidth=sw+'px';canvas.style.minHeight=sh+'px';stage.scrollLeft=0;stage.scrollTop=0;mode='fit'}function sizeActual(){if(!img.naturalWidth||!img.naturalHeight)return;const sw=Math.max(1,stage.clientWidth),sh=Math.max(1,stage.clientHeight),w=img.naturalWidth,h=img.naturalHeight;img.style.width=w+'px';img.style.height=h+'px';canvas.style.width=Math.max(sw,w)+'px';canvas.style.height=Math.max(sh,h)+'px';canvas.style.minWidth=sw+'px';canvas.style.minHeight=sh+'px';mode='actual';center()}function toggle(){mode==='fit'?sizeActual():sizeFit()}function refit(){if(mode==='fit')sizeFit()}img.addEventListener('load',()=>{loading.style.display='none';sizeFit();setTimeout(()=>hint.style.opacity='.45',2200);setTimeout(()=>hint.style.display='none',5000)});img.addEventListener('error',()=>{loading.textContent='사진을 표시하지 못했습니다.';loading.style.display='flex'});document.getElementById('fit').onclick=sizeFit;document.getElementById('actual').onclick=sizeActual;document.getElementById('close').onclick=()=>window.close();stage.addEventListener('dblclick',e=>{e.preventDefault();toggle()});stage.addEventListener('touchend',()=>{const now=Date.now();if(now-lastTap<320){toggle();lastTap=0}else lastTap=now},{passive:true});window.addEventListener('resize',refit);window.addEventListener('orientationchange',()=>setTimeout(refit,100));if(window.visualViewport)window.visualViewport.addEventListener('resize',refit);if(img.complete&&img.naturalWidth){loading.style.display='none';sizeFit()}})();<\/script></body></html>`);
  w.document.close();
  try{w.focus()}catch(e){}
  return true;
}
async function openAttachment(a){
  if(!a)return;
  const kind=attachmentKind(a),name=attachmentName(a,0),direct=a?.path?'':attachmentDirectUrl(a);
  if(kind==='file'){
    try{
      const url=a.path?(await signAttachments([a.path]))[a.path]:direct;
      if(!url)throw Error('missing');
      const response=await fetch(url,{cache:'no-store'});
      if(!response.ok)throw Error('download');
      const href=URL.createObjectURL(new Blob([await response.arrayBuffer()],{type:'application/octet-stream'}));
      const link=document.createElement('a');link.href=href;link.download=name;
      document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);
    }catch{alert('첨부자료를 내려받지 못했습니다. 다시 시도해 주세요.');}
    return;
  }
  if(direct){
    const w=window.open('','_blank');
    if(kind==='image'){
      if(w)return writeResponsiveImageViewer(w,direct,name);
      return alert('원본 사진 창을 열지 못했습니다. 브라우저의 팝업 허용 설정을 확인해 주세요.');
    }
    if(w)w.location.replace(direct);else window.location.href=direct;
    return;
  }
  const path=a?.path;if(!path)return alert('첨부파일 경로를 확인할 수 없습니다.');
  const w=window.open('','_blank');
  if(w){w.document.write('<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><body style="margin:0;background:#0b1117;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100dvh"><div>원본 파일을 불러오는 중입니다…</div></body>');w.document.close()}
  try{
    const urls=await signAttachments([path]),url=urls[path];if(!url)throw new Error('sign_failed');
    if(kind==='image'){
      if(w){writeResponsiveImageViewer(w,url,name);const image=w.document.getElementById?.('photo');image?.addEventListener('error',async()=>{try{const fresh=await signAttachments([path]);if(fresh[path])image.src=fresh[path]}catch(e){}},{once:true});return true}
      return alert('원본 사진 창을 열지 못했습니다. 브라우저의 팝업 허용 설정을 확인해 주세요.');
    }
    if(w)w.location.replace(url);else window.location.href=url;
  }catch(e){try{w?.close()}catch(_){}alert('첨부파일을 열지 못했습니다. 다시 시도해 주세요.')}
}
function attachmentPreviewHtml(a,i=0){const kind=attachmentKind(a),name=attachmentName(a,i),preview=attachmentDirectUrl(a);if(kind==='file')return `<div class="attach-file411"><b>${esc(name)}</b><small>원본 파일 내려받기</small></div>`;if(kind==='image'&&preview)return `<img src="${esc(preview)}" alt="${esc(name)}">`;if(kind==='pdf'&&preview)return `<iframe class="attach-pdf-preview411" src="${esc(preview)}#toolbar=0&navpanes=0&scrollbar=0" title="${esc(name)} 미리보기" loading="lazy"></iframe>`;return `<div class="attach-file411"><span class="attach-icon411">${kind==='pdf'?'📄':'🖼️'}</span><b>${esc(name)}</b>${typeof a==='object'&&a?.size?`<span class="attach-meta411">${Math.max(1,Math.round(a.size/1024))}KB</span>`:''}<span class="attach-preview-loading411">${a?.path?'미리보기 불러오는 중…':'원본 미리보기'}</span></div>`}
function attachmentCardHtml(a,i,{removable=false}={}){const name=attachmentName(a,i);return `<div class="attach-card411" data-attach-card="${i}"><div class="attach-preview411" data-attach-preview="${i}">${attachmentPreviewHtml(a,i)}</div><button type="button" class="attach-open411" data-attach-open="${i}" aria-label="${esc(name)} 원본 열기"></button>${removable?`<button type="button" class="attach-remove411" data-rm="${i}">×</button>`:''}</div>`}
async function hydrateAttachmentPreviews(root,arr){
  const list=Array.isArray(arr)?arr:[],paths=[...new Set(list.filter(a=>a&&typeof a==='object'&&a.path).map(a=>a.path))];let urls={};
  if(paths.length){try{urls=await signAttachments(paths)}catch(e){urls={}}}
  list.forEach((a,i)=>{const box=root?.querySelector(`[data-attach-preview="${i}"]`);if(!box)return;const value=a&&typeof a==='object'&&a.path&&urls[a.path]?{...a,previewUrl:urls[a.path]}:a;box.innerHTML=attachmentPreviewHtml(value,i);
    const img=box.querySelector('img');if(a?.path&&img)img.addEventListener('error',async()=>{try{const fresh=await signAttachments([a.path]);if(fresh[a.path]&&img.isConnected)img.src=fresh[a.path]}catch(e){}},{once:true});
  });
}
function attachmentGalleryHtml(arr){const list=Array.isArray(arr)?arr:[];if(!list.length)return '';ensureAttachmentStyle();return `<div class="attach-grid411 attach-gallery411">${list.map((a,i)=>attachmentCardHtml(a,i)).join('')}</div>`}
function bindAttachmentOpen(root,arr){const list=Array.isArray(arr)?arr:[];root?.querySelectorAll('[data-attach-open]').forEach(b=>b.onclick=()=>openAttachment(list[Number(b.dataset.attachOpen)]));hydrateAttachmentPreviews(root,list)}
function photoPickerHtml(kind){ensureAttachmentStyle();return `<div class="photo-box" data-attachment-input="${kind}PhotoInput"><small class="attachment-drop-hint">파일을 이곳에 끌어다 놓거나 선택하세요.</small><div class="photo-head"><b>${kind==='incident'?'현장 첨부자료':'개선조치 사진 / PDF'}</b><small id="${kind}PhotoCount">0 / ${MAX_PHOTOS}개</small></div><div class="photo-actions"><button type="button" class="secondary" id="${kind}PhotoBtn">${kind==='incident'?'사진 또는 파일 선택':'사진 / PDF 선택 / 촬영'}</button><button type="button" class="secondary" id="${kind}CameraBtn">사진 촬영</button></div><label style="display:flex;gap:7px;align-items:flex-start;font-size:13px;line-height:1.5;margin:8px 0"><input id="${kind}PreserveOriginal" type="checkbox" style="width:18px;min-width:18px;margin-top:2px">${kind==='incident'?'원본사진 저장':'증빙 원본 그대로 보존 (작은 글씨, 균열, 상처 등의 정밀 확인용)'}</label>${kind==='incident'?'<small style="display:block;color:#60788d;margin-bottom:8px">사진, PDF, 한글, 워드, 엑셀, PPT, 텍스트, ODF, ZIP 파일을 첨부할 수 있습니다. 파일당 최대 8MB입니다.</small>':'<small style="display:block;color:#60788d;margin-bottom:8px">선택 전 체크하면 원본을 저장합니다. 일반 사진은 해상도를 유지해 자동 압축하며 PDF는 변경하지 않습니다.</small>'}<div id="${kind}Thumbs" class="attach-grid411"></div></div>`}
function bindPhotoButtons(){const a=document.getElementById('incidentPhotoBtn');if(a)a.onclick=()=>incidentPhotoInput.click();const b=document.getElementById('actionPhotoBtn');if(b)b.onclick=()=>actionPhotoInput.click();for(const kind of ['incident','action']){const camera=document.getElementById(kind+'CameraBtn');if(camera)camera.onclick=()=>{const input=document.createElement('input');input.type='file';input.accept='image/*';input.setAttribute('capture','environment');input.hidden=true;document.body.append(input);input.onchange=async e=>{try{await selectFormFiles(e,kind)}finally{input.remove()}};input.addEventListener('cancel',()=>input.remove(),{once:true});input.click()}}}
async function selectFormFiles(event,kind){
  const input=event.target,form=document.getElementById(kind+'PhotoBtn')?.closest('form');
  const list=kind==='incident'?incidentPhotos:actionPhotos;
  const files=await addFiles(list,input.files,kind,{form});input.value='';
  if(form&&!form.isConnected){window.ENLFormDrafts?.forForm(form)?.capture(files);return;}
  if(kind==='incident')incidentPhotos=files;else actionPhotos=files;
  renderPhotoThumbs(kind);
}
incidentPhotoInput.onchange=e=>selectFormFiles(e,'incident');
actionPhotoInput.onchange=e=>selectFormFiles(e,'action');
const attachmentFormLocks=new WeakMap();
function lockAttachmentForm(form){
  if(!form)return()=>{};
  let lock=attachmentFormLocks.get(form);
  if(lock){lock.count++;return()=>unlockAttachmentForm(form)}
  const buttons=[...form.querySelectorAll('button,input[type="submit"],input[type="file"]')].map(el=>({el,disabled:el.disabled})),guard=e=>{e.preventDefault();e.stopImmediatePropagation();alert('첨부파일 확인과 업로드가 끝난 뒤 저장해 주세요.')};
  const status=document.createElement('p');status.setAttribute('role','status');status.textContent='사진 화질 확인 및 첨부파일 업로드 중입니다…';status.style.cssText='color:#315d7b;font-size:13px;line-height:1.5';form.appendChild(status);
  lock={count:1,buttons,guard,status};attachmentFormLocks.set(form,lock);buttons.forEach(({el})=>el.disabled=true);form.addEventListener('submit',guard,true);form.setAttribute('aria-busy','true');
  return()=>unlockAttachmentForm(form);
}
function unlockAttachmentForm(form){const lock=attachmentFormLocks.get(form);if(!lock||--lock.count>0)return;lock.buttons.forEach(({el,disabled})=>el.disabled=disabled);form.removeEventListener('submit',lock.guard,true);form.removeAttribute('aria-busy');lock.status.remove();attachmentFormLocks.delete(form)}
async function addFiles(list,fileList,kind='incident',options={}){
  const left=MAX_PHOTOS-list.length;if(left<=0){alert('첨부파일은 최대 8개까지 등록할 수 있습니다.');return list}
  const next=[...list],control=document.getElementById(`${kind}PreserveOriginal`),preserveOriginal=options.preserveOriginal??(control?control.checked:true),form=options.form||document.getElementById(`${kind}PhotoBtn`)?.closest('form'),unlock=lockAttachmentForm(form),finish=window.ENLProcessing?.begin();
  try{for(const f of [...fileList].slice(0,left)){try{const attachment=await uploadAttachment(f,kind==='action'?'action':'incident',{preserveOriginal});if(!attachment.path||!next.some(item=>item?.path===attachment.path))next.push(attachment)}catch(e){console.warn(e);alert(e?.message||'파일을 등록하지 못했습니다.')}}return next}finally{unlock();finish?.()}
}
function compressImage(file){return new Promise((resolve,reject)=>{const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{const max=1400,r=Math.min(1,max/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*r);c.height=Math.round(img.height*r);c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);resolve(c.toDataURL('image/jpeg',.72))};img.onerror=reject;img.src=url})}
function renderPhotoThumbs(kind){ensureAttachmentStyle();const arr=kind==='incident'?incidentPhotos:actionPhotos,root=document.getElementById(`${kind}Thumbs`),cnt=document.getElementById(`${kind}PhotoCount`);if(!root)return;root.innerHTML=arr.map((a,i)=>attachmentCardHtml(a,i,{removable:true})).join('');if(cnt)cnt.textContent=`${arr.length} / ${MAX_PHOTOS}개`;bindAttachmentOpen(root,arr);root.querySelectorAll('[data-rm]').forEach(b=>b.onclick=e=>{e.stopPropagation();arr.splice(Number(b.dataset.rm),1);if(kind==='incident')incidentPhotos=arr;else actionPhotos=arr;renderPhotoThumbs(kind)})}
window.enlPersistAttachment=persistAttachment;window.enlAttachmentGalleryHtml=attachmentGalleryHtml;window.enlBindAttachmentOpen=bindAttachmentOpen;window.enlHydrateAttachmentPreviews=hydrateAttachmentPreviews;window.enlOpenAttachment=openAttachment;window.enlAttachmentKind=attachmentKind;
function fieldIncidents(u){return data.incidents.filter(i=>i.siteId===u.siteId).sort((a,b)=>new Date(b.occurredAt)-new Date(a.occurredAt))}
function renderFieldMini(u){const arr=fieldIncidents(u),el=document.getElementById('fieldStats');if(el)el.innerHTML=`<div class="card"><span>누적 사고</span><b>${arr.length}</b></div><div class="card important"><span>조치 필요</span><b>${arr.filter(i=>i.status!=='closed'&&i.corrective?.status!=='approved').length}</b></div>`;const r=document.getElementById('fieldRecent');if(r)r.innerHTML=arr.slice(0,5).map(i=>`<div class="summary-card"><div class="summary-top"><b>${fmt(i.occurredAt)}</b><span>${priorityBadge(i.priority)}</span></div><p>${esc(i.summary)}</p>${categoryBadge(i.category)}${statusBadge(i.status)}${actionBadge(i)}</div>`).join('')||'<div class="empty">등록된 사고가 없습니다.</div>'}
async function submitIncident(e,u){e.preventDefault();const category=document.getElementById('category').value,severity=document.getElementById('severity').value,eventType=document.getElementById('eventType').value,leaveEstimate=document.getElementById('leaveEstimate').value,potentialMajor=document.getElementById('potentialMajor').checked;const i={id:uid('inc'),siteId:u.siteId,category,eventType,severity,leaveEstimate,potentialMajor,injuredName:document.getElementById('injuredName').value.trim(),job:document.getElementById('job').value.trim(),summary:document.getElementById('summary').value.trim(),immediateAction:document.getElementById('immediateAction').value.trim(),photos:[...incidentPhotos].map(persistAttachment),reporterName:u.name,reporterId:u.id,occurredAt:new Date(document.getElementById('occurredAt').value).toISOString(),createdAt:nowISO(),updatedAt:nowISO(),status:'reported',priority:computePriority(category,severity,eventType,potentialMajor,leaveEstimate),prioritySource:'auto',legalReview:computeLegalReview(category,severity,leaveEstimate),safetyNote:'',approvedBy:'',approvedAt:null,closedAt:null,corrective:null};data.incidents.unshift(i);saveData();incidentPhotos=[];alert(`사고가 접수되었습니다. 관리등급: ${priorityName(i.priority)}${i.legalReview?' / 법적 검토 필요':''}`);renderShell(u)}
