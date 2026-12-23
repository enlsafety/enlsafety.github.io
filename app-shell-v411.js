/* E&L Accident Report App v4.1.2 - single authoritative shell/router */
(function(){
  'use strict';
  const VERSION='4.4.38-hq-attention1';
  const roleNorm=v=>String(v||'')==='final'?'manager':String(v||'');
  const isField=u=>!!u&&['field','worker'].includes(u.role);
  const siteName=id=>{try{return window.ENLContracts?.site(id)?.site_name||siteById?.(id)?.name||window.ENL_SITE_DIRECTORY?.find(s=>String(s.id)===String(id))?.name||id||'-'}catch(e){return id||'-'}};
  const escx=v=>typeof esc==='function'?esc(v):String(v??'');
  const qsum=i=>typeof window.enlIncidentQuickSummary==='function'?window.enlIncidentQuickSummary(i):{when:fmt(i.occurredAt),site:siteName(i.siteId),headline:i.eventType||'사고',circumstance:String(i.summary||'').slice(0,90)};
  const userId=u=>String(u?.id||u?.personnelId||u?.username||'');
  const categoryNames={all:'전체',site:'사업장별',person:'대인',property:'대물',customer:'고객 사고',other:'기타'};
  const overviewStep=10;
  let overviewLimit=overviewStep,overviewSite='';
  function resetOverview(key='all'){
    category=key;overviewSite='';overviewLimit=overviewStep;
  }
  let categoryOwner='',category='all',safetyListFilter={queue:'incidents',title:'승인 전 사고'};
  // Classify the affected party or item, never a passing reference in the narrative.
  // Preserve the original report type for forms, approvals and signed records.
  function categoryOf(i){
    const d=i.reportDetails||{};
    const customer=/고객(?!사(?!고)|센터|지원|응대|관리|서비스)|내장객|이용객|방문객/;
    if(i.category==='customer')return 'customer';
    if(i.category==='person'){
      return [d.injuredName||i.injuredName,d.job||i.job].some(v=>customer.test(v||''))?'customer':'person';
    }
    if(i.category==='property')return customer.test(d.damagedItem||i.damagedItem||'')?'customer':'property';
    return 'other';
  }
  window.enlIncidentListCategory=categoryOf;
  function matchesOverview(i,filter){
    return (!filter.siteId||String(i.siteId)===String(filter.siteId))&&
      (!filter.category||filter.category==='all'||categoryOf(i)===filter.category);
  }
  function stageOf(i){
    if(i.status==='closed')return 'closed';
    if(i.status==='reported')return 'reported';
    if(['supplement','supplement_submitted','rejected'].includes(i.status))return 'supplement_any';
    if(i.status!=='approved')return 'unknown';
    if(incidentQueue(i)==='approval-wait')return 'approval';
    const action=i.corrective;
    if(action?.status==='submitted')return 'action_review';
    if(action?.status==='approved')return 'unknown';
    // Readers receive only the status until approval. A redacted plan is still a plan.
    if(['planned','in_progress','rejected'].includes(action?.status))return 'action_progress';
    if(!action?.planAt&&!String(action?.planDetail||'').trim())return 'plan_missing';
    if(!action.status)return 'action_progress';
    return 'unknown';
  }
  // Shared workflow indicators are independent of the signed-in user's unread count.
  const showsWorkflow=u=>['safety','manager','executive'].includes(roleNorm(u?.role));
  function css(){if(document.getElementById('shell411Css'))return;const s=document.createElement('style');s.id='shell411Css';s.textContent=`
    html,body{height:auto!important;min-height:100%!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior-y:auto!important;-webkit-overflow-scrolling:touch}#app,.app-shell.shell-v411{height:auto!important;min-height:100dvh!important;overflow:visible!important}.app-shell.shell-v411 .main{max-width:1180px;margin:0 auto;padding:16px;overflow:visible!important;touch-action:auto}.shell411-nav:empty{display:none}.shell411-nav{display:flex;gap:7px;flex-wrap:wrap;margin:0 0 14px}.shell411-nav button{min-height:44px;border:1px solid #c7d6e3;border-radius:11px;background:#fff;color:#36536f;padding:0 14px;font-weight:900}.shell411-nav button.on{background:#173b66;border-color:#173b66;color:#fff}.shell411-safety-home{display:grid;gap:13px;overflow:visible!important;touch-action:auto}.shell411-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap}.shell411-head h2{margin:0;color:#173b66;font-size:25px}.shell411-head p{margin:5px 0 0;color:#6a7e90}.shell411-head-actions{display:flex;gap:8px;flex-wrap:wrap}.shell411-sync{margin-top:8px;color:#668096;font-size:12px;font-weight:800}
    .shell411-recent{display:grid;gap:8px}.shell411-recent button{display:grid;grid-template-columns:115px minmax(0,1fr) auto;grid-template-areas:'meta main status';gap:11px;align-items:center;width:100%;padding:12px;border:1.5px solid #d8e4ec;border-radius:13px;background:#fff;text-align:left;color:inherit;cursor:pointer}.shell411-recent button:hover,.shell411-recent button:focus-visible{border-color:#4f8bb5;outline:none;box-shadow:0 4px 13px rgba(30,93,145,.08)}.shell411-recent-meta{grid-area:meta}.shell411-recent-meta b{display:block;color:#173b66;font-size:13px}.shell411-recent-meta span{display:block;margin-top:4px;color:#718397;font-size:11px}.shell411-recent-main{grid-area:main;min-width:0}.shell411-recent-main strong{display:block;color:#203f5b;font-size:15px;line-height:1.35}.shell411-recent-main small{display:block;margin-top:5px;color:#5e7386;font-size:12px;line-height:1.45}.shell411-recent-status{grid-area:status;display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}
    .shell411-filter-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px}.shell411-filter-head h2{margin:0;color:#173b66}.shell411-filter-head p{margin:5px 0 0;color:#6b7e90}.shell411-filter-head button{min-height:42px;border:2px solid #173b66;border-radius:10px;background:#fff;color:#173b66;padding:0 13px;font-weight:900}.shell411-approval-alert{border:2px solid #d84a4a;border-radius:16px;background:#fff4f4;padding:14px;box-shadow:0 7px 20px rgba(174,48,48,.12)}.shell411-approval-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.shell411-approval-count{min-width:34px;height:34px;padding:0 9px;border-radius:999px;background:#c93434;color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:16px;font-weight:950;box-shadow:0 3px 10px rgba(174,48,48,.28)}.shell411-approval-head strong{color:#9a2929;font-size:18px}.shell411-approval-head span:last-child{color:#6d4848;font-size:12px;font-weight:800}.shell411-approval-list{display:grid;gap:7px;margin-top:11px}.shell411-approval-item{width:100%;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:11px 12px;border:1px solid #e8abab;border-radius:11px;background:#fff;text-align:left;color:inherit;cursor:pointer}.shell411-approval-item:hover,.shell411-approval-item:focus-visible{outline:3px solid rgba(201,52,52,.15);border-color:#c93434}.shell411-approval-item b{display:block;color:#762929;font-size:14px}.shell411-approval-item small{display:block;margin-top:4px;color:#786060;font-size:11px}.shell411-approval-go{display:inline-flex;align-items:center;min-height:36px;padding:0 11px;border-radius:9px;background:#c93434;color:#fff;font-size:12px;font-weight:950;white-space:nowrap}.shell411-fatal{max-width:680px;margin:40px auto;padding:24px;border:2px solid #e1b5b5;border-radius:18px;background:#fff7f7}.shell411-fatal h2{color:#8d3333}.shell411-fatal button{min-height:48px;border:0;border-radius:10px;background:#1e5d91;color:#fff;padding:0 16px;font-weight:900}@media(max-width:700px){.shell411-recent button{grid-template-columns:1fr auto;grid-template-areas:'meta status' 'main main'}.shell411-recent-status{justify-content:flex-start}}@media(max-width:560px){.app-shell.shell-v411 .main{padding:10px 8px}.shell411-nav{overflow-x:auto;flex-wrap:nowrap;padding-bottom:3px}.shell411-nav button{white-space:nowrap;min-height:42px}.shell411-head h2{font-size:22px}.shell411-head-actions{width:100%}.shell411-head-actions button{flex:1 1 145px}.shell411-recent button{padding:10px}}
  `;document.head.appendChild(s)}

  function logout(){session=null;saveSession();currentView='';try{enlPlatformSection='hub';localStorage.setItem(ENL_PLATFORM_SECTION_KEY,'hub')}catch(e){}renderLogin()}
  function incidentQueue(i){
    if(!i?.id||i.bulkInvalidation?.active)return '';
    if(i.status==='closed')return 'closed';
    if(['reported','supplement','supplement_submitted','rejected'].includes(i.status))return 'incidents';
    if(i.status!=='approved')return '';
    return i.corrective?.status==='approved'&&i.executiveApproval?.state==='pending'?'approval-wait':'actions';
  }
  window.enlIncidentQueue=incidentQueue;
  function occurrenceTime(i){
    const value=i.occurredAt||i.occurredDate||i.historicalTransfer?.occurredDate||'';
    const time=Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(value)?value+'T00:00:00+09:00':value);
    return Number.isFinite(time)?time:-Infinity;
  }
  function newestOccurrence(a,b){
    return occurrenceTime(b)-occurrenceTime(a)||String(a.id).localeCompare(String(b.id));
  }
  function incidentSiteSelect(rows,selected,id='prev429Site'){
    const sites=new Map();
    const directory=window.ENLContracts?.list?.()||data.sites||[];
    for(const site of directory){
      const id=String(site.site_id||site.id||'');
      if(id&&id!=='site-hq')sites.set(id,site.site_name||site.name||siteName(id));
    }
    for(const i of rows){
      const id=String(i.siteId||'');
      if(id&&!sites.has(id))sites.set(id,siteName(id));
    }
    if(selected&&!sites.has(selected))sites.set(selected,siteName(selected));
    const options=[...sites].sort((a,b)=>a[1].localeCompare(b[1],'ko'));
    return `<label>사업장 <select id="${id}"><option value="">전체 사업장</option>${options.map(([id,name])=>`<option value="${escx(id)}" ${id===selected?'selected':''}>${escx(name)}</option>`).join('')}</select></label>`;
  }
  const preventionStages=[
    ['', '전체'],
    ['plan_missing', '계획 작성 대기'],
    ['action_progress', '현장 조치 등록 대기'],
    ['action_review', '안전관리자 승인 대기']
  ];
  function preventionStageButtons(rows,selected){
    const counts=new Map();
    for(const row of rows){
      const stage=stageOf(row);
      counts.set(stage,(counts.get(stage)||0)+1);
    }
    return '<div class="prevention-stage-filters" role="group" aria-label="재발방지 진행단계">'+
      preventionStages.map(([key,label])=>{
        const count=key?(counts.get(key)||0):rows.length;
        return `<button type="button" data-prevention-stage="${key}" aria-pressed="${selected===key}">${label} <b>${count}건</b></button>`;
      }).join('')+'</div>';
  }
  window.enlPreventionList={newestOccurrence,siteSelect:incidentSiteSelect,stageOf,stageButtons:preventionStageButtons};
  function navItems(u){
    if(isField(u))return [];
    const role=roleNorm(u.role),items=[['home','전체 사고목록']];
    if(showsWorkflow(u))items.push(['analysis','종합분석 및 계획'],['report','사고 등록',role!=='safety']);
    return [...items,['incidents','승인 전 사고'],['actions','재발방지계획 및 조치'],['approval-wait','결재 대기']];
  }
  function navHtml(u){const items=navItems(u);
    if(!items.length)return '';
    return `<nav class="shell411-nav">${items.map(([v,t,disabled])=>`<button type="button" data-shell-view="${v}"${disabled?' disabled title="안전관리자만 등록할 수 있습니다."':''} class="${currentView===v?'on':''}">${t}</button>`).join('')}</nav>`}
  function openSafetyReport(u){window.enlResetIncidentReport?.();currentView='report';try{enlPlatformSection='incident';localStorage.setItem(ENL_PLATFORM_SECTION_KEY,enlPlatformSection)}catch(e){}renderShell(u)}

  function toggleAccountMenu(open){
    document.getElementById('userMenu')?.classList.toggle('hide',!open);
    document.getElementById('userChip')?.setAttribute('aria-expanded',String(open));
  }
  document.addEventListener('click',event=>{
    if(!event.target.closest?.('.user-wrap'))toggleAccountMenu(false);
  },true);
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&document.querySelector('#userMenu:not(.hide)')){
      toggleAccountMenu(false);document.getElementById('userChip')?.focus();
    }
  });
  function mountHarnessLauncher(role,tools){
    if(role!=='safety'||!tools)return;
    const button=document.createElement('button');
    button.type='button';
    button.className='harness-launch';
    button.setAttribute('aria-label','에이전트 관제센터 새 창 열기');
    const glyph=document.createElement('span');
    glyph.setAttribute('aria-hidden','true');
    glyph.textContent='⌾';
    const label=document.createElement('span');
    label.className='harness-launch-label';
    label.textContent='에이전트 관제센터';
    button.append(glyph,label);
    button.onclick=()=>{
      if(roleNorm(currentUser?.()?.role)!=='safety')return;
      window.open('https://enl-harness-review.sunlit-egret-8690.chatgpt.site/','_blank',
        'popup,width=1260,height=820,noopener,noreferrer');
    };
    tools.append(button);
  }
  function buildShell(u){
    const system=currentView==='system-admin';
    const frame=app.querySelector('.app-shell')?.enlWorkspaceFrame;
    const role=roleNorm(u.role),site=isField(u)?siteName(u.siteId):'전체 사업장';
    app.innerHTML=`<div ${system?'data-system-shell':''} class="app-shell shell-v411 ${isField(u)?'field-simple-mode':''}"><header class="topbar"><div class="brand"><div class="logo system-brand-logo"><img class="enl-system-mark" src="assets/brand/enl-name.webp" width="1860" height="688" alt="" aria-hidden="true"></div><div><h1>이앤엘 <span class="system-title-line">안전보건관리 통합시스템</span></h1><p>${system?'공통 업무지원 서비스':role==='safety'?'전체 사업장 사고관리':isField(u)?'현장 사고 보고 · 조치 · 기록':'최초 사고인지 · 진행상태 열람'}</p></div><span class="hub-header-welcome">${escx(u.name||'사용자')}님, 환영합니다.</span></div><div class="topbar-tools" aria-label="앱 안내와 상태"><button type="button" class="platform-return" data-platform-home>← 통합 메인</button></div><div class="user-wrap"><button id="userChip" class="user-chip" aria-controls="userMenu" aria-expanded="false"><div class="avatar">${escx((u.name||'사용자').slice(0,2))}</div><div><b>${escx(u.name||'사용자')}</b><small>${roleName(role)} · ${escx(site)}</small></div><span class="chev">⌄</span></button><div id="userMenu" class="user-menu hide"><div class="who"><b>${escx(u.name||'사용자')}</b><span>${roleName(role)} · ${escx(site)}</span></div>${role==='safety'?'<button id="settingsBtn411">시스템 관리</button>':''}<button type="button" data-wf-inquiry-menu>문의함</button><button id="logoutBtn" class="danger">로그아웃</button></div></div></header><main class="main">${system?'':navHtml(u)}<div id="view"></div><div class="footer-note">${system?'이앤엘 안전보건관리 통합시스템':'이앤엘 사고보고앱'} v${escx(String(window.ENL_DEPLOY_VERSION||"4.4.0"))}</div></main><div id="modalRoot"></div></div>`;
    mountHarnessLauncher(role,app.querySelector('.topbar-tools'));
    if(frame)frame.restoreIncidentFrame(document.getElementById('view'),u);
    const chip=document.getElementById('userChip'),menu=document.getElementById('userMenu');if(chip&&menu)chip.onclick=()=>toggleAccountMenu(menu.classList.contains('hide'));
    menu.querySelector('[data-wf-inquiry-menu]').onclick=()=>{toggleAccountMenu(false);const frame=app.querySelector('.app-shell')?.enlWorkspaceFrame;if(frame)frame.activateWorkTab('inquiry');else window.enlRenderSafetyInquiry?.()};
    document.getElementById('logoutBtn').onclick=logout;
    if(menu&&['field','safety'].includes(u.role)){
      const button=document.createElement('button');button.type='button';button.textContent='근로자 서명 요청';
      button.onclick=()=>{toggleAccountMenu(false);window.enlRequestWorkerSignatures(u)};
      menu.insertBefore(button,document.getElementById('logoutBtn'));
    }
    window.enlMountSiteSwitch?.(u,menu);
    document.getElementById('settingsBtn411')?.addEventListener('click',()=>window.enlOpenSystemAdmin(u));
    document.querySelectorAll('[data-shell-view]').forEach(b=>b.onclick=()=>{listReturn=null;const next=b.dataset.shellView;if(next==='home')resetOverview();if(next==='history')window.enlRequestHistory?.();if(next==='report'){if(role==='safety')openSafetyReport(u);return}if(next==='actions'){window.enlResetActionFilter?.()}currentView=next;if(['safety','manager','executive'].includes(role)&&currentView==='incidents')safetyListFilter={queue:'incidents',title:'승인 전 사고'};try{enlPlatformSection=currentView==='home'?'hub':'incident';localStorage.setItem(ENL_PLATFORM_SECTION_KEY,enlPlatformSection)}catch(e){}renderShell(u)});
    document.querySelector('[data-platform-home]').onclick=()=>window.enlReturnToPlatform(u);
    const brand=document.querySelector('.topbar .brand');if(brand&&isField(u)){brand.style.cursor='pointer';brand.onclick=()=>window.enlFieldHome?.(u)}
  }

  function dashboardIncidents(u){let all=(data.incidents||[]).filter(i=>i?.id&&!i.bulkInvalidation?.active);if(roleNorm(u?.role)!=='safety')all=all.filter(i=>['reported','supplement','supplement_submitted','approved','closed'].includes(String(i.status||'')));return all}
  function openSafetyList(u,filter){listReturn=homeState(u);safetyListFilter=filter;currentView='incidents';renderShell(u)}
  function openSafetySiteIncidents(siteId,u=currentUser?.()){const id=String(siteId||'');if(!id||!u||!['safety','manager','executive'].includes(roleNorm(u.role)))return;openSafetyList(u,{siteId:id,title:`${siteName(id)} 사고목록`})}
  function filteredSafetyIncidents(filter,u){
    return dashboardIncidents(u).filter(i=>(!filter.queue||incidentQueue(i)===filter.queue)&&matchesOverview(i,filter))
      .sort(newestOccurrence);
  }
  async function openSafetyReview(id,u){let i=(data.incidents||[]).find(x=>String(x.id)===String(id));if(!i&&typeof window.enlIncidentPullNow==='function'){try{await window.enlIncidentPullNow()}catch(e){}i=(data.incidents||[]).find(x=>String(x.id)===String(id))}if(!i)return alert('해당 사고자료를 서버에서 찾지 못했습니다.');if(typeof window.enlOpenIncidentReview==='function')return window.enlOpenIncidentReview(i.id,roleNorm(u.role)==='safety',u);if(typeof openIncidentModal==='function')return openIncidentModal(i.id,roleNorm(u.role)==='safety',u);alert('사고 검토 화면을 불러오지 못했습니다.')}
  function renderSafetyList(root,u,filter=safetyListFilter){const arr=filteredSafetyIncidents(filter,u),title=filter.title||'전체 사고목록',sub=filter.siteId?`${siteName(filter.siteId)}에서 등록된 사고입니다.`:'';
    const need=showsWorkflow(u)?arr.filter(i=>window.enlSafetyWork?.(i).report).length:0;root.innerHTML=`<section class="panel"><div class="shell411-filter-head"><div><div class="ey">INCIDENT LIST</div><h2>${escx(title)}</h2><p>${sub?escx(sub)+' · ':''}${arr.length}건</p>${need?`<strong class="task-chip">이 목록에서 검토할 사고 ${need}건</strong>`:''}</div><button type="button" id="backSafetyHome411"${listReturn?' data-list-origin':''}>← 전체 사고목록</button></div>${typeof window.enlIncidentTable==='function'?window.enlIncidentTable(arr,roleNorm(u.role)==='safety',u):'<div class="empty">사고목록을 불러오지 못했습니다.</div>'}</section>`;
    document.getElementById('backSafetyHome411').onclick=()=>restoreSiteOrigin(u);root.querySelectorAll('[data-inc-id]').forEach(r=>r.onclick=()=>{
      return openSafetyReview(r.dataset.incId,u);
    })}

  function foldedList(items,grid,key,render){
    const list=part=>`<div class="${grid}">${part.map(render).join('')}</div>`;
    const first=list(items.slice(0,5));
    if(items.length<=5)return first;
    return first+`<details class="list-fold" data-fold="${key}"><summary><span class="fold-more">나머지 ${items.length-5}개 펼치기</span><span class="fold-less">접기</span></summary>${list(items.slice(5))}</details>`;
  }
  window.enlFoldedList=foldedList;
  let listReturn=null;
  function homeState(u){
    return {user:u.id,view:currentView,top:window.scrollY,open:[...document.querySelectorAll('#view details[data-fold][open]')].map(el=>el.dataset.fold)};
  }
  function applyHomeState(saved){
    document.querySelectorAll('#view [data-fold]').forEach(el=>{el.open=saved.open.includes(el.dataset.fold)});
    window.scrollTo({top:saved.top,behavior:'instant'});
  }
  function restoreSiteOrigin(u){
    const saved=listReturn;listReturn=null;
    currentView=saved?.user===u.id?saved.view:'home';renderShell(u);
    if(saved?.user!==u.id)return;
    applyHomeState(saved);
    requestAnimationFrame(()=>{if(currentView===saved.view)applyHomeState(saved)});
  }
  function recentRow(i,u){const q=qsum(i),task=showsWorkflow(u)&&window.enlSafetyWork?.(i).report;return `<button type="button" class="${task?'task-required':''}" data-safety-inc="${escx(i.id)}"><div class="shell411-recent-meta"><b>${escx(q.when||fmt(i.occurredAt))}</b><span>${escx(q.site||siteName(i.siteId))}${window.ENLContracts?.badge(i.siteId)||''}</span></div><div class="shell411-recent-main"><strong>${escx(q.headline||i.eventType||'사고보고')}</strong>${task?`<span class="task-chip">${escx(task)} 필요</span>`:''}<small>${escx(q.circumstance||q.place||'사고 상세 확인')}</small></div><div class="shell411-recent-status">${typeof priorityBadge==='function'?priorityBadge(i.priority):''}${statusBadge(i.status)}${typeof actionBadge==='function'?actionBadge(i):''}</div></button>`}
  function renderSafetyHome(root,u){
    const previous=root.querySelector('.shell411-safety-home')?homeState(u):null;
    const owner=JSON.stringify([userId(u),u.role,u.siteId]);
    if(categoryOwner!==owner){categoryOwner=owner;resetOverview()}
    const all=dashboardIncidents(u),counts={};
    for(const i of all){
      const type=categoryOf(i);
      counts[type]=(counts[type]||0)+1;
    }
    const categories=Object.keys(categoryNames).filter(k=>k!=='other'||counts.other);
    if(!categories.includes(category))resetOverview();
    const filter={category:category==='site'?'all':category,siteId:overviewSite};
    const rows=all.filter(i=>matchesOverview(i,filter)).sort(newestOccurrence);
    const buttons=categories.map(key=>{
      const total=key==='all'?all.length:counts[key]||0;
      return `<button type="button" data-overview-category="${key}" aria-pressed="${category===key}">${categoryNames[key]}${key==='site'?'':` <span>${total}</span>`}</button>`;
    }).join('');
    const ready=window.enlIncidentServerReady?.()??true;
    root.innerHTML=`<section class="shell411-safety-home">
      <section class="panel incident-list411">
        <div class="shell411-head">
          <h2>전체 사고목록</h2>
          <div class="overview-order"><b>${rows.length}건</b> 최근 발생순</div>
        </div>
        <div class="overview-tools">
          <div class="overview-categories" role="group" aria-label="사고 분류">${buttons}</div>
          ${category==='site'?incidentSiteSelect(all,overviewSite,'overviewSite411'):''}
        </div>
        ${ready?'':'<div class="shell411-sync" role="status">최신 사고 기록을 확인하고 있습니다…</div>'}
        <div id="overviewRecords411" class="shell411-recent">${rows.length?'':ready?'<div class="empty compact">해당하는 사고가 없습니다.</div>':''}</div>
        <button type="button" class="overview-more" aria-controls="overviewRecords411" hidden></button>
      </section>
    </section>`;
    const list=root.querySelector('#overviewRecords411'),more=root.querySelector('.overview-more');
    function appendRows(start){
      const next=rows.slice(start,overviewLimit);
      list.insertAdjacentHTML('beforeend',next.map(i=>recentRow(i,u)).join(''));
      const shown=start+next.length;
      more.hidden=shown>=rows.length;
      if(!more.hidden)more.innerHTML=`더보기 <span>${shown} / ${rows.length}건</span>`;
    }
    appendRows(0);
    more.onclick=()=>{
      const start=overviewLimit;
      overviewLimit+=overviewStep;
      appendRows(start);
      list.children[start]?.focus({preventScroll:true});
    };
    list.onclick=e=>{
      const button=e.target.closest('[data-safety-inc]');
      if(button)openSafetyReview(button.dataset.safetyInc,u);
    };
    if(previous)applyHomeState(previous);
    window.enlRefreshHistoryCount?.();
    root.querySelectorAll('[data-overview-category]').forEach(button=>button.onclick=()=>{
      if(category===button.dataset.overviewCategory)return;
      resetOverview(button.dataset.overviewCategory);
      renderSafetyHome(root,u);
      root.querySelector(category==='site'?'#overviewSite411':'[data-overview-category="'+category+'"]')?.focus({preventScroll:true});
    });
    const picker=root.querySelector('#overviewSite411');
    if(picker)picker.onchange=()=>{
      overviewSite=picker.value;overviewLimit=overviewStep;
      renderSafetyHome(root,u);
      root.querySelector('#overviewSite411')?.focus({preventScroll:true});
    };
  }

  // A cached snapshot can be current without a change to any incident.
  window.addEventListener('enl-incidents-pulled',()=>{
    const root=document.getElementById('view'),u=currentUser?.();
    if(currentView==='home'&&u&&!isField(u)&&root?.querySelector('.shell411-safety-home .shell411-sync')&&window.enlIncidentServerReady?.())
      renderSafetyHome(root,u);
  });

  function route(root,u){
    if(currentUser()?.role==='worker')return window.enlRenderWorker(app,currentUser(),logout);
    const retained=root.closest('.app-shell')?.enlWorkspaceFrame?.restoreTabView?.(root);
    if(retained)return retained;
    if(currentView==='personnel'&&!window.enlCanRegisterPersonnel?.(u))currentView='platform';
    if(currentView==='platform-tool'&&!root.closest('.app-shell').enlWorkspaceFrame)currentView='platform';
    window.enlEnsureWorkspace?.(root,u)?.syncWorkView(root,u);
    if(currentView==='personnel')return window.enlRenderPersonnelPage(u);
    if(currentView==='platform-tool'){root.replaceChildren();return root;}
    if(currentView==='analysis'&&['safety','manager','executive'].includes(roleNorm(u.role))&&window.ENLIncidentAnalysis){window.ENLIncidentAnalysis.render(root,u);return root;}
    if(currentView==='stats'&&['safety','manager','executive'].includes(roleNorm(u.role))&&window.enlRenderIncidentStats){
      window.enlRenderIncidentStats(root,u);return root;
    }
    if(!isField(u)&&currentView==='approval-wait')return renderSafetyList(root,u,{queue:'approval-wait',title:'결재 대기'});
    if(showsWorkflow(u)&&currentView==='actions')return window.renderUnifiedActions?.(root,u);
    const role=roleNorm(u.role);if(currentView==='system-admin'||currentView==='more'){if(role==='safety'){currentView='system-admin';window.enlRenderSystemAdmin?.(root,u)}else{currentView='platform';window.enlPlatformHome?.(root,u)}return root}if(currentView==='platform'&&window.enlPlatformHome){window.enlPlatformHome(root,u);return root}if(currentView==='notice-center'&&window.enlNoticeCenter){window.enlNoticeCenter(root);return root}if(['history','common-history'].includes(currentView)&&window.enlHistoryAvailable?.(u)){window.enlRenderHistory(root,currentView==='common-history'?'common':'incident');return}if(currentView==='closed'&&!isField(u)&&window.enlRenderClosedView)return window.enlRenderClosedView(u);if(currentView==='inquiry'&&!isField(u)&&window.enlRenderSafetyInquiry)return window.enlRenderSafetyInquiry('');if(currentView==='followups'&&window.enlFollowupPermitted?.(u))return window.enlRenderHistoricalFollowups(root,u);if(isField(u)){if(currentView==='home'||!currentView)return window.enlRenderFieldHome?.(root,u);if(currentView==='report'){const r=window.renderUnifiedReport?.(root,u);window.enlAddFieldBack?.(root,u);return r}if(currentView==='incidents')return window.enlRenderFieldRecords?window.enlRenderFieldRecords(root,u):window.renderUnifiedIncidents?.(root,u);if(currentView==='actions')return window.enlRenderFieldActions?window.enlRenderFieldActions(root,u):window.renderUnifiedActions?.(root,u);if(currentView==='field-inquiry')return window.enlRenderFieldInquiry?.(root,u);currentView='home';return window.enlRenderFieldHome?.(root,u)}if(role==='safety'){if(currentView==='home'||currentView==='dashboard'||!currentView)return renderSafetyHome(root,u);if(currentView==='report')return window.renderUnifiedReport?.(root,u);if(currentView==='incidents')return renderSafetyList(root,u,safetyListFilter);currentView='home';return renderSafetyHome(root,u)}if(currentView==='incidents')return renderSafetyList(root,u,safetyListFilter);if(currentView==='actions')return window.renderUnifiedActions?.(root,u);return renderSafetyHome(root,u)}

  window.enlOpenSafetySiteIncidents=openSafetySiteIncidents;
  window.enlRenderHqHome=renderSafetyHome;
  window.enlSafetySiteFilter=()=>String(safetyListFilter.siteId||'');
  window.renderShell=function(u){if(!u||u.active===false)return renderLogin();
    if(currentUser()?.role==='worker')return window.enlRenderWorker(app,currentUser(),logout);
    if(u.role==='worker')return renderLogin();
    if(currentView==='more'||currentView==='system-admin')currentView=roleNorm(u.role)==='safety'?'system-admin':'platform';const previous=currentView==='home'&&document.querySelector('#view .shell411-safety-home')?homeState(u):null;
    css();buildShell(u);const root=document.getElementById('view');route(root,u);
    if(previous)applyHomeState(previous);window.enlRefreshHistoryCount?.();
    return root};
  window.renderCurrentView=function(u){const root=document.getElementById('view');return route(root,u)};
  window.defaultViewFor=function(){return 'home'};
  window.render=function(){const u=currentUser?.();if(!u)return renderLogin();if(!currentView)currentView='home';return renderShell(u)};
  window.enlRenderApp=u=>{if(!u)return renderLogin();currentView=currentView||'home';return renderShell(u)};
  window.enlRenderFatal=e=>{app.innerHTML=`<section class="shell411-fatal"><h2>화면을 불러오지 못했습니다.</h2><p>로그인 정보는 유지됩니다. 아래 버튼으로 화면만 다시 불러와 주세요.</p><button type="button" id="fatalRetry411">화면 다시 불러오기</button></section>`;document.getElementById('fatalRetry411').onclick=()=>{currentView='home';renderShell(currentUser())}};
  window.ENL_SHELL_VERSION=VERSION;
  window.addEventListener('enl-contracts-ready',()=>{const u=currentUser?.(),root=document.getElementById('view');if(currentView==='home'&&['safety','manager','executive'].includes(roleNorm(u?.role))&&root)renderSafetyHome(root,u)});

  function mountInitialView(){
    const u=currentUser?.();
    if(!u)return renderLogin();
    const hq=['safety','manager','executive'].includes(roleNorm(u.role));
    if(!currentView||currentView==='dashboard')currentView=hq&&window.enlRenderIncidentStats?'stats':'home';
    window.renderShell(u);
    if(roleNorm(u.role)==='safety')setTimeout(()=>window.enlSyncHqUsers?.(u),250);
  }
  // A restored route may depend on a renderer registered later in this document.
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountInitialView,{once:true});
  else mountInitialView();
})();
