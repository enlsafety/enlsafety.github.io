/* E&L Accident Report App v4.3.4 - personnel integrity, permissions and stable HQ UI */
(function(){
  'use strict';

  const VERSION='4.7.2-personnel-proof1';
  const PERSONNEL_API='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-personnel-v434';
  const CLIENT='incident-report-v2';
  const FIELD_TITLES=['현장소장','파트장','서무'];
  const HQ_ROLES=['hq_worker','safety','manager','executive','final'];
  const baseAuthApi=window.enlAuthApi;
  const baseIncidentApi=window.enlIncidentApi;
  const text=v=>String(v??'').trim();
  const roleNorm=v=>String(v||'')==='final'?'manager':String(v||'');
  const ex=v=>typeof esc==='function'?esc(v):String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const actor=u=>{try{return window.enlCurrentActor?.()||{id:u?.id||u?.personnelId||u?.username||'',name:u?.name||'',role:roleNorm(u?.role),position:u?.position||u?.jobTitle||'',siteId:u?.siteId||''}}catch(e){return null}};
  const isFieldManager=u=>!!u&&u.role==='field'&&FIELD_TITLES.includes(text(u.position||u.jobTitle));
  const ownManager=(u,p,siteId)=>isFieldManager(u)&&!!u.id&&siteId===u.siteId&&p?.site_id===siteId&&
    p.active===true&&p.access_role==='field'&&FIELD_TITLES.includes(p.job_title)&&String(p.personnel_id)===String(u.id);
  const hqRequests=new Map();

  async function callPersonnel(body,timeout=15000){
    const ctl=typeof AbortController!=='undefined'?new AbortController():null;
    const timer=ctl?setTimeout(()=>ctl.abort(),timeout):null;
    try{
      const payload=typeof window.enlAuthWithActorProof==='function'?window.enlAuthWithActorProof(body||{}):(body||{});
      const r=await fetch(PERSONNEL_API,{method:'POST',headers:{'Content-Type':'application/json','X-ENL-App':CLIENT},body:JSON.stringify(payload),signal:ctl?.signal,cache:'no-store'});
      const j=await r.json().catch(()=>({}));
      if(!r.ok||j?.ok===false){const e=new Error(j?.message||`http_${r.status}`);e.status=r.status;throw e}
      return j;
    }finally{if(timer)clearTimeout(timer)}
  }

  function updateSiteCardCount(siteId,counts){
    if(!siteId||!counts)return;
    document.querySelectorAll('.sa415-site[data-sa415-site]').forEach(card=>{
      if(String(card.dataset.sa415Site)!==String(siteId))return;
      const p=[...card.querySelectorAll('p')].find(x=>text(x.textContent).startsWith('등록 근무자'));
      if(p)p.textContent=`등록 근무자 ${Number(counts.activeTotal||0)}명`;
    });
  }
  function personnelChanged(body,res){
    const siteId=String(res?.siteId||res?.person?.site_id||body?.siteId||body?.person?.siteId||'');
    updateSiteCardCount(siteId,res?.counts);
    try{window.dispatchEvent(new CustomEvent('enl-personnel-changed',{detail:{siteId,counts:res?.counts||null,action:body?.action||''}}))}catch(e){}
  }

  window.enlAuthApi=async function(body,timeout){
    const action=text(body?.action);
    if(['personnel_import','personnel_pull','personnel_upsert','personnel_retire','personnel_delete'].includes(action)){
      const res=await callPersonnel(body,timeout||15000);
      if(action!=='personnel_pull'&&(action!=='personnel_import'||body.mode==='apply'))personnelChanged(body,res);
      return res;
    }
    if(typeof baseAuthApi==='function')return baseAuthApi(body,timeout);
    throw new Error('auth_api_not_ready');
  };

  window.enlIncidentApi=async function(body,timeout){
    if(typeof baseIncidentApi!=='function')throw new Error('incident_api_not_ready');
    const res=await baseIncidentApi(body,timeout);
    if(text(body?.action)==='site_list'&&Array.isArray(res?.sites)){
      res.sites=res.sites.map(s=>{const general=Number(s.worker_login_count||0),field=Number(s.field_login_count||0);return {...s,general_worker_count:general,registered_count:general+field,worker_login_count:general+field}});
    }
    return res;
  };

  function ensureCss(){
    if(document.getElementById('personnel434Css'))return;
    const s=document.createElement('style');s.id='personnel434Css';s.textContent=`
      .pm434{display:grid;gap:12px}.pm434-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap}.pm434-head h2{margin:2px 0 5px;color:#173b66}.pm434-head p{margin:0;color:#6d8192}.pm434-back{min-height:42px;border:1px solid #bfd0dc;border-radius:9px;background:#fff;color:#315873;padding:0 12px;font-weight:900}
      .pm434-counts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.pm434-counts>div{padding:11px;border:1px solid #d8e4ec;border-radius:11px;background:#fff}.pm434-counts span{display:block;font-size:10px;color:#74889a}.pm434-counts b{display:block;margin-top:4px;color:#214a69;font-size:20px}
      .pm434-form{display:grid;gap:9px;padding:13px;border:1px solid #d7e4ed;border-radius:12px;background:#f9fcfe}.pm434-form h3{margin:0;color:#174d78}.pm434-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.pm434-form label{display:grid;gap:5px}.pm434-form label span{font-size:12px;font-weight:900;color:#48647b}.pm434-form input,.pm434-form select{width:100%;min-height:44px;border:1.4px solid #c4d4df;border-radius:9px;padding:0 10px;background:#fff;font:inherit}.pm434-actions{display:flex;gap:7px;flex-wrap:wrap}.pm434-actions button{min-height:42px;border:1px solid #bdcbd7;border-radius:9px;background:#fff;padding:0 13px;font-weight:900}.pm434-actions .primary{background:#173b66;color:#fff;border-color:#173b66}.pm434-actions .danger,.pm434-delete{background:#fff0f0!important;color:#9b3636!important;border-color:#dfb6b6!important}.pm434-note{font-size:11px;line-height:1.5;color:#6f8394}
      .pm434-list{display:grid;grid-template-columns:minmax(0,1fr);gap:7px}.pm434-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) 264px;gap:8px;align-items:center;padding:10px;border:1px solid #dce6ed;border-radius:10px;background:#fff}.pm434-row b{color:#254761}.pm434-row small{display:block;margin-top:3px;color:#75899a}.pm434-row .role{font-size:12px;font-weight:900;color:#275a7f}.pm434-row .phone{font-size:12px;color:#566f84}.pm434-row button,.pm434-delete{min-height:36px;border:1px solid #bdcbd7;border-radius:8px;background:#fff;padding:0 10px;font-weight:850}.pm434-readonly{font-size:11px;color:#8393a0;font-weight:800}.sa415-person .pm434-delete{margin-left:5px}
      #pm434Body{display:grid;gap:12px;min-width:0}
      .pm434-title,.pm434-filter{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .pm434-title{justify-content:space-between;margin-bottom:12px}
      .pm434-title h3{font-size:19px;color:#173b66;margin:0}
      .pm434-title p{font-size:13px;color:#46647e;margin:5px 0 0}
      .pm434-filter{max-width:100%}
      .pm434-filter input,.pm434-filter select{border:1px solid #a1bbcf;background:white;color:#244867;padding:8px 10px;min-height:42px;border-radius:8px;font-size:14px;min-width:0}
      .pm434-filter input{flex:1 1 170px;width:220px}
      .pm434-filter select{width:auto}
      .pm434-row{overflow-wrap:anywhere}
      .pm434-row .phone,.pm434-row .role,.pm434-row small{font-size:13px;line-height:1.55}
      .pm434-row small{color:#456482}
      .pm434-row.inactive{background:#f5f7f9}
      .pm434-row.inactive small:first-of-type,.pm434-row [data-retire]{color:#a12b36}
      .pm434-row .role small:first-of-type{color:#496781}
      .pm434-row [data-retire]{border-color:#edbfc4;background:#fff6f6}
      .pm434-row>*{min-width:0}
      .pm434-controls{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;gap:8px;min-height:40px}
      .pm434-controls [data-pk-issue]{grid-column:3;color:#165aa1;background:#edf6ff;white-space:normal;line-height:1.25}
      .pm434-controls span{grid-column:1/-1;text-align:center;color:#526d83;font-size:14px}
      .pm434-controls button{width:100%;min-width:0;min-height:40px;font-size:14px;padding-inline:4px}
      .pm434-controls [data-retire]{grid-column:2;grid-row:1}
      .pm434-controls [data-pm434-edit],.pm434-controls [data-pm434-hq-edit],.pm434-controls [data-go-site]{grid-column:1;grid-row:1;color:#154b78;background:#eff7ff;border-color:#a3c2dd}
      .pm434-controls.hq-tools{grid-template-columns:1.25fr 1fr}
      .pm434-controls [data-pm434-hq-pw]{background:#fff6f6;border-color:#edbfc4;color:#a12b36}
      .pm434-controls [data-go-site]{grid-column:1/-1}
      .pm434-row .employment{display:inline-block;font-weight:750;border-radius:6px;padding:2px 8px;background:#f0f3f6}
      .pm434-row .role .regular{color:#164f80;background:#e9f4ff}
      .pm434-row .role .daily{color:#8a440e;background:#fff0d8}
      .pm434-row button:hover{filter:brightness(.96)}
      [data-roster] [data-note]:not(:empty){padding:10px 0;font-size:14px;color:#305375}
      [data-roster][hidden]{display:none}
      #sa415BatchEmployment{min-height:42px;border-radius:8px;border:1px solid #b6cddd;padding:8px;margin:0 10px;width:auto}
      @media(max-width:820px){.pm434-row{grid-template-columns:repeat(2,minmax(0,1fr))}.pm434-row .pm434-controls{grid-column:1/-1;width:min(100%,264px)}.pm434-row .phone{grid-column:1/-1}}
      @media(max-width:680px){.pm434-grid{grid-template-columns:1fr}}
      @media(max-width:430px){.pm434-counts>div{padding:9px 6px}.pm434-counts b{font-size:17px}}
    `;document.head.appendChild(s);
  }

  function siteLabel(id){try{return siteById?.(id)?.name||window.ENL_SITE_DIRECTORY?.find(s=>String(s.id)===String(id))?.name||id||'소속 사업장'}catch(e){return id||'소속 사업장'}}
  const mounted=node=>node.isConnected||document.querySelector('.app-shell')?.enlWorkspaceFrame?.ownsRetainedNode?.(node);
  const employmentOptions=['상용직','일용직'];
  function employmentSelect(id,value){
    return '<label><span>고용형태</span><select id="'+id+'"><option value="">미지정</option>'+
      employmentOptions.map(v=>'<option'+(v===value?' selected':'')+'>'+v+'</option>').join('')+'</select></label>';
  }
  function formatPhone(value){
    const raw=text(value);
    if(!/^[\d\s().-]+$/.test(raw))return raw;
    const n=raw.replace(/\D/g,'');
    if(!n||!/^0|^1[568]/.test(n))return raw;
    if(/^1/.test(n))return n.length>8?raw:n.replace(/^(\d{4})(\d+)$/,'$1-$2');
    const prefix=n.startsWith('02')?2:n.startsWith('050')?4:3;
    if(n.length>prefix+8)return raw;
    const rest=n.slice(prefix);
    if(!rest)return n;
    const split=rest.length===8?4:3;
    return n.slice(0,prefix)+'-'+rest.slice(0,split)+(rest.length>split?'-'+rest.slice(split):'');
  }
  function bindPhone(el){
    el.type='tel';el.value=formatPhone(el.value);
    el.addEventListener('input',event=>{
      if(event.isComposing)return;
      const raw=el.value,formatted=formatPhone(raw);
      if(formatted===raw)return;
      const count=raw.slice(0,el.selectionStart).replace(/\D/g,'').length;
      let index=0,seen=0;
      while(index<formatted.length&&seen<count)if(/\d/.test(formatted[index++]))seen++;
      if(event.inputType==='deleteContentForward'&&formatted[index]==='-')index++;
      el.value=formatted;el.setSelectionRange(index,index);
    });
  }
  const confirmRetire=(name,manager=false)=>confirm(name+' 님을 퇴사 처리할까요?\n'+
    (manager?'현장관리자 로그인이 중지되고 해당 직책의 사업장 연락처가 해제됩니다.\n':'')+
    '기존 정보와 이력은 보존됩니다.');
  function assignShared(p,u,siteId,valid,reload){
    openModal(`<div class="modal-head"><h2>근무자 정보 수정</h2><button type="button" data-close>닫기</button></div>
      <form id="pm434Assign" class="pm434-form">
        <strong>${ex(p.name)} · ${ex(formatPhone(p.phone))}</strong>
        <p>용평·버치힐 공동 명단입니다. 실제 근무지를 선택하면 해당 사업장에 일반근로자로 등록됩니다.</p>
        <label>소속 사업장 *
          <select required name="destination"><option value="">소속 선택</option><option value="s24">용평</option><option value="s25">버치힐</option></select>
        </label>
        ${employmentSelect('pm434AssignEmployment',p.employment_type)}
        <p>소속 확정 후 해당 사업장에서만 조회됩니다. 초기 비밀번호는 휴대폰 끝 4자리입니다.</p>
        <div role="status"></div>
        <div class="pm434-actions"><button type="button" data-close>취소</button><button type="submit" class="primary">소속 확정</button></div>
      </form>`);
    const form=document.getElementById('pm434Assign');
    form.onsubmit=async event=>{
      event.preventDefault();
      const select=form.elements.destination,btn=form.querySelector('[type=submit]'),status=form.querySelector('[role=status]');
      if(!select.value||btn.disabled||!valid())return;
      const destination=select.value,label=select.selectedOptions[0].textContent;
      if(!confirm(p.name+' 님의 소속을 '+label+' 사업장으로 확정할까요?'))return;
      btn.disabled=true;select.disabled=true;
      const end=window.ENLProcessing?.begin();
      try{
        await window.enlAuthApi({action:'personnel_upsert',actor:actor(u),siteId,person:{siteId,pendingId:p.personnel_id,destination,
          name:p.name,phone:p.phone,employmentType:form.querySelector('#pm434AssignEmployment').value,jobTitle:'일반근로자',
          accessRole:'worker',expectedUpdatedAt:p.updated_at}});
        if(form.isConnected)closeModal();
        if(valid())await reload(p.name+' 님을 '+label+'에 배정했습니다.');
      }catch(e){
        btn.disabled=false;select.disabled=false;
        status.textContent=e.message==='person_changed'?'이미 배정되었거나 명부가 변경되었습니다. 닫고 명단을 다시 확인해 주세요.':
          e.message==='duplicate_personnel'?'기존 근무자와 정보가 겹칩니다. 안전관리자에게 확인해 주세요.':'소속 확정 결과를 확인하지 못했습니다. 명단을 새로 확인해 주세요.';
        if(valid())await reload();
      }finally{end?.()}
    };
  }
  const normalizeSearch=value=>text(value).toLowerCase().replace(/[\s-]/g,'');
  const matches=(p,key)=>[p.name,p.phone].some(v=>normalizeSearch(v).includes(key));
  function employmentBadge(value){
    const kind=value==='일용직'?'daily':value==='상용직'?'regular':'';
    return '<small class="employment '+kind+'">'+ex(value||'미지정')+'</small>';
  }
  const roles={safety:'안전관리자',executive:'경영진',manager:'본사실무자',hq_worker:'본사근로자',field:'현장관리자',worker:'현장근로자'};
  const roleOf=p=>roleNorm(p.access_role||p.role);
  const roleLabel=p=>roles[roleOf(p)]||'역할 미지정';
  function roleTools(){
    return '<label>역할<select data-role-filter><option value="">전체 역할</option>'+
      Object.entries(roles).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label>'+
      '<label>정렬<select data-sort><option value="">기본 순서</option><option value="role">역할순</option><option value="name">이름순</option></select></label>';
  }
  function byRole(root,people){
    const role=root.querySelector('[data-role-filter]')?.value,sort=root.querySelector('[data-sort]')?.value;
    const rows=people.filter(p=>!role||role===roleOf(p));
    if(sort)rows.sort((a,b)=>(sort==='role'?roleLabel(a).localeCompare(roleLabel(b),'ko'):0)||a.name.localeCompare(b.name,'ko'));
    return rows;
  }
  function bindRoles(root,draw){
    root.querySelectorAll('[data-role-filter],[data-sort]').forEach(e=>e.onchange=draw);
  }
  function filters(){
    return '<label>근무자 검색<input data-name-phone type="search" autocomplete="off" maxlength="80" placeholder="이름 또는 전화번호"></label>'+
      '<label data-emp-label>고용형태<select data-employment><option value="">전체</option><option>상용직</option><option>일용직</option><option>미지정</option></select></label>';
  }
  function roster(root,u,siteId,{edit,live,initial,onChange,tools}){
    let people=[],seq=0,saving=false;
    root.innerHTML='<div class="pm434-title"><div><h3>근무자 명단</h3><p data-total></p></div>'+
      '<div class="pm434-filter">'+(tools?'':filters()+roleTools())+
      '<select data-status aria-label="근무상태 필터"><option value="all">전체</option><option value="on">근무중</option><option value="off">퇴사</option></select></div></div>'+
      '<div role="status" data-note></div><div class="pm434-list"></div>';
    const q=s=>root.querySelector(s),list=q('.pm434-list'),search=(tools||root).querySelector('[data-name-phone]'),emp=(tools||root).querySelector('[data-employment]'),filter=q('[data-status]'),note=q('[data-note]');
    const valid=()=>mounted(root)&&live();
    function draw(){
      const key=normalizeSearch(search.value);
      const active=people.filter(p=>p.active!==false).length;
      q('[data-total]').textContent='전체 '+people.length+'명 · 근무중 '+active+'명 · 퇴사 '+(people.length-active)+'명';
      const rows=byRole(tools||root,people).filter(p=>(filter.value==='all'||(p.active===false?'off':'on')===filter.value)&&
        matches(p,key)&&(!emp.value||emp.value===(p.employment_type||'미지정')));
      if(key||emp.value||filter.value!=='all'||(tools||root).querySelector('[data-role-filter]')?.value)q('[data-total]').textContent+=' · 검색 결과 '+rows.length+'명';
      list.replaceChildren();
      for(const p of rows){
        const inactive=p.active===false,manager=p.access_role!=='worker'||FIELD_TITLES.includes(p.job_title);
        const self=ownManager(u,p,siteId);
        const canEdit=self||u.role==='safety'||(isFieldManager(u)&&!manager&&siteId===u.siteId);
        const row=document.createElement('div');
        row.className='pm434-row'+(inactive?' inactive':'');
        row.innerHTML='<div><b>'+ex(p.name)+(self?' (본인)':'')+'</b><small>'+(p.pending?'용평·버치힐 · 소속 미정':inactive?'퇴사':'근무중')+'</small></div>'+
          '<div class="role">'+ex(p.job_title||'일반근로자')+(manager&&u.role==='safety'&&siteId==='s15'?(p.site_id==='s16'?' · 700':' · 회원제'):'')+employmentBadge(p.employment_type)+'</div>'+
          '<div class="phone">'+ex(formatPhone(p.phone)||'전화번호 미등록')+'</div><div class="pm434-controls"></div>';
        const controls=row.lastElementChild;
        if(canEdit){
          const button=document.createElement('button');button.type='button';button.textContent='정보 수정';
          button.dataset.pm434Edit=p.personnel_id;
          button.onclick=()=>{if(valid()&&!saving){if(p.pending)assignShared(p,u,siteId,valid,reload);else edit(p)}};controls.append(button);
          if(!manager&&!inactive&&!p.pending&&window.enlPasskeys){
            const issue=document.createElement('button');issue.type='button';issue.dataset.pkIssue=p.personnel_id;
            issue.textContent='등록 코드';issue.setAttribute('aria-label',p.name+' 간편 로그인 등록 코드 발급');
            issue.onclick=()=>{if(valid()&&!saving)window.enlPasskeys.issue(u,p)};
            controls.append(issue);
          }
          if(!inactive&&!self&&!p.pending){
            const retire=document.createElement('button');retire.type='button';retire.textContent='퇴사 처리';
            retire.dataset.retire=p.personnel_id;
            retire.onclick=async()=>{
              if(saving||!valid()||!confirmRetire(p.name,manager))return;
              saving=true;retire.disabled=true;note.textContent='퇴사 처리 중입니다.';
              try{
                await window.enlAuthApi({action:'personnel_retire',actor:actor(u),siteId:p.site_id||siteId,personnelId:p.personnel_id,expectedUpdatedAt:p.updated_at??null});
                if(valid())await reload(p.name+' 님을 퇴사 처리했습니다.',p.personnel_id);
              }catch(e){
                if(valid()){
                  if(['person_changed','person_not_found'].includes(e.message))await reload('명단이 변경되어 다시 불러왔습니다. 상태를 확인해 주세요.');
                  else note.textContent='퇴사 처리 결과를 확인하지 못했습니다. 명단을 다시 확인해 주세요.';
                }
              }finally{saving=false;retire.disabled=false;}
            };
            controls.append(retire);
          }
        }else controls.innerHTML='<span>관리자 계정</span>';
        list.append(row);
      }
      if(!rows.length)list.textContent=people.length?'조건에 맞는 근무자가 없습니다.':'등록된 근무자가 없습니다.';
    }
    search.oninput=emp.onchange=filter.onchange=draw;bindRoles(tools||root,draw);
    async function reload(message='',retiredId){
      const token=++seq;
      people=[];list.replaceChildren();q('[data-total]').textContent='';
      note.textContent='명단을 불러오는 중입니다.';
      try{
        const r=await window.enlAuthApi({action:'personnel_pull',roster:true,siteId,actor:actor(u)});
        if(!valid()||token!==seq)return;
        if(!Array.isArray(r.personnel))throw Error('invalid_roster');
        people=r.personnel;note.textContent=message;draw();onChange?.(people,retiredId);
      }catch{
        if(!valid()||token!==seq)return;
        note.textContent=(message?message+' ':'')+'명단을 불러오지 못했습니다. ';
        const retry=document.createElement('button');retry.type='button';retry.textContent='다시 불러오기';
        retry.onclick=()=>reload(message,retiredId);note.append(retry);
      }
    }
    if(initial){people=initial;draw();}else reload();
    return reload;
  }
  window.enlPersonnelUI={filters,byRole,roleTools,bindRoles,roleLabel,employmentBadge,mounted,employmentSelect,bindPhone,formatPhone,confirmRetire,roster};

  function countsFrom(list){return {activeWorkers:list.filter(p=>p.active!==false&&p.access_role==='worker').length,activeField:list.filter(p=>p.active!==false&&p.access_role==='field').length,inactiveTotal:list.filter(p=>p.active===false).length}}

  async function renderFieldPersonnel(u,selectedId='',root=document.getElementById('view')){
    if(!isFieldManager(u))return;
    if(!root||!mounted(root))return;
    ensureCss();
    root.innerHTML=`<section class="pm434"><section class="panel"><div class="pm434-head"><div><div class="ey">SITE PERSONNEL</div><h2>근무자 관리</h2><p>${ex(['s15','s16'].includes(u.siteId)?'알펜시아':siteLabel(u.siteId))}의 일반근로자를 관리하고 본인 정보를 수정할 수 있습니다.</p></div><button type="button" class="pm434-back" id="pm434Back">← 현장 홈</button></div></section><div id="pm434Body"><section class="panel"><div class="empty compact">근무자 명단을 불러오는 중입니다.</div></section></div></section>`;
    const request=document.createElement('button');request.type='button';request.className='pm434-back';request.textContent='근로자 서명 요청';
    request.onclick=()=>window.enlRequestWorkerSignatures(u,u.siteId);
    root.querySelector('.pm434-head').after(request);
    root.querySelector('#pm434Back').onclick=()=>window.enlFieldHome?.(u);
    root.firstElementChild.registrationOwner=JSON.stringify([u.id,u.role,u.siteId||'']);
    const body=root.querySelector('#pm434Body');
    const stillOpen=()=>mounted(body)&&currentUser()?.id===u.id&&currentUser()?.siteId===u.siteId&&isFieldManager(currentUser());
    try{
      const r=await window.enlAuthApi({action:'personnel_pull',roster:true,actor:actor(u),siteId:u.siteId});
      const list=Array.isArray(r.personnel)?r.personnel:[],c=countsFrom(list),selected=list.find(p=>String(p.personnel_id)===String(selectedId)&&
        ((p.access_role==='worker'&&!FIELD_TITLES.includes(p.job_title))||ownManager(u,p,u.siteId)))||null;
      if(!stillOpen())return;
      const self=ownManager(u,selected,u.siteId);
      if(selectedId&&!selected)alert('명단이 변경되어 수정할 수 없습니다. 다시 선택해 주세요.');
      body.innerHTML=`<div class="pm434-counts"><div><span>일반근로자</span><b>${Number(c.activeWorkers||0)}명</b></div><div><span>현장관리자</span><b>${Number(c.activeField||0)}명</b></div><div><span>퇴사자</span><b>${Number(c.inactiveTotal||0)}명</b></div></div><section class="panel"><form id="pm434Form" class="pm434-form"><h3>${self?'본인 정보 수정':selected?'일반근로자 정보 수정':'일반근로자 등록'}</h3><div class="pm434-grid"><label><span>이름 *</span><input id="pm434Name" value="${ex(selected?.name||'')}" required></label><label><span>전화번호</span><input id="pm434Phone" inputmode="tel" value="${ex(selected?.phone||'')}" placeholder="010-0000-0000"></label>${employmentSelect('pm434Employment',selected?.employment_type)}${self?`<label><span>직책</span><input readonly value="${ex(selected.job_title)}"></label>`:selected?`<label><span>근무상태</span><select id="pm434Active"><option value="1" ${selected.active!==false?'selected':''}>근무중</option><option value="0" ${selected.active===false?'selected':''}>퇴사</option></select></label>`:''}</div><div class="pm434-note">${self?'본인의 이름·전화번호·고용형태만 수정할 수 있습니다. 직책 변경과 퇴사 처리는 안전관리자에게 요청해 주세요.':'신규 등록 시 휴대폰 끝 4자리가 초기 비밀번호가 됩니다. 휴대폰 번호가 없으면 자동 설정되지 않습니다. 본인 정보는 명단에서 수정하세요.'}</div><div class="pm434-actions">${selected?'<button type="button" id="pm434Cancel">수정 취소</button>':''}${selected&&!self?'<button type="button" class="danger" id="pm434Delete">잘못 등록한 근무자 삭제</button>':''}<button type="submit" class="primary">${selected?'정보 저장':'일반근로자 등록'}</button></div></form></section><section class="panel" data-roster></section>`;
      const form=body.querySelector('#pm434Form');
      bindPhone(form.querySelector('#pm434Phone'));
      if(selected&&form.isConnected)form.scrollIntoView({block:'nearest'});
      roster(body.querySelector('[data-roster]'),u,u.siteId,{
        live:stillOpen,initial:list,
        edit:p=>{
          if(form.querySelector('[data-worktab-edited]')&&!confirm('입력 중인 내용을 버리고 수정 화면을 열까요?'))return;
          renderFieldPersonnel(u,p.personnel_id,root);
        },
        onChange:(people,retiredId)=>{
          if(selected&&!self&&String(selected.personnel_id)===String(retiredId)){form.querySelector('#pm434Active').value='0';selected.active=false;selected.updated_at=people.find(p=>p.personnel_id===retiredId)?.updated_at;}
          const c=countsFrom(people);
          body.querySelectorAll('.pm434-counts b').forEach((el,i)=>el.textContent=[c.activeWorkers,c.activeField,c.inactiveTotal][i]+'명');
        }
      });
      root.querySelector('#pm434Cancel')?.addEventListener('click',()=>renderFieldPersonnel(u,'',root));
      root.querySelector('#pm434Form').onsubmit=async ev=>{
        ev.preventDefault();const name=text(root.querySelector('#pm434Name')?.value),phone=text(root.querySelector('#pm434Phone')?.value),active=selected&&!self?(root.querySelector('#pm434Active')?.value!=='0'):true;if(!name)return;
        if(selected&&selected.active!==false&&!active&&!confirmRetire(selected.name))return;
        const employmentType=form.querySelector('#pm434Employment').value;
        const submit=form.querySelector('[type=submit]');
        if(submit.disabled||!stillOpen())return;
        submit.disabled=true;
        try{
          const person={personnelId:selected?.personnel_id||'',siteId:selected?.site_id||(['s15','s16'].includes(u.siteId)?'s15':u.siteId),name,phone,employmentType,
            ...(selected?{expectedUpdatedAt:selected.updated_at??null}:{}),
            ...(self?{selfEdit:true}:{jobTitle:'일반근로자',accessRole:'worker',active})};
          const res=await window.enlAuthApi({action:'personnel_upsert',actor:actor(u),siteId:person.siteId,person});
          if(self&&ownManager(currentUser(),res.person,u.siteId)){
            currentUser().name=res.person.name;
            saveSession();
            document.querySelectorAll('#userChip b,#userMenu .who b').forEach(el=>el.textContent=res.person.name);
            const avatar=document.querySelector('#userChip .avatar');
            if(avatar)avatar.textContent=res.person.name.slice(0,2);
          }
          if(stillOpen())await renderFieldPersonnel(u,'',root);
          alert(self?'본인 정보가 저장되었습니다.':selected?'근무자 정보가 저장되었습니다.':'일반근로자가 등록되었습니다.');
        }
        catch(e){submit.disabled=false;const m=String(e?.message||'');if(m==='pending_assignment')alert('공동 명단에서 정보 수정을 눌러 소속을 확정해 주세요.');else if(m==='person_changed')alert('근무자 정보가 변경되었습니다. 명단을 다시 열어 확인해 주세요.');else if(m==='manager_name_conflict')alert('같은 이름의 현장소장·파트장·서무가 이미 등록되어 있습니다.');else if(m==='duplicate_personnel')alert('같은 이름의 근무자가 이미 등록되어 있습니다. 기존 근무자 정보를 수정해 주세요.');else alert('근무자 정보를 저장하지 못했습니다.')}
      };
      root.querySelector('#pm434Delete')?.addEventListener('click',async()=>{if(!selected||self||!confirm(`${selected.name} 근무자 정보를 완전히 삭제할까요?\n잘못 등록한 정보일 때만 삭제해 주세요.`))return;try{await window.enlAuthApi({action:'personnel_delete',actor:actor(u),personnelId:selected.personnel_id});if(stillOpen())await renderFieldPersonnel(u,'',root);alert('근무자 정보가 삭제되었습니다.')}catch(e){alert('근무자 정보를 삭제하지 못했습니다.')}});
    }catch(e){if(stillOpen())body.innerHTML='<section class="panel"><div class="empty">근무자 명단을 불러오지 못했습니다.</div></section>'}
  }
  window.enlCanRegisterPersonnel=u=>u?.role==='safety'||(isFieldManager(u)&&!!u.siteId);
  window.enlRenderPersonnelPage=u=>{
    if(currentView!=='personnel'||!window.enlCanRegisterPersonnel(u)||currentUser()?.id!==u.id)return;
    const root=document.getElementById('view');
    if(!root)return;
    // Background data refreshes must not reset the selected site or an in-progress form.
    const owner=JSON.stringify([u.id,u.role,u.siteId||'']);
    if(root.firstElementChild?.registrationOwner===owner)return;
    const pending=u.role==='safety'?window.enlAdminRegistration(root,u):renderFieldPersonnel(u);
    if(root.firstElementChild)root.firstElementChild.registrationOwner=owner;
    return pending;
  };

  function mergeHqBatch(serverUsers){
    if(!Array.isArray(data?.users))data.users=[];
    const old=new Map(data.users.filter(x=>HQ_ROLES.includes(String(x?.role||''))).map(x=>[String(x.id),x]));
    const keep=data.users.filter(x=>!HQ_ROLES.includes(String(x?.role||'')));
    const fresh=(serverUsers||[]).map(x=>{const prior=old.get(String(x.id))||{};return {...prior,id:x.id,username:x.name,name:x.name,role:roleNorm(x.role),department:x.department||'',position:x.position||'',email:x.email||'',pushEnabled:x.pushEnabled!==false,emailEnabled:x.emailEnabled!==false,siteId:null,active:x.active!==false,createdAt:x.createdAt||prior.createdAt||'',updatedAt:x.updatedAt||prior.updatedAt||''}});
    const before=JSON.stringify(data.users.map(x=>[x.id,x.name,x.role,x.department,x.position,x.active]));
    const next=[...keep,...fresh];const after=JSON.stringify(next.map(x=>[x.id,x.name,x.role,x.department,x.position,x.active]));
    if(before!==after){data.users=next;try{saveData()}catch(e){}}
  }
  function hqPositionRank(v){
    const p=text(v).replace(/\s+/g,'');
    if(!p)return 999;
    if(p.includes('대표이사'))return 120;
    if(p.includes('부사장'))return 100;
    if(p.includes('사장'))return 110;
    if(p.includes('전무'))return 90;
    if(p.includes('상무'))return 80;
    if(p.includes('이사'))return 70;
    if(p.includes('부장'))return 60;
    if(p.includes('차장'))return 50;
    if(p.includes('과장'))return 40;
    if(p.includes('대리'))return 30;
    if(p.includes('계장'))return 25;
    if(p.includes('주임'))return 20;
    if(p.includes('사원'))return 10;
    return 65;
  }
  function sortHqUsers(list){
    return [...(list||[])].sort((a,b)=>
      Number(a?.active===false)-Number(b?.active===false) ||
      hqPositionRank(a?.position)-hqPositionRank(b?.position) ||
      text(a?.position).localeCompare(text(b?.position),'ko') ||
      text(a?.name).localeCompare(text(b?.name),'ko')
    );
  }
  function renderHqListDom(serverUsers,target){
    const box=target||document.getElementById('registrationHqList')||document.getElementById('sa415HqList');
    if(!box||!mounted(box))return;
    const users=sortHqUsers((serverUsers||[]).filter(x=>HQ_ROLES.includes(String(x.role||''))));
    const registration=box.id==='registrationHqList';
    const search=registration&&box.closest('.registration-page')?.querySelector('[data-name-phone]');
    function draw(){
      const shown=search?byRole(box.closest(".registration-page"),users).filter(x=>matches(x,normalizeSearch(search.value))):users;
      const total=box.parentNode.querySelector('[data-total]');
      if(total)total.textContent='전체 '+users.length+'명'+(search?.value||shown.length!==users.length?' · 검색 결과 '+shown.length+'명':'');
      box.innerHTML=shown.map(x=>`<div class="${registration?'pm434-row':'sa415-hq-row'}${x.active===false?' inactive':''}"><div><b>${ex(x.name)} ${x.active===false?'(비활성)':''}</b><small>${ex(x.department||'소속 미등록')} · ${ex(x.position||'직급 미등록')}</small></div><div><span class="sa415-role">${ex(roleLabel(x))}</span></div><div class="phone">${registration?ex(formatPhone(x.phone)||'전화번호 미등록'):''}<small>${ex(x.email||'이메일 미등록')}</small></div><div class="${registration?'pm434-controls hq-tools':'sa415-hq-actions'}"><button type="button" data-pm434-hq-edit="${ex(x.id)}">정보·권한 수정</button><button type="button" data-pm434-hq-pw="${ex(x.id)}">비밀번호</button></div></div>`).join('')||'<div class="sa415-empty">조건에 맞는 본사 사용자가 없습니다.</div>';
      box.querySelectorAll('[data-pm434-hq-edit]').forEach(b=>b.onclick=()=>window.openUserModal?.(users.find(x=>String(x.id)===String(b.dataset.pm434HqEdit)),currentUser?.()));
      box.querySelectorAll('[data-pm434-hq-pw]').forEach(b=>b.onclick=()=>window.openAdminPasswordReset?.(users.find(x=>String(x.id)===String(b.dataset.pm434HqPw)),currentUser?.()));
    }
    if(search){search.oninput=draw;bindRoles(box.closest('.registration-page'),draw)}
    draw();
    if(box.id==='sa415HqList')setTimeout(()=>window.enlRenderHqNotificationStatus?.(true),0);
  }
  window.enlSyncHqUsers=async function(u=currentUser?.(),target){
    if(roleNorm(u?.role)!=='safety')return null;
    const key=String(u.id);
    if(!hqRequests.has(key))hqRequests.set(key,baseAuthApi({action:'hq_list',actor:actor(u),roster:true},15000).finally(()=>hqRequests.delete(key)));
    try{
      const r=await hqRequests.get(key);
      if(!Array.isArray(r?.users)||currentUser()?.id!==u.id||currentUser()?.role!=='safety')return null;
      mergeHqBatch(r.users);
      renderHqListDom(r.users,target);
      return r.users;
    }catch(e){console.warn('[personnel-v434] HQ sync skipped',e);return null}
  };

  function augmentSafetyDelete(){
    const u=currentUser?.();if(roleNorm(u?.role)!=='safety')return;
    document.querySelectorAll('.sa415-person').forEach(row=>{
      if(row.querySelector('.pm434-delete'))return;const edit=row.querySelector('[data-sa415-person]');if(!edit)return;
      const b=document.createElement('button');b.type='button';b.className='pm434-delete';b.textContent='삭제';b.onclick=async ev=>{ev.preventDefault();ev.stopPropagation();const id=edit.dataset.sa415Person,name=text(row.querySelector('b')?.textContent);if(!confirm(`${name||'이 근무자'} 정보를 완전히 삭제할까요?\n잘못 등록한 정보일 때만 삭제해 주세요.`))return;try{const r=await window.enlAuthApi({action:'personnel_delete',actor:actor(u),personnelId:id});closeModal?.();if(currentView==='system-admin')await window.enlRenderSystemAdmin(document.getElementById('view'),u,true);else window.renderShell?.(u);alert('근무자 정보가 삭제되었습니다.')}catch(e){alert('근무자 정보를 삭제하지 못했습니다.')}};edit.insertAdjacentElement('afterend',b);
    });
  }

  const observer=new MutationObserver(()=>{augmentSafetyDelete()});observer.observe(document.body,{childList:true,subtree:true});
  window.addEventListener('enl-personnel-changed',e=>updateSiteCardCount(e.detail?.siteId,e.detail?.counts));
  ensureCss();augmentSafetyDelete();
  window.ENL_PERSONNEL_MANAGEMENT_VERSION=VERSION;
})();
