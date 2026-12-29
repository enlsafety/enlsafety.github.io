/* E&L Accident Report App v4.1.5 - unified site/personnel admin */
(function(){
  'use strict';

  const VERSION='4.4.12-hq-rank1';
  const SITE_PAGE_SIZE=8;
  const PERSON_PAGE_SIZE=10;
  const FIELD_TITLES=['현장소장','파트장','서무'];

  let sites=[];
  let sitePage=1;
  let siteQuery='';
  let siteStatus='active';
  let activeTab='sites';
  const personStates=new Map();

  const escx=v=>typeof esc==='function'?esc(v):String(v??'');
  const text=v=>String(v??'').trim();
  const number=v=>Math.max(0,Math.trunc(Number(v)||0));
  const roleNorm=v=>String(v||'')==='final'?'manager':String(v||'');
  const actor=(u=currentUser?.())=>u?{
    id:u.id||u.personnelId||u.username||'',
    name:u.name||'',
    role:roleNorm(u.role),
    position:u.position||u.jobTitle||'',
    siteId:u.siteId||''
  }:null;
  const siteApi=(body,timeout=15000)=>{
    if(typeof window.enlIncidentApi!=='function')throw new Error('site_api_not_ready');
    return window.enlIncidentApi(body,timeout);
  };
  const authApi=(body,timeout=12000)=>{
    if(typeof window.enlAuthApi!=='function')throw new Error('auth_api_not_ready');
    return window.enlAuthApi(body,timeout);
  };
  const siteName=s=>text(s?.site_name)||text(s?.site_id)||'-';
  const total=s=>number(s?.regular_count)+number(s?.daily_count);

  function stateFor(siteId){
    const key=String(siteId||'');
    if(!personStates.has(key))personStates.set(key,{page:1,query:'',selectedId:'',list:[]});
    return personStates.get(key);
  }

  function personRank(p){
    if(p?.active===false)return 9;
    if(p?.job_title==='현장소장')return 0;
    if(p?.job_title==='파트장')return 1;
    if(p?.job_title==='서무')return 2;
    return 3;
  }

  function sortedPeople(list){
    return [...(list||[])].sort((a,b)=>personRank(a)-personRank(b)||String(a.name||'').localeCompare(String(b.name||''),'ko'));
  }

  function installCss(){
    if(document.getElementById('siteAdmin415Css'))return;
    const style=document.createElement('style');
    style.id='siteAdmin415Css';
    style.textContent=`
      .sa415{display:grid;gap:12px}.sa415-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap}.sa415-head h2{margin:3px 0 5px;color:#173b66;font-size:24px}.sa415-head p{margin:0;color:#687c8e;line-height:1.5}
      .sa415-tabs{display:flex;gap:6px;flex-wrap:wrap}.sa415-tabs button{min-height:42px;border:1px solid #c7d5e0;border-radius:10px;background:#fff;color:#385872;padding:0 14px;font-weight:900}.sa415-tabs button.on{background:#173b66;color:#fff;border-color:#173b66}
      .sa415-tools{display:flex;gap:7px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:12px}.sa415-search{display:flex;gap:6px;flex:1;max-width:560px}.sa415-search input{width:100%;min-height:44px;border:1.5px solid #c4d1dc;border-radius:10px;padding:0 12px;font-size:15px}.sa415-tools button,.sa415-primary{min-height:44px;border:0;border-radius:10px;background:#173b66;color:#fff;padding:0 14px;font-weight:900}
      .sa415-sites,.sa415-hq{display:grid;gap:8px}.sa415-site,.sa415-hq-row{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,.8fr) minmax(0,1fr) auto;gap:10px;align-items:center;border:1px solid #d8e3eb;border-radius:13px;background:#fff;padding:12px;color:inherit;text-align:left}.sa415-site{width:100%;cursor:pointer}.sa415-site:hover{border-color:#83aac8}.sa415-site h3,.sa415-hq-row b{margin:0;color:#173b66}.sa415-site p,.sa415-hq-row span{margin:4px 0 0;color:#6a7e91;font-size:12px}.sa415-counts{display:flex;gap:10px}.sa415-counts span{font-size:11px;color:#718397}.sa415-counts b{display:block;font-size:16px;color:#2a4862}.sa415-arrow{font-size:22px;color:#6f8aa1}
      .sa415-page{display:flex;justify-content:center;gap:7px;margin-top:11px;flex-wrap:wrap}.sa415-page button{min-width:42px;min-height:38px;border:1px solid #c7d4df;border-radius:8px;background:#fff;font-weight:900}.sa415-page button.on{background:#173b66;color:#fff}.sa415-empty{padding:24px;text-align:center;color:#708398;background:#f8fafc;border:1px dashed #cad7e1;border-radius:12px}
      .registration-page:has([data-name-phone]:not(:placeholder-shown),[data-role-filter] option:checked:not([value=""]),[data-sort] option:checked:not([value=""]),[data-employment] option:checked:not([value=""]),#registrationSite option[value="hq"]:checked) .staff-import{order:2}
      .registration-page .registration-filters label{margin-top:0;max-width:none}
      .registration-page h2{margin:0 0 8px;font-size:22px;color:#173b66}
      .registration-page p{color:#516b83;font-size:14px;line-height:1.55}
      .registration-page label{display:grid;gap:6px;max-width:450px;font-weight:700;margin-top:20px}
      .registration-filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:18px;max-width:1080px}
      .registration-filters label{min-width:0}
      .registration-filters [hidden]{display:none}
      @media(max-width:680px){.registration-filters{grid-template-columns:minmax(0,1fr) minmax(110px,.6fr);gap:9px}
        .registration-filters label:nth-child(3){grid-column:1/-1}
        .registration-filters label+label{margin-top:0}
        .registration-filters input{width:100%}}
      .registration-filters input,.registration-filters select{min-width:0;box-sizing:border-box;background:white;color:#20486b}
      .registration-filters input,.registration-filters select,.registration-actions button{width:100%;min-height:46px;padding:10px;border-radius:8px;border:1px solid #98b6cd;font:inherit}
      .registration-actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:10px;margin-top:18px;max-width:840px}
      .registration-page .registration-actions button{background:#164f80;color:white;font-size:15px;font-weight:700}
      .registration-page .registration-actions button:hover{background:#0d3a62}
      .sa415-form{display:grid;gap:13px}.sa415-section{padding:12px;border:1px solid #dbe5ed;border-radius:12px;background:#fbfdff}.sa415-section h3{margin:0 0 10px;color:#174d78;font-size:15px}.sa415-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.sa415-grid.cols3{grid-template-columns:repeat(3,minmax(0,1fr))}.sa415-form label,.sa415-person-edit label{display:grid;gap:5px}.sa415-form label span,.sa415-person-edit label span{font-size:12px;font-weight:900;color:#476079}.sa415-form input,.sa415-form select,.sa415-form textarea,.sa415-person-edit input,.sa415-person-edit select{width:100%;box-sizing:border-box;border:1.4px solid #c5d2dd;border-radius:9px;background:#fff;padding:9px;font:inherit}.sa415-form input,.sa415-form select,.sa415-person-edit input,.sa415-person-edit select{min-height:42px}.sa415-form input[readonly]{background:#f2f6f9;color:#5e7182}.sa415-form textarea{min-height:72px;resize:vertical}.sa415-form-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:7px}.sa415-form-actions button{min-height:43px;border:1px solid #bdcad6;border-radius:9px;background:#fff;padding:0 13px;font-weight:900}.sa415-form-actions .primary{background:#173b66;color:#fff;border-color:#173b66}.sa415-note{margin:7px 0 0;color:#718397;font-size:11px;line-height:1.5}
      .sa415-people{margin-top:14px;padding-top:14px;border-top:2px solid #e2e9ef}.sa415-people-head{display:flex;justify-content:space-between;gap:8px;align-items:flex-start;flex-wrap:wrap}.sa415-people-head h3{margin:0;color:#174d78}.sa415-people-head p{margin:4px 0 0;color:#718397;font-size:12px}.sa415-add{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px;margin:10px 0}.sa415-add textarea{min-height:62px;border:1.4px solid #c5d2dd;border-radius:9px;padding:9px}.sa415-add button{border:0;border-radius:9px;background:#173b66;color:#fff;font-weight:900}.sa415-person-tools{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}.sa415-person-tools input{flex:1;min-width:180px;min-height:42px;border:1.4px solid #c5d2dd;border-radius:9px;padding:0 10px}.sa415-person-tools button{min-height:42px;border:1px solid #bdcbd7;border-radius:9px;background:#fff;padding:0 11px;font-weight:900}
      .sa415-person-list{display:grid;gap:6px}.sa415-person{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.7fr) minmax(0,1fr) auto;gap:8px;align-items:center;padding:9px 10px;border:1px solid #dce5ec;border-radius:9px;background:#fff}.sa415-person.inactive{opacity:.55}.sa415-person b{color:#254761}.sa415-person small{display:block;margin-top:3px;color:#76899a}.sa415-person .position{font-size:12px;font-weight:900;color:#275a7f}.sa415-person .phone{font-size:12px;color:#566f84;line-height:1.45}.sa415-person .email-on{display:block;color:#216747;font-weight:800}.sa415-person .email-off{display:block;color:#9a5b25;font-weight:800}.sa415-person .email-missing{display:block;color:#9b3e3e;font-weight:800}.sa415-person button{min-height:34px;border:1px solid #bdcbd7;border-radius:8px;background:#fff;font-weight:850}
      .sa415-person-edit{margin-top:12px;padding:12px;border:2px solid #bcd5e7;border-radius:12px;background:#f7fbfe}.sa415-person-edit h4{margin:0 0 9px;color:#174d78}.sa415-person-actions{display:flex;justify-content:flex-end;gap:7px;margin-top:10px}.sa415-person-actions button{min-height:42px;border:1px solid #bdcad6;border-radius:9px;background:#fff;padding:0 12px;font-weight:900}.sa415-person-actions .primary{background:#173b66;color:#fff;border-color:#173b66}.sa415-hq-actions{display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end}.sa415-hq-actions button{min-height:34px;border:1px solid #bdcbd7;border-radius:8px;background:#fff;padding:0 9px;font-weight:850}.sa415-role{display:inline-flex;align-items:center;min-height:25px;padding:0 8px;border-radius:999px;background:#eef6fc;color:#21587e;font-size:11px;font-weight:900}
      @media(max-width:760px){.sa415-site,.sa415-hq-row{grid-template-columns:1fr 1fr}.sa415-arrow{display:none}.sa415-grid,.sa415-grid.cols3{grid-template-columns:1fr}.sa415-person{grid-template-columns:1fr 1fr}.sa415-person button{justify-self:start}}
      @media(max-width:480px){.sa415-site,.sa415-hq-row,.sa415-person{grid-template-columns:1fr}.sa415-search{max-width:none;width:100%}.sa415-tools>.sa415-primary{width:100%}.sa415-add{grid-template-columns:1fr}.sa415-add button{min-height:42px}.sa415-person-actions{flex-direction:column}.sa415-person-actions button{width:100%}}
    `;
    style.textContent+='.sa415-search input{min-width:0;flex:1}.sa415-search button{flex:0 0 auto;white-space:nowrap}.sa415-arrow{font-size:13px;font-weight:800;white-space:nowrap}.sa415-status-label{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0;font-size:13px;font-weight:800;color:#31536c}.sa415-status-label select{min-height:42px;border:1px solid #bdcad6;border-radius:9px;background:#fff;padding:0 10px;max-width:100%}#sa415CloseSite{color:#536575;background:#eef2f5;margin-right:auto}@media(max-width:760px){.sa415-arrow{display:block}}@media(max-width:480px){.sa415-form-actions button{width:100%;min-height:44px}}';
    document.head.appendChild(style);
  }

  async function loadSites(u){
    const result=await siteApi({action:'site_list',actor:actor(u)});
    sites=Array.isArray(result?.sites)?result.sites:[];window.ENLContracts?.setSites(sites);
    return sites;
  }

  function filteredSites(){
    const q=siteQuery.trim().toLocaleLowerCase('ko-KR');
    const scoped=sites.filter(s=>siteStatus==='closed'?s.active===false:s.active!==false);
    if(!q)return scoped;
    return scoped.filter(s=>[s.site_name,s.region,s.manager_name,s.part_name,s.clerk_name,s.safety_agency,s.address].some(v=>String(v||'').toLocaleLowerCase('ko-KR').includes(q)));
  }

  function sitePageData(){
    const all=filteredSites();
    const pages=Math.max(1,Math.ceil(all.length/SITE_PAGE_SIZE));
    sitePage=Math.max(1,Math.min(sitePage,pages));
    return {pages,rows:all.slice((sitePage-1)*SITE_PAGE_SIZE,sitePage*SITE_PAGE_SIZE)};
  }

  function tabsHtml(){
    return `<div class="sa415-tabs"><button type="button" data-sa415-tab="sites" class="${activeTab==='sites'?'on':''}">현장정보 관리</button><button type="button" data-sa415-tab="hq" class="${activeTab==='hq'?'on':''}">본사 사용자</button><button type="button" data-sa415-tab="directory" class="${activeTab==='directory'?'on':''}">직무 담당자</button></div>`;
  }

  function bindTabs(root,u){
    const tabs=root.querySelector('.sa415-tabs');
    authApi({action:'email_gate_manage',actor:actor(u)}).then(state=>{
      if(!tabs?.isConnected)return;
      const btn=document.createElement('button');btn.type='button';btn.textContent='이메일 등록 비밀번호 '+(state.configured?'변경':'설정');tabs.append(btn);
      btn.onclick=()=>{
        openModal('<div class="modal-head"><h2>회사 이메일 등록용 비밀번호</h2><button data-close>닫기</button></div><form id="emailGateSet"><label>새 등록용 비밀번호<input type="password" name="secret" minlength="8" maxlength="128" autocomplete="new-password" required></label><label>비밀번호 확인<input type="password" name="repeat" autocomplete="new-password" required></label><p>로그인 비밀번호와 다른 8자 이상을 사용해 주세요.</p><p role="status"></p><button type="submit">저장</button></form>');
        const f=document.getElementById('emailGateSet');f.onsubmit=async ev=>{ev.preventDefault();const msg=f.querySelector('[role=status]'),save=f.querySelector('[type=submit]');
          if(f.elements.secret.value!==f.elements.repeat.value){msg.textContent='입력한 두 비밀번호가 다릅니다.';return;}
          save.disabled=true;try{await authApi({action:'email_gate_set',actor:actor(u),newRegistrationPassword:f.elements.secret.value});f.reset();if(f.isConnected)closeModal();btn.textContent='이메일 등록 비밀번호 변경';alert('등록용 비밀번호를 저장했습니다.');}
          catch(e){msg.textContent=e.message==='invalid_gate_password'?'로그인 비밀번호와 다른 8자 이상을 입력해 주세요.':'저장하지 못했습니다. 다시 시도해 주세요.';}finally{save.disabled=false;}
        };
      };
    }).catch(()=>{});
    root.querySelectorAll('[data-sa415-tab]').forEach(button=>{
      button.onclick=()=>{
        if(root.querySelector('[data-worktab-edited]')&&!confirm('저장하지 않은 배너 변경을 버리고 이동할까요?'))return;
        activeTab=button.dataset.sa415Tab;
        if(activeTab==='directory')directory(root,u);else if(activeTab==='hq')renderHq(root,u);else renderAdmin(root,u);
      };
    });
  }

  // Reuse the existing personnel editor and server checks; new records start only here.
  window.enlAdminRegistration=async(root,u)=>{
    if(u?.role!=='safety'||currentView!=='personnel'||currentUser()?.id!==u.id)return;
    installCss();
    const page=document.createElement('section');
    page.className='sa415 registration-page';
    page.innerHTML='<section class="panel"><h2>근무자 관리</h2><p>소속명이나 근무자 이름을 입력해 찾고, 역할별로 명단을 확인하세요.</p><div data-registration role="status">접근 권한을 확인하고 있습니다.</div></section><section class="panel" data-roster hidden></section>';
    root.replaceChildren(page);
    const resume=window.enlTakeUpdateLocation?.(u,'personnel');
    const box=page.querySelector('[data-registration]');
    const live=()=>window.enlPersonnelUI.mounted(page)&&currentUser()?.id===u.id&&currentUser()?.role==='safety';
    try{
      await siteApi({action:'platform_enter',key:'system',actor:actor(u)});
      if(!live())return;
      const options=(await loadSites(u)).filter(s=>s.active!==false&&!window.ENLContracts?.ended?.(s.site_id)&&s.site_id!=='site-hq')
        .sort((a,b)=>a.site_name.localeCompare(b.site_name,'ko',{numeric:true}));
      if(!live())return;
      box.innerHTML='<div class="registration-filters"><label>소속<select id="registrationSite"><option value="">전체 소속</option><option value="hq">본사</option></select></label><label>소속 검색<input type="search" data-site-search autocomplete="off" list="registrationSites" placeholder="소속명 입력"><datalist id="registrationSites"></datalist></label>'+window.enlPersonnelUI.filters()+window.enlPersonnelUI.roleTools()+'</div><div class="registration-actions" data-actions></div>';
      const select=box.querySelector('select'),actions=box.querySelector('[data-actions]');
      const combined=options.some(s=>s.site_id==='s15')&&options.some(s=>s.site_id==='s16');
      for(const site of options){
        if(combined&&site.site_id==='s16')continue;
        select.add(new Option(combined&&site.site_id==='s15'?'알펜시아':site.site_name,site.site_id));
      }
      for(const s of window.ENLContracts?.includeEnded?.([])||[])
        window.ENLContracts.addOption(select,s.site_id,s.site_name);
      const add=(label,run)=>{
        const button=document.createElement('button');button.type='button';button.className='sa415-primary';button.textContent=label;
        button.onclick=()=>{if(live())run()};actions.append(button);
      };
      const rosterPage=page.querySelector('[data-roster]');
      const search=box.querySelector('[data-name-phone]'),emp=box.querySelector('[data-employment]');
      const ui=window.enlPersonnelUI,role=box.querySelector('[data-role-filter]'),sort=box.querySelector('[data-sort]');
      const siteSearch=box.querySelector('[data-site-search]'),suggest=box.querySelector('#registrationSites');
      const cleanSite=v=>v.replace(/\s/g,'').toLowerCase();
      const choices=()=>[...select.options].filter(o=>o.value&&!o.disabled);
      function suggestSites(){suggest.replaceChildren(...choices().map(o=>new Option(o.text,o.text)))}
      suggestSites();
      function pickSite(enter){
        const key=cleanSite(siteSearch.value),matches=choices().filter(o=>cleanSite(o.text).includes(key));
        const exact=matches.filter(o=>cleanSite(o.text)===key);
        const choice=exact.length===1?exact[0]:enter&&matches.length===1?matches[0]:null;
        const value=choice?.value||'';
        if(value!==select.value){select.value=value;select.onchange(true)}
        if(choice)siteSearch.value=choice.text;
      }
      siteSearch.oninput=e=>{if(!e.isComposing)pickSite(false)};
      siteSearch.oncompositionend=()=>pickSite(false);
      siteSearch.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();pickSite(true)}};
      const people=document.createElement('datalist'),suggestions=new Map();
      people.id='registrationNames';search.after(people);search.setAttribute('list',people.id);
      function clearNames(){people.replaceChildren();suggestions.clear()}
      let generation=0,timer;
      function directorySearch(){
        const match=suggestions.get(search.value);
        clearNames();
        if(match){search.value=match.name;select.value=match.site;select.onchange();return}
        clearTimeout(timer);
        const token=++generation,query=search.value.trim().replace(/[\s-]/g,''),employment=emp.value;
        rosterPage.hidden=!query&&!employment&&!role.value&&!sort.value;
        rosterPage.replaceChildren();
        if(rosterPage.hidden)return;
        rosterPage.textContent='검색 중입니다.';
        timer=setTimeout(async()=>{
          const valid=()=>live()&&!select.value&&generation===token;
          try{
            const result=await authApi({action:'personnel_pull',actor:actor(u),siteId:'*',roster:true,query,employment,roleFilter:role.value,sortBy:sort.value});
            if(!valid())return;
            const rows=ui.byRole(box,result.personnel);
            rosterPage.innerHTML='<div class="pm434-title"><h3>검색 결과 '+rows.length+'명</h3></div><div class="pm434-list"></div>';
            const list=rosterPage.lastElementChild;
            if(!rows.length)list.textContent='조건에 맞는 근무자가 없습니다.';
            for(const x of rows){
              const site=x.site_id==='shared'?'s24':combined&&x.site_id==='s16'?'s15':x.site_id;
              const title=x.site_id==='shared'?'용평·버치힐 · 소속 미정':x.site_id==='hq'?'본사':options.find(s=>s.site_id===x.site_id)?.site_name;
              if(query&&title&&suggestions.size<20){
                const value=x.name+' · '+title;
                if(!suggestions.has(value)){
                  suggestions.set(value,{name:x.name,site});
                  people.append(new Option(value,value));
                }
              }
              const row=document.createElement('div');
              row.className='pm434-row'+(x.active?'':' inactive');
              row.innerHTML='<div><b>'+escx(x.name)+'</b><small>'+escx(title||'소속 확인 필요')+' · '+escx(ui.roleLabel(x))+(x.active?'':' · 비활성')+'</small></div>'+
                '<div class="role">'+escx(x.job_title||'직급 미등록')+(site==='hq'?'':window.enlPersonnelUI.employmentBadge(x.employment_type))+'</div>'+
                '<div class="phone">'+escx(window.enlPersonnelUI.formatPhone(x.phone)||'전화번호 미등록')+'</div><div class="pm434-controls"><button type="button" data-go-site>소속 명단 보기</button></div>';
              row.querySelector('button').onclick=()=>{if(valid()){select.value=site;select.onchange()}};
              list.append(row);
            }
          }catch{if(valid())rosterPage.textContent='검색 결과를 불러오지 못했습니다. 다시 검색해 주세요.'}
        },220);
      }
      select.onchange=fromSearch=>{
        clearTimeout(timer);generation++;clearNames();ui.bindRoles(box,null);
        if(fromSearch!==true)siteSearch.value=select.value?select.selectedOptions[0].text:'';
        for(const opt of role.options){
          opt.disabled=!!(opt.value&&select.value&&(['field','worker'].includes(opt.value)===(select.value==='hq')));
        }
        if(role.selectedOptions[0]?.disabled)role.value='';
        search.oninput=emp.onchange=null;
        box.querySelector('[data-emp-label]').hidden=select.value==='hq';
        if(select.value==='hq')emp.value='';
        actions.replaceChildren();
        if(!select.value){search.oninput=emp.onchange=directorySearch;ui.bindRoles(box,directorySearch);directorySearch();return}
        const list=document.createElement('div');
        rosterPage.replaceChildren(list);rosterPage.hidden=!select.value;
        if(select.value==='hq'){
          add('본사 사용자 등록',()=>window.openUserModal(null,u));
          add('근로자 서명 요청',()=>window.enlRequestWorkerSignatures(u,'hq'));
          list.innerHTML='<div class="pm434-title"><div><h3>본사 사용자 명단</h3><p data-total></p></div></div><div class="pm434-list" id="registrationHqList">명단을 불러오는 중입니다.</div>';
          window.enlSyncHqUsers(u,list.lastElementChild).then(users=>{
            if(!users&&list.isConnected&&!list.querySelector('.pm434-row'))list.lastElementChild.textContent='본사 사용자 명단을 불러오지 못했습니다.';
          });
          return;
        }
        const site=options.find(s=>s.site_id===select.value);
        if(!site)return;
        const current=()=>live()&&rosterPage.contains(list)&&select.value===site.site_id;
        const reload=window.enlPersonnelUI.roster(list,u,site.site_id,{
          live:current,tools:box,edit:person=>start('edit',person.personnel_id,options.find(s=>s.site_id===person.site_id)||site)
        });
        const start=(type,id,site=options.find(s=>s.site_id===select.value))=>{
          if(!current())return;
          stateFor(site.site_id).selectedId=id||type;
          openModal('<div class="modal-head"><h2>'+escx(combined&&site.site_id==='s15'&&type!=='new-manager'?'알펜시아':site.site_name)+(id?' · 정보 수정':' · 근무자 등록')+'</h2><button class="x" data-close>×</button></div><div class="sa415-people" id="sa415People" data-registration-mode="'+type+'"><p>근무자 명단을 불러오는 중입니다.</p></div>');
          document.getElementById('sa415People').refreshRoster=()=>{if(current())reload()};
          loadPeople(site,u);
        };
        add('일반근로자 등록',()=>start('new-worker'));
        if(combined&&site.site_id==='s15'){
          add('회원제 관리자 등록',()=>start('new-manager'));
          add('700 관리자 등록',()=>start('new-manager','',options.find(s=>s.site_id==='s16')));
        }else add('현장관리자 등록',()=>start('new-manager'));
        add('일반근로자 일괄 등록',()=>start('batch'));
        add('근로자 서명 요청',()=>window.enlRequestWorkerSignatures(u,site.site_id));
      };
      window.enlRosterImport(page,u,options,live,created=>{
        if(!live())return;
        for(const row of created){
          if(options.some(s=>s.site_id===row.site_id))continue;
          options.push(row);
          sites.push(row);
          const before=choices().slice(1).find(o=>row.site_name.localeCompare(o.text,'ko',{numeric:true})<0)||select.querySelector('optgroup.enl-ended-group');
          select.add(new Option(row.site_name,row.site_id),before||null);
        }
        suggestSites();if(select.value!=='hq')select.onchange();
      });
      if(combined&&resume?.site==='s16')resume.site='s15';
      if(resume?.site&&[...select.options].some(o=>!o.disabled&&o.value===resume.site)){select.value=resume.site;}
      select.onchange();
    }catch{if(live())box.textContent='근무자 관리 권한과 사업장 목록을 확인할 수 없습니다. 다시 열어 주세요.';}
  };

  function renderSites(root,u){
    const pageData=sitePageData();
    root.innerHTML=`<div class="sa415"><section class="panel"><div class="sa415-head"><div><div class="ey">SITE & USER SETTINGS</div><h2>사업장 및 근무자</h2><p>사업장과 기존 근무자 정보를 관리합니다. 신규 등록은 통합 사이드바의 근무자 관리를 이용하세요.</p></div>${tabsHtml()}</div></section><section class="panel"><div class="sa415-tools"><div class="sa415-search"><input id="sa415SiteSearch" value="${escx(siteQuery)}" placeholder="사업장명, 지역, 근무자 이름 검색"><button type="button" id="sa415SiteSearchBtn">검색</button></div><button type="button" class="sa415-primary" id="sa415CreateSite">+ 사업장 추가</button></div><label class="sa415-status-label">목록 선택 <select id="sa415SiteStatus">${[['active','운영중'],['closed','계약종료']].map(([v,t])=>`<option value="${v}" ${v===siteStatus?'selected':''}>${t}</option>`).join('')}</select></label><div data-person-results></div><div class="sa415-sites">${pageData.rows.map(s=>`<button type="button" class="sa415-site ${window.ENLContracts?.locked?.(s.site_id)?'enl-ended-site':''}" ${window.ENLContracts?.locked?.(s.site_id)?'disabled':''} data-sa415-site="${escx(s.site_id)}"><div><h3>${escx(siteName(s))}${window.ENLContracts?.badge?.(s.site_id)||''}</h3><p>${escx(text(s.region)||'지역 미등록')}${text(s.address)?' · '+escx(s.address):''}</p></div><div class="sa415-counts"><span>상용<b>${number(s.regular_count)}</b></span><span>일용<b>${number(s.daily_count)}</b></span><span>합계<b>${total(s)}</b></span></div><div><b>소장 ${escx(text(s.manager_name)||'미등록')}</b><p>등록 근무자 ${number(s.worker_login_count)}명</p></div><span class="sa415-arrow">${window.ENLContracts?.locked?.(s.site_id)?'종료':'정보 수정 ›'}</span></button>`).join('')||'<div class="sa415-empty">조건에 맞는 사업장이 없습니다.</div>'}</div><div class="sa415-page">${Array.from({length:pageData.pages},(_,i)=>i+1).slice(Math.max(0,sitePage-3),Math.max(0,sitePage-3)+5).map(p=>`<button type="button" data-sa415-site-page="${p}" class="${p===sitePage?'on':''}">${p}</button>`).join('')}</div></section></div>`;
    bindTabs(root,u);
    document.getElementById('sa415SiteStatus').onchange=e=>{siteStatus=e.target.value;sitePage=1;renderSites(root,u)};
    const search=()=>{siteQuery=document.getElementById('sa415SiteSearch').value;sitePage=1;renderSites(root,u);};
    document.getElementById('sa415SiteSearchBtn').onclick=search;
    document.getElementById('sa415SiteSearch').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();search();}};
    const results=root.querySelector('[data-person-results]');
    if(siteQuery.trim())searchPeople(results,siteQuery.trim(),root,u);
    document.getElementById('sa415CreateSite').onclick=()=>openSite(null,u,root);
    root.querySelectorAll('[data-sa415-site]').forEach(button=>button.onclick=()=>openSite(sites.find(s=>String(s.site_id)===String(button.dataset.sa415Site)),u,root));
    root.querySelectorAll('[data-sa415-site-page]').forEach(button=>button.onclick=()=>{sitePage=Number(button.dataset.sa415SitePage);renderSites(root,u);});
  }

  async function searchPeople(box,query,root,u){
    let offset=0;
    const rows=document.createElement('div'),more=document.createElement('button'),note=document.createElement('p');
    more.type='button';more.textContent='근무자 더 보기';more.hidden=true;box.append(note,rows,more);
    async function load(){
      more.disabled=true;
      try{
        const result=await siteApi({action:'platform_directory',actor:actor(u),query,offset});
        if(!box.isConnected)return;
        for(const person of result.rows){
          const site=sites.find(s=>s.site_id===person.site_id);
          const row=document.createElement(site?'button':'p');
          row.textContent=[person.name,person.site_name,person.position,person.active?'근무중':'비활성'].filter(Boolean).join(' / ');
          if(site){row.type='button';row.onclick=()=>openSite(site,u,root,person.id);}
          rows.append(row);
        }
        offset+=result.rows.length;note.textContent=offset?'근무자 검색 결과':'일치하는 근무자가 없습니다.';
        more.hidden=!result.more;
      }catch{note.textContent='근무자 검색 결과를 불러오지 못했습니다.';more.hidden=false;}finally{more.disabled=false;}
    }
    more.onclick=load;await load();
  }

  function value(id){return text(document.getElementById(id)?.value);}

  function siteFormHtml(s={}){
    return `<form id="sa415SiteForm" class="sa415-form"><section class="sa415-section"><h3>1. 기본 현황</h3><div class="sa415-grid"><label><span>사업장명 *</span><input id="sa415Name" value="${escx(text(s.site_name))}" required></label><label><span>지역</span><input id="sa415Region" value="${escx(text(s.region))}"></label><label><span>주소</span><input id="sa415Address" value="${escx(text(s.address))}"></label><label><span>구분</span><input id="sa415Type" value="${escx(text(s.site_type)||'코스현장')}"></label><label><span>소속 법인</span><input id="sa415Corporation" maxlength="4000" value="${escx(text(s.safety_card_profile?.corporation))}"></label><label><span>사업자등록번호</span><input id="sa415BusinessNumber" maxlength="4000" value="${escx(text(s.safety_card_profile?.business_number))}"></label><label><span>산재 관리번호</span><input id="sa415InsuranceNumber" maxlength="4000" value="${escx(text(s.safety_card_profile?.insurance_number))}"></label><label><span>최종 확인일</span><input id="sa415ConfirmedOn" maxlength="4000" value="${escx(text(s.safety_card_profile?.confirmed_on))}"></label><label><span>원본 확인값</span><input id="sa415OriginalCheck" maxlength="4000" value="${escx(text(s.safety_card_profile?.original_check))}"></label><label><span>사업 시작일</span><input id="sa415Start" maxlength="4000" value="${escx(text(s.start_date))}"></label><label><span>코스 및 홀</span><input id="sa415Course" maxlength="4000" value="${escx(text(s.course_holes))}"></label><label><span>자료 기준일</span><input id="sa415Basis" maxlength="4000" value="${escx(text(s.headcount_basis))}"></label><label><span>목록 분류</span><select id="sa415Active"><option value="1" ${s.active!==false?'selected':''}>운영중</option><option value="0" ${s.active===false?'selected':''}>계약종료</option></select></label></div></section><section class="sa415-section"><h3>2. 인원</h3><div class="sa415-grid cols3"><label><span>상용 인원</span><input id="sa415Regular" type="number" min="0" value="${number(s.regular_count)}"></label><label><span>일용직</span><input id="sa415Daily" type="number" min="0" value="${number(s.daily_count)}"></label><label><span>총인원</span><input value="${total(s)}" disabled></label></div></section><section class="sa415-section"><h3>3. 현장 연락망</h3><div class="sa415-grid"><label><span>현장소장</span><input id="sa415Manager" value="${escx(text(s.manager_name))}" readonly></label><label><span>현장소장 전화</span><input id="sa415ManagerPhone" value="${escx(text(s.manager_phone))}" readonly></label><label><span>파트장</span><input id="sa415Part" value="${escx(text(s.part_name))}" readonly></label><label><span>파트장 전화</span><input id="sa415PartPhone" value="${escx(text(s.part_phone))}" readonly></label><label><span>서무</span><input id="sa415Clerk" value="${escx(text(s.clerk_name))}" readonly></label><label><span>서무 전화</span><input id="sa415ClerkPhone" value="${escx(text(s.clerk_phone))}" readonly></label></div><p class="sa415-note">${s.safety_card_profile?._source==='safety_card'?'연락망은 안전관리카드 원본을 표시합니다. 아래 근무자 명단은 접속 계정 관리용입니다.':'현장소장·파트장·서무 연락망은 아래 인원목록에서 직책과 전화번호를 수정하면 자동으로 반영됩니다.'}</p></section><section class="sa415-section"><h3>4. 안전관리 대행</h3><div class="sa415-grid"><label><span>대행 여부</span><input id="sa415OutsourceStatus" value="${escx(text(s.safety_outsource_status))}"></label><label><span>대행 계약기간</span><input id="sa415AgencyPeriod" value="${escx(text(s.contract_period))}"></label><label><span>안전대행업체</span><input id="sa415Agency" value="${escx(text(s.safety_agency))}"></label><label><span>담당자</span><input id="sa415AgencyManager" value="${escx(text(s.agency_manager))}"></label><label><span>연락처</span><input id="sa415AgencyPhone" value="${escx(text(s.agency_phone))}"></label><label><span>점검주기</span><input id="sa415Cycle" value="${escx(text(s.inspection_cycle))}"></label></div><label style="margin-top:8px"><span>업무범위</span><textarea id="sa415Scope">${escx(text(s.agency_scope))}</textarea></label><label style="margin-top:8px"><span>대행 비고</span><textarea id="sa415AgencyNote">${escx(text(s.agency_note))}</textarea></label></section><div class="sa415-form-actions"><button type="button" data-close>취소</button><button class="primary" type="submit">현장정보 저장</button></div></form>`;
  }

  async function openSite(site,u,root,selectedId){
    if(site&&['new-manager','new-worker','batch'].includes(stateFor(site.site_id).selectedId))stateFor(site.site_id).selectedId='';
    openModal(`<div class="modal-head"><div><div class="ey">SITE MASTER</div><h2>${site?'사업장 정보 수정':'신규 사업장 추가'}</h2></div><button class="x" data-close>×</button></div>${siteFormHtml(site||{})}${site?'<div id="sa415People" class="sa415-people"><div class="sa415-empty">근무자 명단을 불러오는 중입니다.</div></div>':''}`);
    if(site?.safety_card_profile?._source==='safety_card'){
      const form=document.getElementById('sa415SiteForm');
      for(const input of form.querySelectorAll('input,textarea')){input.readOnly=true;input.title='안전관리카드 기준 원본';}
      const notice=document.createElement('p');notice.className='sa415-note';notice.textContent='기본정보, 인원, 연락망과 안전관리위탁 정보는 안전관리카드가 기준 원본입니다. 변경은 안전관리카드에서 저장해 주세요.';form.prepend(notice);
      const nav=document.querySelector('.hub-sidebar [data-hub="safetyCard"]');
      if(nav){const edit=document.createElement('button');edit.type='button';edit.textContent='안전관리카드에서 수정';edit.onclick=()=>{closeModal();nav.click();};notice.append(edit);}
    }
    document.getElementById('sa415SiteForm').onsubmit=async ev=>{
      ev.preventDefault();
      const payload={
        ...(site||{}),
        site_id:site?.site_id||'',site_name:value('sa415Name'),region:value('sa415Region'),contract_period:site?.contract_period||'',address:value('sa415Address'),site_type:value('sa415Type'),
        safety_card_profile:{corporation:value('sa415Corporation'),business_number:value('sa415BusinessNumber'),insurance_number:value('sa415InsuranceNumber'),confirmed_on:value('sa415ConfirmedOn'),original_check:value('sa415OriginalCheck')},start_date:value('sa415Start'),course_holes:value('sa415Course'),headcount_basis:value('sa415Basis'),
        regular_count:number(value('sa415Regular')),daily_count:number(value('sa415Daily')),
        manager_name:value('sa415Manager'),manager_phone:value('sa415ManagerPhone'),part_name:value('sa415Part'),part_phone:value('sa415PartPhone'),clerk_name:value('sa415Clerk'),clerk_phone:value('sa415ClerkPhone'),
        safety_outsource_status:value('sa415OutsourceStatus'),contract_period:value('sa415AgencyPeriod'),agency_note:value('sa415AgencyNote'),safety_agency:value('sa415Agency'),agency_manager:value('sa415AgencyManager'),agency_phone:value('sa415AgencyPhone'),inspection_cycle:value('sa415Cycle'),agency_scope:value('sa415Scope'),
        active:value('sa415Active')!=='0',source:site?.source||'manual'
      };
      if(site&&site.active!==false&&!payload.active&&!confirm(`${siteName(site)}을 계약종료로 변경할까요? 기존 사고 기록은 계속 조회할 수 있습니다.`))return;
      const submit=ev.currentTarget.querySelector('[type=submit]'),remove=document.getElementById('sa415CloseSite');submit.disabled=true;if(remove)remove.disabled=true;
      try{
        await siteApi({action:'site_upsert',actor:actor(u),site:payload});
        await loadSites(u);
        await window.enlSiteDirectorySync?.();window.enlRefreshSiteDashboard450?.();
        closeModal();
        renderSites(root,u);
        alert('현장정보가 저장되었습니다.');
      }catch(err){alert('현장정보를 저장하지 못했습니다.');}finally{submit.disabled=false;if(remove)remove.disabled=false;}
    };
    if(site&&site.active!==false){const bar=document.querySelector('#sa415SiteForm .sa415-form-actions'),button=document.createElement('button');button.type='button';button.id='sa415CloseSite';button.textContent='계약종료 처리';bar.prepend(button);button.onclick=()=>{document.getElementById('sa415Active').value='0';document.getElementById('sa415SiteForm').requestSubmit()}}
    if(site){
      if(selectedId)stateFor(site.site_id).selectedId=selectedId;
      await loadPeople(site,u);
      if(selectedId)document.getElementById('sa415PersonForm')?.scrollIntoView({block:'nearest'});
    }
  }

  function refreshContactFields(siteId){
    const s=sites.find(x=>String(x.site_id)===String(siteId));
    if(!s)return;
    const pairs=[
      ['sa415Manager','manager_name'],['sa415ManagerPhone','manager_phone'],
      ['sa415Part','part_name'],['sa415PartPhone','part_phone'],
      ['sa415Clerk','clerk_name'],['sa415ClerkPhone','clerk_phone']
    ];
    pairs.forEach(([id,key])=>{const el=document.getElementById(id);if(el)el.value=text(s[key]);});
  }

  function editorHtml(person,creating){
    if(!person)return '';
    const position=FIELD_TITLES.includes(text(person.job_title))?text(person.job_title):'일반근로자';
    const fieldRole=FIELD_TITLES.includes(position);
    return `<form id="sa415PersonForm" class="sa415-person-edit"><h4>${creating?'근무자 기본정보':escx(person.name)+' 정보 수정'}</h4><div class="sa415-grid"><label><span>이름 *</span><input id="sa415PersonName" value="${escx(person.name)}" required></label><label><span>직책 *</span><select id="sa415PersonPosition" required><option ${position==='일반근로자'?'selected':''}>일반근로자</option>${FIELD_TITLES.map(x=>`<option ${position===x?'selected':''}>${x}</option>`).join('')}</select></label><label><span>전화번호</span><input id="sa415PersonPhone" inputmode="tel" value="${escx(person.phone||'')}" placeholder="010-0000-0000"></label>${window.enlPersonnelUI.employmentSelect('sa415Employment',person.employment_type)}<label><span>이메일</span><input id="sa415PersonEmail" type="email" value="${escx(person.email||'')}" placeholder="name@company.com"></label><label><span>앱 푸시 알림</span><select id="sa415PersonPush"><option value="1" ${person.push_enabled!==false?'selected':''}>ON</option><option value="0" ${person.push_enabled===false?'selected':''}>OFF</option></select></label><label><span>근무상태</span><select id="sa415PersonActive"><option value="1" ${person.active!==false?'selected':''}>근무중</option><option value="0" ${person.active===false?'selected':''}>퇴사</option></select></label></div><div id="sa415PasswordBox" style="${fieldRole?'':'display:none'};margin-top:9px"><label><span>${creating?'초기 로그인 비밀번호 *':'새 로그인 비밀번호'}</span><input id="sa415PersonPassword" type="password" autocomplete="new-password" ${creating?'minlength="4" required placeholder="4자 이상 입력"':'placeholder="변경할 때만 입력"'}></label><p class="sa415-note">현장소장·파트장·서무만 비밀번호 로그인을 사용합니다. ${creating?'신규 관리자가 사용할 초기 비밀번호를 입력해 주세요.':'기존 담당자는 비워두면 현재 비밀번호가 유지되고, 일반근로자를 처음 승격할 때 비워두면 등록 전화번호 뒷 4자리가 초기 비밀번호가 됩니다.'}</p></div><div class="sa415-person-actions"><button type="button" id="sa415PersonCancel">취소</button><button type="submit" class="primary">${creating?'관리자 등록':'정보 저장'}</button></div></form>`;
  }

  function renderPeople(site,u){
    const box=document.getElementById('sa415People');
    if(!box)return;
    const state=stateFor(site.site_id);
    const all=sortedPeople(state.list);
    const q=state.query.trim().toLocaleLowerCase('ko-KR');
    const filtered=q?all.filter(p=>[p.name,p.job_title,p.phone,p.email,p.active===false?'퇴사':'근무중'].some(v=>String(v||'').toLocaleLowerCase('ko-KR').includes(q))):all;
    const pages=Math.max(1,Math.ceil(filtered.length/PERSON_PAGE_SIZE));
    state.page=Math.max(1,Math.min(state.page,pages));
    const rows=filtered.slice((state.page-1)*PERSON_PAGE_SIZE,state.page*PERSON_PAGE_SIZE);
    const registration=box.dataset.registrationMode;
    const creating=!!registration&&['new-manager','new-worker'].includes(state.selectedId);
    const selected=creating?{name:'',job_title:state.selectedId==='new-worker'?'일반근로자':'현장소장'}:all.find(p=>String(p.personnel_id)===String(state.selectedId));

    if(registration){
      if(registration==='batch'){
        box.innerHTML=window.enlPersonnelUI.employmentSelect('sa415BatchEmployment')+'<p>이름만 등록하면 초기 비밀번호가 설정되지 않습니다. 휴대폰 번호가 포함된 사원명부는 일괄 갱신을 이용하세요.</p><div class="sa415-add"><textarea id="sa415NewNames" aria-label="일반근로자 이름" placeholder="한 줄에 한 명씩 또는 쉼표로 구분해 입력 (최대 50명)"></textarea><button type="button" id="sa415AddWorkers">일반근로자 등록</button></div><p role="status"></p>';
        const input=box.querySelector('textarea'),button=box.querySelector('button'),status=box.querySelector('p');
        button.onclick=async()=>{
          if(button.disabled)return;
          const names=[...new Set(input.value.split(/[\n,]/).map(x=>x.trim()).filter(Boolean))];
          if(!names.length||names.length>50){status.textContent='이름을 1명 이상 50명 이하로 입력해 주세요.';return;}
          const type=box.querySelector('#sa415BatchEmployment');
          button.disabled=input.disabled=type.disabled=true;
          let saved=0;
          try{
            for(const name of names){
              if(!box.isConnected||currentUser()?.id!==u.id||currentView!=='personnel')return;
              await authApi({action:'personnel_upsert',actor:actor(u),siteId:site.site_id,person:{siteId:site.site_id,name,jobTitle:'일반근로자',accessRole:'worker',phone:'',active:true,employmentType:type.value}});
              saved++;input.value=names.slice(saved).join('\n');
            }
            status.textContent=saved+'명 등록 완료';
          }catch{status.textContent=saved+'명 등록 완료. 남은 이름과 중복 여부를 확인해 주세요.';}
          finally{button.disabled=input.disabled=type.disabled=false;if(saved)box.refreshRoster?.();}
        };
        return;
      }
      if(!selected){box.textContent='근무자 정보가 변경되었습니다. 명단을 다시 확인해 주세요.';box.refreshRoster?.();return;}
      box.innerHTML=editorHtml(selected,creating);
    }else{
    box.innerHTML=`<div class="sa415-people-head"><div><h3>5. 현장 근무자·관리자</h3><p>일반근로자, 현장소장, 파트장, 서무를 한 목록에서 관리합니다. 한 페이지에 10명씩 표시합니다.</p></div><b>전체 ${all.length}명</b></div><div class="sa415-person-tools"><input id="sa415PersonSearch" value="${escx(state.query)}" placeholder="이름, 직책, 전화번호, 이메일 검색"><button type="button" id="sa415PersonSearchBtn">검색</button></div><div class="sa415-person-list">${rows.map(p=>`<div class="sa415-person ${p.active===false?'inactive':''}"><div><b>${escx(p.name)}</b><small>${p.active===false?'퇴사':'근무중'} · ${p.access_role==='field'?'현장관리':'일반근로자'} · ${escx(p.employment_type||'미지정')}</small></div><div class="position">${escx(p.job_title||'일반근로자')}${p.duties?.length?'<small class="sa415-duty-label">('+escx(window.enlDutyNames(p.duties).join(', '))+')</small>':''}</div><div class="phone">${escx(window.enlPersonnelUI.formatPhone(p.phone)||'전화번호 미등록')}<span class="${!p.email?'email-missing':'email-on'}">${escx(!p.email?'이메일 미등록':p.email)}</span></div><div class="sa415-row-actions"><button type="button" data-sa415-person="${escx(p.personnel_id)}" data-reset-position="${p.active!==false&&p.access_role==='field'?escx(p.job_title):''}">정보 수정</button></div></div>`).join('')||'<div class="sa415-empty">등록된 근무자가 없습니다.</div>'}</div><div class="sa415-page">${Array.from({length:pages},(_,i)=>i+1).slice(Math.max(0,state.page-3),Math.max(0,state.page-3)+5).map(p=>`<button type="button" data-sa415-person-page="${p}" class="${p===state.page?'on':''}">${p}</button>`).join('')}</div>${editorHtml(selected,creating)}`;

    const search=()=>{state.query=document.getElementById('sa415PersonSearch').value;state.page=1;state.selectedId='';renderPeople(site,u);};
    document.getElementById('sa415PersonSearchBtn').onclick=search;
    document.getElementById('sa415PersonSearch').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();search();}};

    box.querySelectorAll('[data-sa415-person]').forEach(button=>{
      button.onclick=()=>{
        state.selectedId=button.dataset.sa415Person;
        renderPeople(site,u);
        setTimeout(()=>document.getElementById('sa415PersonForm')?.scrollIntoView({block:'nearest',behavior:'smooth'}),0);
      };
    });
    box.querySelectorAll('[data-sa415-person-page]').forEach(button=>{
      button.onclick=()=>{state.page=Number(button.dataset.sa415PersonPage);state.selectedId='';renderPeople(site,u);};
    });

    }
    const form=box.querySelector('#sa415PersonForm');
    if(!form)return;
    window.enlPersonnelUI.bindPhone(form.querySelector('#sa415PersonPhone'));
    const duties=window.enlDutyEditor?.(form,'site',selected.personnel_id);
    const positionSelect=document.getElementById('sa415PersonPosition');
    const passwordBox=document.getElementById('sa415PasswordBox');
    const syncPasswordBox=()=>{
      const manager=FIELD_TITLES.includes(positionSelect.value);
      const password=form.querySelector('#sa415PersonPassword');
      let hint=form.querySelector('[data-pin-note]');
      if(!hint){
        hint=document.createElement('p');hint.dataset.pinNote='';
        hint.textContent='휴대폰 번호를 입력하면 끝 4자리가 초기 비밀번호로 설정됩니다. 번호가 없으면 자동 설정되지 않습니다.';
        passwordBox.after(hint);
      }
      hint.hidden=manager||!creating;
      passwordBox.style.display=manager?'block':'none';
      password.disabled=!manager;password.required=manager&&creating;
      if(!manager)password.value='';
      if(creating)form.querySelector('[type=submit]').textContent=manager?'관리자 등록':'일반근로자 등록';
    };
    positionSelect.onchange=syncPasswordBox;
    syncPasswordBox();
    document.getElementById('sa415PersonCancel').onclick=()=>{state.selectedId='';if(registration)closeModal();else renderPeople(site,u);};
    form.onsubmit=async ev=>{
      ev.preventDefault();
      const name=value('sa415PersonName');
      const position=value('sa415PersonPosition');
      const phone=value('sa415PersonPhone'),employmentType=value('sa415Employment');
      const email=value('sa415PersonEmail');
      const pushEnabled=value('sa415PersonPush')!=='0';
      const emailEnabled=selected?.email_enabled!==false;
      const active=value('sa415PersonActive')!=='0';
      const accessRole=FIELD_TITLES.includes(position)?'field':'worker';
      const rawPassword=document.getElementById('sa415PersonPassword')?.value||'';
      const submit=form.querySelector('button[type="submit"]');if(submit.disabled)return;
      if(!creating&&selected.active!==false&&!active&&!window.enlPersonnelUI.confirmRetire(selected.name,selected.access_role==='field'))return;
      const samePost=selected.active!==false&&selected.access_role==='field'&&selected.job_title===position;
      const holders=active&&accessRole==='field'&&!samePost?all.filter(x=>x.personnel_id!==selected.personnel_id&&x.active!==false&&x.access_role==='field'&&x.job_title===position):[];
      if(holders.length>1)return alert('같은 직책의 담당자가 여러 명입니다. 먼저 기존 담당자를 확인해 주세요.');
      const holder=holders[0];
      if(holder&&!confirm(holder.name+'님의 '+position+' 권한이 일반근로자로 변경됩니다. 새 관리자를 등록할까요?'))return;
      submit.disabled=true;
      try{
        const passwordHash=rawPassword?await sha256(rawPassword):'';
        await authApi({action:'personnel_upsert',actor:actor(u),siteId:site.site_id,person:{...duties?.(),expectedHolder:String(holder?.personnel_id||''),...(creating?{}:{personnelId:selected.personnel_id,expectedUpdatedAt:selected.updated_at??null}),siteId:site.site_id,name,jobTitle:position,accessRole,phone,employmentType,email,pushEnabled,emailEnabled,active,passwordHash}});
        state.selectedId='';if(creating){state.page=1;state.query='';}
        if(registration){
          box.refreshRoster?.();
          if(box.isConnected){closeModal();alert(creating?'근무자를 등록했습니다.':'근무자 정보가 저장되었습니다.');}
          return;
        }
        await loadSites(u);
        refreshContactFields(site.site_id);
        await loadPeople(site,u);
        alert('근무자 정보가 저장되었습니다.');
      }catch(err){
        submit.disabled=false;
        const message=err?.message;
        if(message==='person_changed'){box.refreshRoster?.();alert('근무자 정보가 변경되었습니다. 수정 창을 닫고 최신 명단을 확인해 주세요.');}
        else if(message==='holder_changed')alert('담당자가 변경되었습니다. 사업장을 다시 열어 확인해 주세요.');
        else if(['duplicate_personnel','manager_name_conflict'].includes(message))alert('같은 이름이 이미 등록되어 있습니다. 기존 인원의 정보 수정을 확인해 주세요.');
        else if(message==='pending_assignment')alert('공동 명단에서 정보 수정을 눌러 소속을 확정해 주세요.');
        else if(message==='manager_phone_required')alert('현장관리 직책은 전화번호를 등록하거나 새 비밀번호를 입력해 주세요.');
        else if(message==='invalid_position')alert('현장관리 직책을 다시 선택해 주세요.');
        else alert('근무자 정보를 저장하지 못했습니다.');
      }
    };
  }

  async function loadPeople(site,u){
    const box=document.getElementById('sa415People');
    if(!box)return;
    try{
      const result=await authApi({action:'personnel_pull',actor:actor(u),siteId:site.site_id});
      if(!box.isConnected||currentUser()?.id!==u.id)return;
      const state=stateFor(site.site_id);
      state.list=Array.isArray(result?.personnel)?result.personnel:[];
      renderPeople(site,u);
    }catch(err){box.innerHTML='<div class="sa415-empty">근무자 명단을 불러오지 못했습니다.</div>';}
  }

  async function renderHq(root,u){
    root.innerHTML=`<div class="sa415"><section class="panel"><div class="sa415-head"><div><div class="ey">HQ ACCOUNTS</div><h2>본사 사용자</h2><p>안전관리자, 본사실무자, 경영진 계정과 비밀번호를 관리합니다.</p></div>${tabsHtml()}</div></section><section class="panel"><div id="enl437Host"><div class="sa415-empty">경영진 앱·알림 상태를 확인하는 중입니다.</div></div><div class="sa415-tools"><div></div></div><div id="sa415HqList" class="sa415-hq"><div class="sa415-empty">본사 사용자를 불러오는 중입니다.</div></div></section></div>`;
    bindTabs(root,u);
    try{
      const box=root.querySelector('#sa415HqList');
      if(!await window.enlSyncHqUsers(u,box))throw Error('hq_list');
    }catch(err){const box=root.querySelector('#sa415HqList');if(!box?.isConnected)return;box.innerHTML='<div class="sa415-empty">본사 사용자를 불러오지 못했습니다.</div>';setTimeout(()=>window.enlRenderHqNotificationStatus?.(true),0);}
  }

  function directory(root,u){
    root.innerHTML='<section class="panel"><h2>직무 담당자</h2>'+tabsHtml()+'</section>';bindTabs(root,u);return window.enlPlatformDirectory(root);
  }
  async function renderAdmin(root,u){
    installCss();
    if(roleNorm(u?.role)!=='safety'){
      root.innerHTML='<div class="panel permission-empty"><h2>안전관리자 전용 메뉴입니다.</h2></div>';
      return;
    }
    if(activeTab==='directory')return directory(root,u);
    if(activeTab==='hq')return renderHq(root,u);
    root.innerHTML='<div class="panel"><div class="sa415-empty">현장정보를 불러오는 중입니다.</div></div>';
    try{await loadSites(u);if(root.isConnected)renderSites(root,u);}
    catch(err){root.innerHTML='<div class="panel"><div class="sa415-empty">현장정보를 불러오지 못했습니다.</div></div>';}
  }

  // All entry points, including a restored session, pass the same service gate.
  window.enlRenderSystemAdmin=(root,u,refresh=false)=>{
    if(!refresh&&root.firstElementChild?.classList.contains('system-admin'))return root.firstElementChild.ready;
    const page=document.createElement('section');page.className='system-admin';
    root.replaceChildren(page);
    page.innerHTML='<header class="panel"><div class="ey">공통 업무지원 서비스</div><h1>시스템 관리</h1><p>모든 업무기능에서 함께 사용하는 사용자, 사업장, 권한을 관리합니다.</p></header><div data-admin-content role="region" aria-label="공통 설정"></div>';
    const content=page.lastElementChild;
    content.textContent='접근 권한을 확인하는 중입니다.';
    page.ready=(async()=>{
      try{
        if(u?.role!=='safety')throw Error('forbidden');
        await siteApi({action:'platform_enter',key:'system',actor:actor(u)});
        if(!page.isConnected||currentUser()?.id!==u.id)return;
        const tab=window.enlTakeUpdateLocation?.(u,'system-admin')?.tab;
        if(['sites','hq','directory'].includes(tab))activeTab=tab;
        await renderAdmin(content,u);
        if(page.isConnected)return content;
      }catch{if(page.isConnected)content.textContent='시스템 관리에 진입할 수 없습니다. 통합 메인에서 접근 설정과 연결 상태를 확인해 주세요.';}
    })();
    return page.ready;
  };

  window.enlOpenHistorySetting=async(row,live)=>{
    const u=currentUser();if(roleNorm(u?.role)!=='safety'||!live())return;
    const showRecord=()=>openModal('<div class="modal-head"><h2>설정 변경 기록</h2><button data-close>닫기</button></div><p>'+escx(row.sentence)+'</p><p>현재 설정 목록에는 해당 항목이 없습니다.</p>');
    if(row.kind==='personnel_delete'||row.kind==='site_delete')return showRecord();
    if(row.kind.startsWith('hq_')){
      const users=await window.enlSyncHqUsers?.(u);if(!live())return;
      const target=users?.find(x=>String(x.id)===String(row.incident_id));
      if(target){activeTab='hq';const content=await window.enlOpenSystemAdmin(u);if(content?.isConnected)return window.openUserModal(target,u);return;}
    }else{
      await loadSites(u);if(!live())return;
      const site=sites.find(s=>String(s.site_id)===row.site_id);
      if(site){
        stateFor(site.site_id).selectedId=row.kind.startsWith('personnel_')?row.incident_id:'';
        activeTab='sites';const content=await window.enlOpenSystemAdmin(u);if(content?.isConnected)return openSite(site,u,content);return;
      }
    }
    showRecord();
  };
  window.renderMore=(root,u)=>window.enlOpenSystemAdmin(u);
  window.enlRenderSiteAdmin411=renderAdmin;
  window.ENL_SITE_ADMIN_VERSION=VERSION;
})();
