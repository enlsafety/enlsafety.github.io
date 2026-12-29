/* Common entry points share the signed-in actor and the existing incident workflow. */
(()=>{
  'use strict';
  const names={incident:'사고보고',risk:'위험성평가',tbm:'TBM',organization:'안전보건조직',training:'교육관리',msds:'MSDS',history:'통합기록',approvals:'통합결재 대기',notices:'알림센터',documents:'문서 및 증빙관리',dashboard:'통합 대시보드',system:'시스템 관리'};
  const icons={
    incident:'<path d="M14 3H5v18h14V8z M14 3v5h5 M8 12h8m-8 4h6"/>',
    risk:'<path d="M12 2 20 5v6c0 5-4 9-8 11-4-2-8-6-8-11V5z m-4 10 3 3 5-6"/>',
    tbm:'<path d="M3 4h18v13H9l-6 4z M7 9h10m-10 4h7"/>',
    organization:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5"/>',
    policy:'<path d="M5 3h12l3 3v15H5zM17 3v5h3M8 11h9M8 15h9M8 19h6"/>',
    training:'<path d="m2 7 10-4 10 4-10 4z"/><path d="M6 9v3c3 3 9 3 12 0V9m4-2v6M3 16c3-1 6-.5 9 1 3-1.5 6-2 9-1v5c-3-.7-6-.5-9 1-3-1.5-6-1.7-9-1zm9 1v5"/>',
    msds:'<path d="M9 2h6m-5 0v7L4 20h16L14 9V2M8 14h8"/>',
    history:'<path d="M3 10a9 9 0 1 1 1.8 8M3 4v6h6M12 7v5l3 2"/>',
    approvals:'<path d="M13 3H5v18h14v-9 M13 3v5h5M13 3l5 5m-10 6 3 3 9-10"/>',
    notices:'<path d="M4 17h16l-2-4V9a6 6 0 0 0-12 0v4z m5 3a3 3 0 0 0 6 0"/>',
    documents:'<path d="M3 4h18v4H3z M5 8v12h14V8m-10 4h6"/>',
    dashboard:'<path d="M3 3v18h18M7 17v-5m5 5V6m5 11v-8"/>',
    system:'<path d="M3 6h8m4 0h6M3 12h2m4 0h12M3 18h12m4 0h2"/><circle cx="13" cy="6" r="2"/><circle cx="7" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'
  };
  const states={live:'운영 중',building:'구현 중',hidden:'숨김'};
  const roles={field:'현장관리자',manager:'본사실무자',executive:'경영진',worker:'일반근로자',safety:'안전관리자'};
  const duties={supervisor:'관리감독자',safety:'안전관리자',responsible:'안전보건관리책임자',health:'보건관리자'};
  const featureName=m=>m.displayName||names[m.key];
  window.enlDutyNames=codes=>(codes||[]).map(code=>duties[code]).filter(Boolean);
  const api=body=>window.enlIncidentApi({...body,actor:window.enlCurrentActor()});
  const e=v=>esc(String(v??''));
  const sessionKey=u=>JSON.stringify([u.id||u.personnelId,u.role,u.siteId||'']);
  function recordEntry(u){
    if(currentView!=='platform'||history.state?.enlModuleEntry===sessionKey(u))return;
    history.replaceState({...history.state,enlHub:sessionKey(u)},'');
    history.pushState({enlModuleEntry:sessionKey(u)},'');
  }
  function go(view,u){
    document.querySelectorAll('.platform-hub dialog[open]').forEach(d=>d.close());
    if(view!=='platform')recordEntry(u);
    currentView=view;window.renderShell(u);
  }
  window.enlReturnToPlatform=u=>{
    const frame=document.querySelector('.app-shell')?.enlWorkspaceFrame;
    if(frame?.querySelector('.org-panel:not([hidden])')&&frame.activateWorkTab){
      frame.activateWorkTab('home');return;
    }
    if(document.querySelector('#view form:not(.activity-filters):not(.activity-history form)')&&!confirm('현재 입력 화면을 벗어나 통합 메인으로 이동할까요?'))return;
    if(history.state?.enlModuleEntry===sessionKey(u)){history.back();return;}
    go('platform',u);
  };
  window.addEventListener('popstate',ev=>{
    if(document.querySelector('.app-shell')?.enlWorkspaceFrame?.boardHistory?.(ev.state))return;
    const u=currentUser?.();if(!u||ev.state?.enlHub!==sessionKey(u))return;
    if(window.enlBackWithinView?.(u)){
      if(currentView!=='platform')history.pushState({enlModuleEntry:sessionKey(u)},'');
      return;
    }
    if(document.querySelector('dialog[open],#modalRoot .modal,#view form:not(.activity-filters):not(.activity-history form)')&&
      !confirm('현재 화면을 벗어나 통합 메인으로 이동할까요?')){history.pushState({enlModuleEntry:sessionKey(u)},'');return;}
    if(document.querySelector('#modalRoot .modal'))window.closeModal?.();
    go('platform',u);
  });
  window.enlDutyEditor=(parent,source,id)=>{
    if(!parent||currentUser()?.role!=='safety')return;
    const group=document.createElement('fieldset');group.className='platform-duties';
    group.innerHTML='<legend>법정 안전보건 직무 (복수 선택)</legend>'+Object.entries(duties).map(([k,v])=>'<label><input type="checkbox" value="'+k+'">'+v+'</label>').join('')+'<small>업무 분류용입니다. 법적 선임과 자격 요건은 별도로 확인합니다.</small>';
    const submit=parent.querySelector('.sa415-person-actions,[type=submit]');if(submit)submit.before(group);else parent.append(group);
    if(id){const key=document.createElement('small');key.textContent='공통 사용자 ID '+source+':'+id;group.append(key);}
    let changed=false;group.onchange=()=>{changed=true};
    if(id){
      group.disabled=true;api({action:'platform_duties',source,accountId:String(id)}).then(r=>{
        for(const b of group.querySelectorAll('input'))b.checked=r.duties.includes(b.value);
        group.disabled=false;
      }).catch(()=>{group.querySelector('small').textContent='직무를 불러오지 못했습니다. 기존 지정은 유지됩니다.'});
    }
    return ()=>changed?{duties:[...group.querySelectorAll('input:checked')].map(i=>i.value)}:{};
  };
  window.enlPlatformDirectory=async(root)=>{
    const host=document.createElement('section');host.className='panel';root.append(host);
    host.innerHTML='<h2>공통 사용자 및 직무 담당자</h2><form class="activity-filters"><label>이름, 사업장, 직책 또는 ID<input name="query" maxlength="100"></label><label>법정 직무<select name="duty"><option value="">전체</option>'+Object.entries(duties).map(([k,n])=>'<option value="'+k+'">'+n+'</option>').join('')+'</select></label><button>조회</button></form><div class="platform-accounts"></div><button data-more hidden>더 보기</button>';
    const form=host.querySelector('form'),list=host.querySelector('.platform-accounts'),more=host.querySelector('[data-more]');
    let seq=0,offset=0,query='',duty='';
    async function load(first){
      const token=++seq;more.disabled=true;
      if(first){offset=0;query=form.elements.query.value;duty=form.elements.duty.value;list.replaceChildren();}
      try{const r=await api({action:'platform_directory',query,duty,offset});if(token!==seq||!window.enlWorkspaceNodeAlive(host))return;
        for(const x of r.rows){const article=document.createElement('article');article.innerHTML='<strong>'+e(x.name)+' / '+e(x.site_name)+'</strong><span>'+e([x.department,x.position,roles[x.role]||x.role,x.active?'사용 중':'비활성'].filter(Boolean).join(' / '))+'</span><small>'+(x.email?e(x.email)+' / ':'')+e(x.source+':'+x.id)+' / '+e(x.codes.map(k=>duties[k]).join(', ')||'직무 미지정')+'</small>';list.append(article);}
        offset+=r.rows.length;more.hidden=!r.more;if(!offset)list.textContent='조회 결과가 없습니다.';
      }catch{if(token===seq)list.textContent='사용자 목록을 불러오지 못했습니다.'}finally{if(token===seq)more.disabled=false;}
    }
    form.onsubmit=ev=>{ev.preventDefault();load(true)};more.onclick=()=>load(false);await load(true);
  };
  window.enlWorkspaceNodeAlive=node=>!!node&&(node.isConnected||!!document.querySelector('.app-shell')?.enlWorkspaceFrame?.ownsRetainedNode?.(node));
  window.enlNoticeCenter=async root=>{
    if(root.querySelector('.notice-center'))return;
    const host=document.createElement('section');host.className='panel notice-center';root.replaceChildren(host);
    host.innerHTML=`<div class="notice-heading">
      <h2>알림센터</h2>
      <div class="notice-setup">
        <button type="button" data-notice-help aria-haspopup="dialog">앱 설치 및 알림 설정 방법</button>
        <button type="button" data-notice-settings aria-haspopup="dialog">이 기기 알림 설정</button>
      </div>
    </div>
    <p>업무별로 받을 알림을 선택하세요. 긴급 알림은 수신 설정과 관계없이 지정된 대상에게 발송됩니다.</p><div data-rows></div><p role="status"></p>`;
    host.querySelector('[data-notice-help]').onclick=()=>window.enlOpenSetupHelp();
    host.querySelector('[data-notice-settings]').onclick=()=>window.enlOpenPwaNotificationSettings();
    const status=host.querySelector('[role=status]'),list=host.querySelector('[data-rows]');
    async function load(){
      list.replaceChildren();status.textContent='설정을 불러오는 중입니다.';
      try{const r=await api({action:'platform_notices'});if(!window.enlWorkspaceNodeAlive(host))return;
        for(const item of r.rows){
          const row=document.createElement('div');row.className='notice-row';row.innerHTML='<strong>'+names[item.key]+'</strong>';
          const channels=[['push','앱 푸시']];
          if(item.key!=='incident')channels.push(['email','이메일']);
          for(const [key,label] of channels){
            const b=document.createElement('button');b.type='button';b.setAttribute('role','switch');b.setAttribute('aria-label',names[item.key]+' '+label);
            const paint=()=>{b.setAttribute('aria-checked',String(item[key]));b.textContent=label+' '+(item[key]?'ON':'OFF')};paint();
            b.onclick=async()=>{const enabled=!item[key];row.inert=true;
              try{await api({action:'platform_notice_set',key:item.key,channel:key,enabled});item[key]=enabled;paint();status.textContent=names[item.key]+' '+label+' 설정을 저장했습니다.'}
              catch{status.textContent='저장 결과를 확인하지 못했습니다. 다시 조회해 주세요.'}
              finally{row.inert=false}
            };row.append(b);
          }
          if(item.key==='incident'){
            const text=document.createElement('small');text.textContent='긴급 시에만 이메일';row.append(text);
          }
          list.append(row);
        }status.textContent='';
      }catch{status.textContent='설정을 불러오지 못했습니다.';const b=document.createElement('button');b.textContent='다시 조회';b.onclick=load;list.append(b);}
    }
    await load();
  };
  window.enlOpenSystemAdmin=u=>{
    if(u?.role!=='safety')return;
    const host=document.querySelector('.platform-hub');
    if(host?.activateWorkTab)return host.activateWorkTab('system');
    go('system-admin',u);
    return document.querySelector('#view > .system-admin')?.ready;
  };
  // Keep navigation owned by the signed-in shell, even when a module replaces #view.
  window.enlEnsureWorkspace=(root,u)=>{
    const shell=root.closest('.app-shell');
    if(!shell)return;
    const frame=shell.enlWorkspaceFrame;
    if(!frame||frame.enlActorKey!==sessionKey(u)){
      if(frame){frame.disposeWorkTabs?.();frame.remove();shell.querySelector('.hub-worktabs')?.remove();delete shell.enlWorkspaceFrame;}
      window.enlPlatformHome(root,u);
    }else if(!shell.contains(frame)||!shell.querySelector('.hub-mobile-menu')){
      frame.restoreIncidentFrame(root,u);
    }
    return shell.enlWorkspaceFrame;
  };
  window.enlPlatformHome=async(root,u)=>{
    const shell=root.closest('.app-shell');
    if(!shell)return;
    if(shell.enlWorkspaceFrame){
      shell.enlWorkspaceFrame.syncWorkView(root,u);
      return;
    }
    const host=document.createElement('section');host.className='platform-hub';
    host.enlActorKey=sessionKey(u);shell.enlWorkspaceFrame=host;
    if(currentView==='platform')root.replaceChildren(host);else root.before(host);
    const admin=u.role==='safety';
    const dashboard=window.ENLHub.mount(host,u,{go:view=>go(view,u),icons,names,featureName,manageCards});
    const {area,services,status}=dashboard;
    let config,saving=false;
    const groupFor=key=>config.services.some(s=>s.key===key)?'services':'modules';
    const itemsFor=key=>config[groupFor(key)];
    const isOn=m=>m.enabled!==false&&m.state!=='hidden'&&(m.state==='live'||m.preview);
    async function save(modules){
      if(saving)return false;
      const group=groupFor(modules[0].key);
      const before=config.modules.find(m=>m.key==='incident'),after=modules.find(m=>m.key==='incident');
      const disable=!!after&&isOn(before)&&!isOn(after),hide=!!after&&before.state!=='hidden'&&after.state==='hidden';
      if((disable||hide)&&!confirm('모든 사용자의 통합 메인에서 사고보고 진입을 끌까요?'))return false;
      saving=true;area.inert=services.inert=true;
      try{const r=await api({action:'platform_save',group,revision:config.revision,modules,confirmDisableIncident:disable,confirmHideIncident:hide});
        config={...config,revision:r.revision??config.revision+1,[group]:modules};cards();status.textContent='설정을 저장했습니다.';return true;
      }catch(err){
        status.textContent=err.message==='catalog_changed'?'다른 관리자가 먼저 변경했습니다. 최신 설정을 다시 확인해 주세요.':'저장하지 못했습니다. 연결 상태와 사용자 설정을 확인하세요.';
        if(err.message==='catalog_changed')await load();return false;
      }finally{saving=false;area.inert=services.inert=false;}
    }
    const homeModules=new Set(['incident','tbm']);
    function homeOrder(){return config.homeOrder||[...config.modules.map(m=>m.key),'support',...(admin?['system']:[])];}
    function manageCards(){
      if(!admin||!config||saving)return;
      const d=window.ENLHub.dialog(host,'주요 업무기능 카드 관리'),box=d.querySelector('.hub-dialog-body');
      const modules=new Map([...config.modules,...config.services].map(m=>[m.key,m]));
      const revision=config.revision;
      box.innerHTML='<form class="hub-form"><fieldset class="hub-placement"><legend>표시할 메뉴</legend></fieldset><details><summary>새 카드 만들기</summary><label>카드 이름<input name="title" maxlength="30" autocomplete="off"></label><label>아이콘<select name="icon"></select></label></details><button type="submit">저장</button><p role="status"></p></form>';
      const form=box.querySelector('form'),list=form.querySelector('fieldset');
      box.insertAdjacentHTML('beforeend','<details class="hub-other-settings"><summary>그 밖의 메뉴 설정</summary><div class="feature-list"><div class="platform-grid" data-other-menu-settings></div></div></details>');
      const details=box.querySelector('.hub-other-settings');
      details.ontoggle=()=>{if(details.open)drawOtherSettings(details.querySelector('[data-other-menu-settings]'))};
      for(const key of homeOrder()){
        const label=document.createElement('label'),input=document.createElement('input');
        label.className='hub-check';input.type='checkbox';input.name='placed';input.value=key;input.checked=!config.omitted?.includes(key);
        label.append(input,key==='support'?'공통업무지원서비스':featureName(modules.get(key)));list.append(label);
      }
      for(const [key,title] of Object.entries(window.ENLHub.safetyIcons))form.elements.icon.add(new Option(title,key));
      let committed=false;
      form.onsubmit=async ev=>{
        ev.preventDefault();if(saving)return;
        const name=form.elements.title.value.trim(),omitted=Array.from(list.querySelectorAll('input:not(:checked)'),i=>i.value);
        const note=form.querySelector('[role=status]');
        saving=true;form.inert=true;
        try{
          if(!committed){
            await api({action:'platform_home_cards',revision,omitted,newCard:name?{name,icon:form.elements.icon.value}:null});
            committed=true;
          }
          await load();d.close();status.textContent='카드 배치를 저장했습니다.';
        }catch(err){
          if(err.message==='catalog_changed'){
            await load();d.close();status.textContent='다른 관리자가 변경했습니다. 최신 카드 배치를 확인해 주세요.';
          }else note.textContent=committed?'저장되었습니다. 다시 눌러 목록을 갱신하세요.':'저장 결과를 확인할 수 없습니다. 카드 목록을 다시 확인하세요.';
        }finally{saving=false;form.inert=false;}
      };
    }
    async function moveHome(key,destination){
      if(saving||key===destination)return false;
      const order=[...homeOrder()],from=order.indexOf(key),to=order.indexOf(destination);
      if(from<0||to<0)return false;
      order.splice(to,0,order.splice(from,1)[0]);
      saving=true;area.inert=services.inert=true;
      try{
        const r=await api({action:'platform_home_order',revision:config.revision,order});
        config.homeOrder=order;config.revision=r.revision;
        config.modules.sort((a,b)=>order.indexOf(a.key)-order.indexOf(b.key));
        cards();status.textContent='순서를 저장했습니다.';return true;
      }catch(err){
        if(err.message==='catalog_changed')await load();
        status.textContent='순서를 저장하지 못했습니다. 최신 순서를 확인하고 다시 시도해 주세요.';return false;
      }finally{saving=false;area.inert=services.inert=false;}
    }
    function move(key,destination){
      if(homeOrder().includes(key))return moveHome(key,destination);
      const modules=[...itemsFor(key)],i=modules.findIndex(m=>m.key===key),j=modules.findIndex(m=>m.key===destination);
      if(i<0||j<0||i===j)return;modules.splice(j,0,modules.splice(i,1)[0]);return save(modules);
    }
    function neighbors(key){
      if(!homeOrder().includes(key))return itemsFor(key).map(m=>m.key);
      const isShortcut=k=>homeModules.has(k)||k==='support';
      return homeOrder().filter(k=>isShortcut(k)===isShortcut(key)&&!config.omitted?.includes(k));
    }
    function supportOrder(grip){
      const dialog=document.createElement('dialog');dialog.className='feature-settings';
      dialog.innerHTML='<h3>공통업무지원서비스 순서</h3><div class="feature-actions"><button type="button">앞으로</button><button type="button">뒤로</button><button type="button">닫기</button></div>';
      host.append(dialog);
      const order=neighbors('support'),index=order.indexOf('support'),buttons=dialog.querySelectorAll('button');
      for(const [i,step] of [-1,1].entries()){
        const target=order[index+step];buttons[i].disabled=!target;
        buttons[i].onclick=async()=>{if(await moveHome('support',target))dialog.close();};
      }
      buttons[2].onclick=()=>dialog.close();
      dialog.onclose=()=>{dialog.remove();host.querySelector('[data-key=support] .feature-grip')?.focus();};
      dialog.showModal();
      const rect=grip.getBoundingClientRect();
      dialog.style.left=Math.max(8,Math.min(rect.right-dialog.offsetWidth,innerWidth-dialog.offsetWidth-8))+'px';
      dialog.style.top=Math.max(8,Math.min(rect.bottom+4,innerHeight-dialog.offsetHeight-8))+'px';
    }
    function settings(m,grip){
      const draft=structuredClone(m),dialog=document.createElement('dialog');dialog.className='feature-settings';
      dialog.innerHTML='<form><h3>'+e(featureName(m))+' 접근 설정</h3><label>공개 상태<select name="state">'+Object.entries(states).filter(([k])=>k!=='building'||m.key!=='incident').map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label><fieldset><legend>접근할 수 있는 역할</legend>'+Object.entries(roles).filter(([k])=>k!=='safety'&&m.key!=='system'&&!(m.key==='history'&&k==='worker')).map(([k,v])=>'<label><input type="checkbox" data-role="'+k+'"> '+v+'</label>').join('')+'</fieldset><section data-trial><strong>시험 사용자</strong><p>구현 중에는 허용 역할에 해당하고 아래에 지정된 사용자만 진입합니다.</p><div data-selected></div><label>이름 또는 사업장<input name="search" autocomplete="off"></label><button type="button" data-search>사용자 찾기</button><div data-results></div></section><div class="feature-actions"><button type="button" data-up>앞으로</button><button type="button" data-down>뒤로</button><button type="button" data-close>닫기</button><button type="submit">저장</button></div><small role="status"></small></form>';
      host.append(dialog);const form=dialog.querySelector('form'),note=form.querySelector('[role=status]'),index=neighbors(m.key).indexOf(m.key);
      form.elements.state.value=m.state;
      if(m.key==='system')form.querySelector('fieldset').append('안전관리자 전용');
      function showTrial(){form.querySelector('[data-trial]').hidden=form.elements.state.value!=='building'||m.key==='system'}
      form.elements.state.onchange=showTrial;showTrial();
      for(const box of form.querySelectorAll('[data-role]'))box.checked=m.roles.includes(box.dataset.role);
      const labels=new Map();
      function selected(){const box=form.querySelector('[data-selected]');box.replaceChildren();for(const id of draft.pilots){
        const b=document.createElement('button');b.type='button';b.textContent=(labels.get(id)||id)+' ×';b.onclick=()=>{draft.pilots=draft.pilots.filter(p=>p!==id);selected()};box.append(b);}}
      selected();let lookup=0;
      form.querySelector('[data-search]').onclick=async()=>{
        const seq=++lookup,q=form.elements.search.value.trim(),box=form.querySelector('[data-results]');box.replaceChildren();if(!q){note.textContent='이름 또는 사업장을 입력해 주세요.';return;}
        try{const r=await api({action:'platform_directory',query:q});if(seq!==lookup||!dialog.isConnected)return;
          for(const x of r.rows.filter(x=>x.active)){const id=x.source+':'+x.id,b=document.createElement('button');b.type='button';labels.set(id,x.name+' / '+x.site_name);b.textContent=labels.get(id);b.onclick=()=>{if(!draft.pilots.includes(id))draft.pilots.push(id);selected()};box.append(b);}
          selected();note.textContent=box.children.length?(r.more?'검색어를 더 구체적으로 입력하면 범위를 좁힐 수 있습니다.':''):'검색 결과가 없습니다.';
        }catch{note.textContent='사용자를 불러오지 못했습니다.'}
      };
      form.elements.search.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();form.querySelector('[data-search]').click()}};
      const close=()=>dialog.close();form.querySelector('[data-close]').onclick=close;
      for(const [sel,offset] of [['[data-up]',-1],['[data-down]',1]]){
        const b=form.querySelector(sel),target=neighbors(m.key)[index+offset];b.disabled=!target;b.onclick=async()=>{if(await move(m.key,target))close()};
      }
      form.onsubmit=async ev=>{ev.preventDefault();draft.state=form.elements.state.value;draft.roles=['safety',...Array.from(form.querySelectorAll('[data-role]:checked'),x=>x.dataset.role)];
        if(draft.state==='building'&&m.state!=='building')draft.preview=draft.enabled!==false;
        if(await save(itemsFor(m.key).map(x=>x.key===m.key?draft:x)))close();else note.textContent=status.textContent;};
      dialog.onclose=()=>{dialog.remove();host.querySelector('[data-key="'+m.key+'"] .feature-grip')?.focus()};
      dialog.onclick=ev=>{if(ev.target===dialog){const r=dialog.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)close()}};
      dialog.showModal();const r=grip.getBoundingClientRect();
      dialog.style.left=Math.max(8,Math.min(r.right-dialog.offsetWidth,innerWidth-dialog.offsetWidth-8))+'px';dialog.style.top=Math.max(8,Math.min(r.bottom+4,innerHeight-dialog.offsetHeight-8))+'px';
    }
    function bindGrip(grip,row,module,grid){
      let gesture=null,suppressClick=false;
      grip.title='눌러서 접근 설정, 끌어서 순서 변경';
      grip.onclick=ev=>{if(ev.detail===0||!suppressClick)(module.key==='support'?supportOrder(grip):settings(module,grip));suppressClick=false};
      grip.oncontextmenu=ev=>ev.preventDefault();
      function preview(){
        const g=gesture,box=grid.getBoundingClientRect(),x=g.x-box.left,y=g.y-box.top;
        const source=g.slots[g.from],left=x-g.offsetX,top=y-g.offset;
        const cx=left+source.width/2,cy=top+source.height/2;
        const distance=slot=>Math.hypot(slot.left+slot.width/2-cx,slot.top+slot.height/2-cy);
        g.to=g.slots.reduce((best,slot,i)=>distance(slot)<distance(g.slots[best])?i:best,g.from);
        g.slots.forEach((slot,i)=>{
          let target=slot;
          if(i===g.from)target={left,top};
          else if(i>g.from&&i<=g.to)target=g.slots[i-1];
          else if(i<g.from&&i>=g.to)target=g.slots[i+1];
          slot.row.style.transform='translate('+(target.left-slot.left)+'px,'+(target.top-slot.top)+'px)';
        });
      }
      function frame(){
        const g=gesture;
        if(!g?.active)return;
        if(!grid.isConnected){finish(false);return}
        const box=grid.getBoundingClientRect();
        if(g.y<56&&box.top<0)window.scrollBy(0,-10);
        if(g.y>innerHeight-56&&box.bottom>innerHeight)window.scrollBy(0,10);
        preview();g.frame=requestAnimationFrame(frame);
      }
      function finish(commit){
        const g=gesture;if(!g)return;
        gesture=null;window.removeEventListener('blur',cancel);
        if(grip.hasPointerCapture(g.id))grip.releasePointerCapture(g.id);
        if(!g.active)return;
        cancelAnimationFrame(g.frame);row.classList.remove('moving');
        for(const slot of g.slots)slot.row.style.transform='';
        if(commit&&g.from!==g.to)move(module.key,g.slots[g.to].row.dataset.key);
      }
      const cancel=()=>finish(false);
      grip.onpointerdown=ev=>{
        if(!ev.isPrimary||ev.button!==0||gesture||saving)return;
        suppressClick=false;
        const rect=row.getBoundingClientRect();
        gesture={id:ev.pointerId,x:ev.clientX,startX:ev.clientX,y:ev.clientY,startY:ev.clientY,offsetX:ev.clientX-rect.left,offset:ev.clientY-rect.top,active:false};
        grip.setPointerCapture(ev.pointerId);window.addEventListener('blur',cancel);
      };
      grip.onpointermove=ev=>{
        const g=gesture;if(!g||ev.pointerId!==g.id)return;g.x=ev.clientX;g.y=ev.clientY;
        if(!g.active){
          if(Math.hypot(g.x-g.startX,g.y-g.startY)<6)return;
          const base=grid.getBoundingClientRect();
          g.slots=Array.from(grid.querySelectorAll('.feature-card-wrap:not([hidden]):has(.feature-grip)'),el=>{
            const r=el.getBoundingClientRect(),top=r.top-base.top;
            return {row:el,top,left:r.left-base.left,width:r.width,height:r.height};
          });
          g.from=g.slots.findIndex(slot=>slot.row===row);
          g.active=suppressClick=true;row.classList.add('moving');frame();
        }else preview();
      };
      grip.onpointerup=ev=>{
        const g=gesture;if(!g||ev.pointerId!==g.id)return;
        const box=grid.getBoundingClientRect();
        if(g.active){g.x=ev.clientX;g.y=ev.clientY;preview()}
        finish(ev.clientX>=box.left&&ev.clientX<=box.right&&ev.clientY>=box.top-16&&ev.clientY<=box.bottom+16);
      };
      grip.onpointercancel=grip.onlostpointercapture=ev=>{if(gesture?.id===ev.pointerId)cancel()};
    }
    function drawOtherSettings(grid){
      grid.replaceChildren();
      draw(grid,config.modules.filter(m=>!homeModules.has(m.key)),false);
      draw(grid,config.services.filter(m=>['system','approvals'].includes(m.key)),true);
    }
    function cards(){
      const grid=document.createElement('div');grid.className='platform-grid';area.replaceChildren(grid);services.replaceChildren();
      draw(grid,config.modules.filter(m=>homeModules.has(m.key)),false);
      const supportRow=dashboard.addShortcut(grid,'support');
      if(admin){
        const tools=document.createElement('div');tools.className='feature-controls';
        tools.innerHTML='<button type="button" class="feature-grip" aria-haspopup="dialog" aria-label="공통업무지원서비스 순서 이동">☰</button>';
        supportRow.append(tools);bindGrip(tools.firstElementChild,supportRow,{key:'support'},grid);
        tools.firstElementChild.title='눌러서 순서 선택, 끌어서 순서 변경';
      }
      draw(services,config.services.filter(m=>!['system','approvals'].includes(m.key)),true);
      const rows=new Map(Array.from(grid.children,r=>[r.dataset.key,r]));
      for(const key of homeOrder()){const row=rows.get(key);if(row){row.hidden=config.omitted?.includes(key)===true;grid.append(row);}}
      const board=dashboard.addShortcut(grid,'boardAll');
      const first=grid.querySelector('.feature-card-wrap:not([hidden])');
      if(first!==board)first.after(board);
      const other=host.querySelector('.hub-other-settings[open] [data-other-menu-settings]');
      if(other)drawOtherSettings(other);
      dashboard.afterCards({...config,homeOrder:homeOrder()});
      window.enlRefreshHistoryCount?.(true);
    }
    function addNameEditor(row,button,m,support){
      const fieldName=support?'서비스 이름':'업무기능 이름';
      const pencil=document.createElement('button');pencil.type='button';pencil.className='feature-pencil';
      pencil.setAttribute('aria-label',featureName(m)+' 이름 수정');pencil.title='이름 수정';
      pencil.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m4 16-1 5 5-1L20 8l-4-4zM14 6l4 4"/></svg>';
      button.after(pencil);
      pencil.onclick=()=>{
        const form=document.createElement('form');form.className='feature-name-form';
        form.innerHTML='<input aria-label="'+fieldName+'" maxlength="30" required><button type="submit">저장</button><button type="button">취소</button>';
        const input=form.elements[0];input.value=featureName(m);row.replaceChildren(form);input.focus();input.select();
        const cancel=()=>{cards();host.querySelector('[data-key="'+m.key+'"] .feature-pencil')?.focus()};
        form.querySelector('[type=button]').onclick=cancel;
        input.oninput=()=>input.setCustomValidity('');
        input.onkeydown=ev=>{if(ev.key==='Escape'&&!ev.isComposing)cancel()};
        form.onsubmit=async ev=>{
          ev.preventDefault();const name=input.value.trim();
          if(!name){input.setCustomValidity(fieldName+'을 입력해 주세요.');input.reportValidity();return;}
          if(await save(itemsFor(m.key).map(x=>x===m?{...x,displayName:name}:x)))host.querySelector('[data-key="'+m.key+'"] .feature-pencil')?.focus();
        };
      };
    }
    function draw(grid,items,support){
      for(const m of items.filter(m=>(admin||m.state!=='hidden')&&(m.key!=='history'||window.enlHistoryAvailable?.(u))&&(m.key!=='system'||admin))){
        const row=document.createElement('article');row.className='feature-card-wrap';row.dataset.key=m.key;row.dataset.state=m.state;row.dataset.on=String(isOn(m));
        row.innerHTML='<button class="platform-card" type="button"><span class="platform-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+icons[m.key]+'</svg></span><strong>'+e(featureName(m))+'</strong><small>'+states[m.state]+(!isOn(m)&&m.state==='live'?' / 접근 꺼짐':'')+'</small></button>';
        const button=row.firstElementChild;
        window.ENLHub.decorateCard(row,m,support);
        button.dataset[support?'service':'module']=m.key;button.setAttribute('aria-label',featureName(m));
        if(m.key==='history'&&isOn(m)&&m.canEnter!==false)button.dataset.platformHistoryFeed=featureName(m);
        grid.append(row);row.onclick=async ev=>{
          const control=ev.target.closest('button,form');
          if(!row.contains(button)||(control&&control!==button))return;
          if(!isOn(m)||m.canEnter===false){status.textContent='현재 진입할 수 없는 '+(support?'서비스':'모듈')+'입니다.';return;}
          const panel=grid.closest('dialog');
          if(await dashboard.selectTab(m.key))panel?.close();
        };
        if(!admin)continue;
        addNameEditor(row,button,m,support);
        const tools=document.createElement('div');tools.className='feature-controls';
        tools.innerHTML='<button type="button" role="switch" aria-label="'+e(featureName(m))+' 진입" aria-checked="'+isOn(m)+'">'+(isOn(m)?'ON':'OFF')+'</button><button type="button" class="feature-grip" aria-haspopup="dialog" aria-label="'+e(featureName(m))+' 접근 설정 및 순서 이동">☰</button>';row.append(tools);
        tools.firstElementChild.onclick=()=>{
          const enabled=!isOn(m),updated={...m,enabled};
          if(enabled&&updated.state==='hidden')updated.state=['incident','history','notices','system'].includes(m.key)?'live':'building';
          if(updated.state==='building')updated.preview=enabled;
          save(itemsFor(m.key).map(x=>x===m?updated:x));
        };
        bindGrip(tools.lastElementChild,row,m,grid);
      }

    }
    async function load(){
      const next=await api({action:'platform_catalog'});
      if(!host.isConnected||config&&Number(next.revision)<Number(config.revision))return;
      config=next;cards();
    }
    host.reloadCatalog=async()=>{
      try{
        await load();
        if(status.textContent==='업무 목록을 불러오지 못했습니다.')status.textContent='';
      }catch{
        if(!host.isConnected)return;
        status.textContent='업무 목록을 불러오지 못했습니다.';
        host.inboxCatalogError?.();
        if(!config){
          const nav=host.querySelector('.hub-sidebar nav');
          if(!nav.querySelector('[data-retry-catalog]')){
            const retry=document.createElement('button');retry.type='button';retry.dataset.retryCatalog='';
            retry.textContent='메뉴 다시 불러오기';retry.onclick=host.reloadCatalog;nav.append(retry);
          }
        }
      }
    };
    await host.reloadCatalog();
  };
})();
