(()=>{
 'use strict';
 const kinds={tbm:'TBM',education:'교육',risk:'위험성평가',opinion:'종사자의견청취'};
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const time=value=>new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'});
 const api=(u,action,params={})=>window.enlAuthApi({action,actor:window.enlCurrentActor(u),...params});
 const current=u=>{const a=window.enlCurrentActor();return a?.role===u.role&&a.id===u.id&&a.siteId===(u.siteId||'')};
 const details=r=>`<p class="ws-meta">${esc(r.author_name)} 요청 · ${time(r.created_at)}</p><div class="ws-text">${esc(r.content)}</div>`;
 function header(r,badge){
  return `<summary><span class="ws-tag">${kinds[r.category]}</span><strong>${esc(r.title)}</strong><span class="ws-state">${badge}</span></summary>`;
 }
 // Share the home artwork and navigation glyphs without mounting management routes.
 const pictures={tbm:'tbm',education:'training',risk:'risk',opinion:'voice'};
 const icon=id=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><use href="assets/sidebar-outline-r188.svg#${id}"/></svg>`;
 const glyph=path=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
 const glass=glyph('M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 16l6 6');
 const arrow=glyph('M6 9l6 6 6-6');
 const grid=glyph('M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h6v6h-6z');
 const labels={...kinds,education:'안전보건교육',opinion:'종사자의견청취'};
 const categories=(hq,items)=>Object.entries(items).filter(([id])=>!hq||['education','risk'].includes(id));
 const menu=hq=>`<div class="hub-logo"><img class="hub-wordmark" src="assets/brand/enl-official.png" width="834" height="415" alt="이앤엘 Eighteen &amp; Life"></div>
  <nav aria-label="근로자 메뉴"><button data-home>${icon('home')}홈</button>
   <h2>업무별 서명</h2>
   ${categories(hq,labels).map(([id,title])=>`<button data-nav="${id}">${icon(pictures[id])}${title}</button>`).join('')}
  </nav>`;
 const requestTime=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'2-digit',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
 function requestRow(r){
  return `<summary><span class="wp-type">${kinds[r.category]}</span>
   <span class="wp-subject"><strong>${esc(r.title)}</strong><small>${esc(r.author_name)} 요청 · ${requestTime.format(new Date(r.created_at))}</small></span>
   <span class="wp-open">${r.signed_at?'서명 완료':'내용 보기'}</span>${arrow}</summary>
   <div class="ws-text">${esc(r.content)}</div>`;
 }
 window.enlRenderWorker=(app,u,logout)=>{
  if(!current(u))return;
  if(app.firstElementChild?.id==='workerPortal'&&app.firstElementChild.owner===u.id)return app.firstElementChild;
  document.querySelector('#enl418Overlay')?.remove();
  const root=document.createElement('main');root.id='workerPortal';root.className='ws';root.owner=u.id;
  const hq=String(u.id).startsWith('hq:'),nav=menu(hq),roleLabel=hq?'본사근로자':'일반근로자';
  root.innerHTML=`<aside class="wp-rail">${nav}</aside>
   <dialog class="wp-drawer" aria-label="근로자 메뉴"><button data-close-nav aria-label="메뉴 닫기">${glyph('M5 5l14 14M19 5L5 19')}</button>${nav}</dialog>
   <header class="wp-head">
    <button data-menu aria-label="메뉴 열기">${glyph('M4 5h16M4 12h16M4 19h16')}</button>
    <div class="wp-brand"><span><img class="enl-system-mark" src="assets/brand/enl-name.webp" width="1860" height="688" alt="" aria-hidden="true"></span>
     <div>이앤엘 <span>안전보건관리 통합시스템</span></div><small>${esc(u.name)}님, 환영합니다.</small>
    </div>
    <button data-search aria-label="내 서명 문서 검색" aria-expanded="false">${glass}</button>
    <label class="wp-search">${glass}<input type="search" aria-label="내 서명 문서 검색" placeholder="제목, 요청자 검색" maxlength="120"></label>
    <div class="wp-profile">
     <button data-account aria-expanded="false" aria-label="내 계정"><span class="wp-avatar"></span>
      <span><b>${esc(u.name)}</b><small data-name>${roleLabel}</small></span>${arrow}</button>
     <div class="wp-pop" hidden><b>${esc(u.name)}</b><small data-site></small>
      <button data-pk>간편 로그인 등록</button><button data-password>비밀번호 변경</button><button id="logoutBtn">로그아웃</button></div>
    </div>
   </header>
   <div class="wp-tabs">
    <button data-pending>${icon('approvals')}서명 대기 <b></b></button>
    <button data-signed>${icon('incident-closed')}서명 완료 <b></b></button>
    <button data-refresh aria-label="새로고침">${glyph('M20 11a8 8 0 1 0-1 5M20 4v7h-7')}<span>새로고침</span></button>
   </div>
   <div class="wp-page">
    <div class="wp-banner hub-banner-slide hub-slide-original" aria-hidden="true">
     <div class="hub-hero-image"></div>
     <div class="hub-original-slogan"><img class="hub-slogan-name" src="assets/brand/enl-name.webp" width="1860" height="688" alt="이앤엘"><div><span>안전이 일상이 되는</span><strong>안전보건관리 통합시스템</strong></div></div>
    </div>
    <div class="wp-title"><h1>${grid}내 서명함</h1><span data-location></span></div>
    <div class="wp-cards">
     ${categories(hq,labels).map(([id,title])=>`<button data-category="${id}" data-kind="${id}">
      <strong>${title}</strong><span></span><i aria-hidden="true"></i></button>`).join('')}
    </div>
    <section class="wp-inbox" aria-labelledby="workerListTitle">
     <div class="wp-caption"><h2 id="workerListTitle"></h2><button data-category="">전체 보기</button></div>
     <p role="status"></p><div data-list></div>
    </section>
    ${window.enlDeviceAuth.active()?.policy?.initial?`<div id="workerInitial">${glyph('M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3')}<span>초기 비밀번호를 사용 중입니다.</span><button data-change>비밀번호 변경</button></div>`:''}
   </div>`;
  app.replaceChildren(root);
  window.enlSafetyBriefs?.mount(root.querySelector('.wp-page'),u,icon('notices'),true);
  const q=s=>root.querySelector(s),live=()=>root.isConnected&&current(u);
  const drawer=q('.wp-drawer'),account=q('[data-account]'),pop=q('.wp-pop'),search=q('input[type=search]'),find=q('[data-search]');
  function profile(open){pop.hidden=!open;account.setAttribute('aria-expanded',String(open))}
  function searchBox(open){
   q('.wp-search').classList.toggle('wp-visible',open);find.setAttribute('aria-expanded',String(open));
   if(open)search.focus();
   else if(search.value){search.value='';paint()}
  }
  q('[data-menu]').onclick=()=>drawer.showModal();
  q('[data-close-nav]').onclick=()=>drawer.close();
  drawer.onclick=e=>{if(e.clientX>drawer.getBoundingClientRect().right)drawer.close()};
  find.onclick=()=>searchBox(find.getAttribute('aria-expanded')!=='true');
  account.onclick=()=>profile(pop.hidden);
  root.addEventListener('click',e=>{if(!e.target.closest('.wp-profile'))profile(false)});
  root.addEventListener('focusin',e=>{if(!e.target.closest('.wp-profile'))profile(false)});
  root.addEventListener('keydown',e=>{
   if(e.key!=='Escape'||drawer.open)return;
   if(!pop.hidden){profile(false);account.focus()}
   else if(find.getAttribute('aria-expanded')==='true'){searchBox(false);find.focus()}
  });
  q('#logoutBtn').onclick=logout;
  if(hq)q('[data-pk]').remove();else q('[data-pk]').onclick=()=>{profile(false);window.enlPasskeys.manage(u,()=>refresh.onclick())};
  q('[data-password]').onclick=()=>{profile(false);window.enlOpenSelfPasswordChange420('manual')};
  if(q('[data-change]'))q('[data-change]').onclick=q('[data-password]').onclick;
  let category='',signed=false,rows=[],person=null,loading=false;
  const list=q('[data-list]'),note=q('[role=status]'),refresh=q('[data-refresh]');
  function select(id){
   if(drawer.open)drawer.close();
   category=id;paint();
  }
  root.querySelectorAll('[data-home]').forEach(b=>b.onclick=()=>{searchBox(false);signed=false;select('');root.scrollTop=0});
  root.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>select(b.dataset.nav));
  root.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>{
   const id=b.dataset.category;
   if(!id)search.value='';
   select(category===id?'':id);
  });
  q('[data-pending]').onclick=()=>{signed=false;paint()};
  q('[data-signed]').onclick=()=>{signed=true;paint()};
  search.oninput=()=>paint();
  list.addEventListener('toggle',event=>{
   const box=event.target;
   if(box.open&&box.getBoundingClientRect().bottom>root.getBoundingClientRect().bottom)
    box.scrollIntoView({block:'start'});
  },true);
  function paint(){
   if(!live())return;
   const term=search.value.trim().toLowerCase();
   const matches=rows.filter(r=>!term||(r.title+' '+r.author_name).toLowerCase().includes(term));
   const items=matches.filter(r=>!category||r.category===category);
   const visible=items.filter(r=>!!r.signed_at===signed);
   if(signed)visible.sort((a,b)=>Date.parse(b.signed_at)-Date.parse(a.signed_at));
   root.querySelectorAll('[data-home],[data-nav],[data-category]').forEach(b=>{
    const id=b.dataset.category||b.dataset.nav||'';
    b.setAttribute('aria-pressed',String(category===id));
    if(!b.dataset.category)return;
    const n=matches.filter(r=>r.category===id&&!!r.signed_at===signed).length;
    b.querySelector('span').textContent=person?(signed?'완료 ':'대기 ')+n+'건':'확인 중';
    b.classList.toggle('wp-due',!!n&&!signed);
   });
   for(const done of [false,true]){
    const b=q(done?'[data-signed]':'[data-pending]');
    b.setAttribute('aria-pressed',String(done===signed));
    b.querySelector('b').textContent=person?items.filter(r=>!!r.signed_at===done).length+'건':'';
   }
   q('#workerListTitle').innerHTML=icon(signed?'incident-closed':'approvals')+(category?labels[category]+' · ':'')+(signed?'서명 완료':'서명 대기')+(term?' 검색 결과':'');
   q('.wp-caption button').hidden=!category&&!term;
   list.replaceChildren();
   if(!person)return;
   note.textContent='';
   for(const r of visible){
    const box=document.createElement('details');box.dataset.kind=r.category;box.dataset.request=r.id;
    box.innerHTML=requestRow(r)+(signed?
     `<p class="ws-done">${esc(r.signed_name)} 님 · ${time(r.signed_at)} ${r.passkey?'패스키 ':''}서명 완료</p>`:
     '<form><div class="ws-pad"></div><label class="ws-check"><input type="checkbox" required><span></span></label>'+
      '<p class="ws-meta">'+esc(person.name)+' 님의 서명은 제출 후 수정할 수 없습니다.</p>'+
      '<button class="ws-primary" type="submit">서명 완료</button><p role="alert"></p></form>');
    const form=box.querySelector('form');
    if(form){
     const ink=[],send=form.querySelector('[type=submit]'),alert=form.querySelector('[role=alert]');
     let choice;
     form.querySelector('.ws-check span').textContent=window.ENLSignature.consent;
     box.ontoggle=()=>{
      if(box.open&&!choice)choice=window.enlPen.pad(form.querySelector('.ws-pad'),person.name,ink,()=>{alert.textContent=''});
     };
     form.onsubmit=async e=>{
      e.preventDefault();if(!live()||loading)return;
      if(!choice||!window.ENLSignature.validInk(ink)){alert.textContent='직접 서명하거나 이름 서명 하나를 선택해 주세요.';return}
      if(!form.querySelector('input').checked)return;
      loading=true;refresh.disabled=true;send.disabled=true;form.inert=true;
      try{
       const saved=await api(u,'worker_sign',{id:r.id,digest:r.digest,signature:person.name,confirm:true,
         consent:window.ENLSignature.consent,signatureStyle:choice.style,ink});
       if(!live())return;
       r.passkey=false;r.signed_at=saved.signed_at;r.signed_name=saved.signed_name;paint();note.textContent='서명했습니다. 서명 완료에서 다시 확인할 수 있습니다.';
      }catch(err){alert.textContent=err.message==='not_pending'?'대기 중인 요청이 아닙니다. 새로고침해 주세요.':'서명 결과를 확인하지 못했습니다. 새로고침 후 확인해 주세요.'}
      finally{loading=false;refresh.disabled=false;send.disabled=false;form.inert=false}
     };
    }
    list.append(box);
   }
   if(!visible.length){
    const empty=term?'검색 결과가 없습니다.':signed?'완료한 서명이 없습니다.':'서명할 문서가 없습니다.';
    list.innerHTML='<div class="wp-empty">'+icon(signed?'history':'incident-closed')+'<strong>'+empty+'</strong></div>';
   }
  }
  refresh.onclick=async()=>{
   if(loading||!live())return;
   loading=true;refresh.disabled=true;note.textContent='서명 요청을 확인하고 있습니다.';
   try{
    const result=await api(u,'worker_list');
    if(!live())return;
    person=result.person;rows=result.rows.filter(r=>!hq||['education','risk'].includes(r.category));
    let requested;
    try{const key=sessionStorage.getItem('enl.risk.request');requested=rows.find(r=>r.category==='risk'&&r.id===key);
     if(requested){category='risk';signed=!!requested.signed_at;search.value='';sessionStorage.removeItem('enl.risk.request')}
    }catch{}
    q('[data-name]').textContent=roleLabel+' · '+person.site_name;
    q('[data-site]').textContent=roleLabel+' · '+person.site_name;
    q('[data-location]').textContent=person.site_name+' · '+person.name+' 님';paint();
    if(requested){const row=[...list.children].find(x=>x.dataset.request===requested.id);if(row){row.open=true;row.scrollIntoView({block:'center'})}}
   }catch{note.textContent='목록을 불러오지 못했습니다. 다시 새로고침해 주세요.'}
   finally{loading=false;refresh.disabled=false}
  };
  paint();refresh.onclick();return root;
 };

 window.enlRequestWorkerSignatures=(u,siteId=u.siteId||'')=>{
  if(!current(u)||!['safety','field'].includes(u.role))return;
  const d=document.createElement('dialog');d.className='ws ws-dialog';d.setAttribute('aria-label','근로자 서명 요청');
  const q=s=>d.querySelector(s),live=()=>d.open&&current(u);
  d.innerHTML=`<div class="ws-row"><h2>근로자 서명 요청</h2><button data-close>닫기</button></div>
    <label>사업장<select data-site></select></label><p role="status"></p><div data-work></div>`;
  document.body.append(d);d.showModal();
  const site=q('[data-site]'),work=q('[data-work]'),note=q('[role=status]');
  q('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();
  site.onchange=()=>load(site.value);
  async function load(siteId,message=''){
   site.disabled=true;work.replaceChildren();note.textContent='대상자를 확인하고 있습니다.';
   try{
    const res=await api(u,'sign_targets',{siteId});
    if(!live())return;
    if(window.ENLContracts?.choices)site.innerHTML=window.ENLContracts.choices(res.sites,res.site);
    else site.replaceChildren(...res.sites.map(s=>new Option(s.site_name,s.site_id)));
    site.value=res.site;site.disabled=u.role==='field';note.textContent=message;
    work.innerHTML=`<details data-history><summary><strong>요청 내역과 서명 현황 (${res.requests.length}건)</strong></summary></details>
     <h3>새 서명 요청</h3>`;
    const history=q('[data-history]');if(message)history.open=true;
    for(const r of res.requests){
     const n=r.recipients.filter(x=>x.signed_at).length;
     const box=document.createElement('details');box.innerHTML=header(r,n+'/'+r.recipients.length+'명')+details(r)+
      r.recipients.map(p=>`<p class="${p.signed_at?'ws-done':''}">${esc(p.signed_name||p.name)} · ${p.signed_at?time(p.signed_at)+(p.passkey?' 패스키':'')+' 서명 완료':'대기 중'}</p>`).join('');
     history.append(box);
    }
    if(window.ENLContracts?.ended?.(res.site)||!res.people.length){work.insertAdjacentHTML('beforeend','<p>서명을 요청할 수 있는 근로자가 없습니다. 재직 상태와 비밀번호 설정을 확인해 주세요.</p>');return}
    const form=document.createElement('form');
    form.innerHTML=`<label>업무<select name="category">${categories(res.site==='hq',kinds).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>
     <label>제목<input required name="title" maxlength="120" placeholder="일자와 작업명 등을 입력하세요"></label>
     <label>서명할 내용<textarea required name="content" rows="6" maxlength="16000" placeholder="근로자가 읽고 확인할 내용을 적어 주세요."></textarea></label>
     <div class="ws-row"><b>대상 근로자</b><label class="ws-check"><input type="checkbox" data-all>전체 선택</label></div>
     <div class="ws-people">${res.people.map(p=>`<label class="ws-check"><input type="checkbox" name="worker" value="${esc(p.id)}">${esc(p.name)}</label>`).join('')}</div>
     <p>선택한 근로자의 서명함에 등록됩니다. 등록 후 내용과 대상은 수정할 수 없습니다.</p>
     <p role="alert"></p><button class="ws-primary">서명 요청 등록</button>`;
    work.append(form);
    const all=q('[data-all]'),checks=[...d.querySelectorAll('[name=worker]')],submit=form.querySelector('button');
    const update=()=>{const count=checks.filter(b=>b.checked).length;all.checked=count===checks.length;all.indeterminate=count>0&&!all.checked;submit.textContent=count?count+'명에게 서명 요청':'서명 요청 등록'};
    all.onchange=()=>{checks.forEach(b=>b.checked=all.checked);update()};checks.forEach(b=>b.onchange=update);
    const id=crypto.randomUUID();
    form.onsubmit=async e=>{
     e.preventDefault();if(!live()||submit.disabled)return;
     const data=new FormData(form),ids=data.getAll('worker'),title=data.get('title').trim(),content=data.get('content').trim();
     const err=form.querySelector('[role=alert]');
     if(!ids.length||!title||!content){err.textContent='제목과 내용을 입력하고 대상자를 선택해 주세요.';return}
     if(!confirm(site.selectedOptions[0].text+'에서 '+ids.length+'명에게 「'+title+'」 서명을 요청할까요?'))return;
     site.disabled=true;submit.disabled=true;
     try{
      await api(u,'sign_create',{id,siteId:res.site,category:data.get('category'),ids,title,content});
      if(live())await load(res.site,ids.length+'명의 서명함에 등록했습니다.');
     }catch(e){err.textContent=e.message==='duplicate_request'?'이미 등록된 요청입니다. 창을 다시 열어 확인해 주세요.':'등록 결과를 확인할 수 없습니다. 요청 내역을 확인해 주세요.'}
     finally{site.disabled=u.role==='field';submit.disabled=false}
    };
   }catch{note.textContent=message+' 대상자와 요청 내역을 불러오지 못했습니다. 창을 다시 열어 주세요.'}
  }
  load(siteId);
 };
})();
