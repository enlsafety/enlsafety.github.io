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
 window.enlRenderWorker=(app,u,logout)=>{
  if(!current(u))return;
  if(app.firstElementChild?.id==='workerPortal'&&app.firstElementChild.owner===u.id)return app.firstElementChild;
  document.querySelector('#enl418Overlay')?.remove();
  const root=document.createElement('main');root.id='workerPortal';root.className='ws';root.owner=u.id;
  root.innerHTML=`<header class="ws-row"><div class="ws-brand"><img class="enl-system-mark" src="pwa-icon-512.png?v=4813-r53" alt="" width="44" height="44">이앤엘 안전보건관리 통합시스템</div>
    <div class="ws-actions"><button data-password>비밀번호 변경</button><button id="logoutBtn">로그아웃</button></div></header>
   <section class="ws-box"><div class="ws-row"><div><h1>내 서명함</h1><p data-name></p></div><button data-refresh>새로고침</button></div>
    ${window.enlDeviceAuth.active()?.policy?.initial?'<p id="workerInitial">초기 비밀번호를 사용 중이면 상단에서 비밀번호를 변경해 주세요.</p>':''}
    <div class="ws-filters"></div><div class="ws-actions"><button data-pending>서명 대기</button><button data-signed>서명 완료</button></div>
    <p role="status"></p><div data-list></div></section>`;
  app.replaceChildren(root);
  const q=s=>root.querySelector(s),live=()=>root.isConnected&&current(u);
  q('#logoutBtn').onclick=logout;
  q('[data-password]').onclick=()=>window.enlOpenSelfPasswordChange420('manual');
  let category='',signed=false,rows=[],person=null,loading=false;
  const list=q('[data-list]'),note=q('[role=status]'),refresh=q('[data-refresh]');
  for(const [id,label] of Object.entries({'':'전체',...kinds})){
   const b=document.createElement('button');b.textContent=label;b.dataset.category=id;
   b.onclick=()=>{category=id;paint()};q('.ws-filters').append(b);
  }
  q('[data-pending]').onclick=()=>{signed=false;paint()};
  q('[data-signed]').onclick=()=>{signed=true;paint()};
  function paint(){
   if(!live())return;
   root.querySelectorAll('[data-category]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.category===category)));
   const items=rows.filter(r=>!category||r.category===category);
   for(const done of [false,true]){
    const b=q(done?'[data-signed]':'[data-pending]');
    b.setAttribute('aria-pressed',String(done===signed));b.textContent=(done?'서명 완료 ':'서명 대기 ')+items.filter(r=>!!r.signed_at===done).length+'건';
   }
   list.replaceChildren();
   if(!person)return;
   note.textContent='';
   for(const r of items.filter(r=>!!r.signed_at===signed)){
    const box=document.createElement('details');
    box.innerHTML=header(r,signed?'완료':'내용 보기')+details(r)+(signed?
     `<p class="ws-done">${esc(r.signed_name)} 님 · ${time(r.signed_at)} 서명 완료</p>`:
     `<form><label class="ws-check"><input type="checkbox" required>위 내용을 읽고 본인이 직접 서명합니다.</label>
      <label>서명자 이름<input name="signature" required autocomplete="off" placeholder="본인 이름을 입력하세요" maxlength="80"></label>
      <button class="ws-primary">서명하기</button><p role="alert"></p></form>`);
    const form=box.querySelector('form');
    if(form)form.onsubmit=async e=>{
     e.preventDefault();if(!live()||loading)return;
     const signature=form.elements.signature.value.trim(),alert=form.querySelector('[role=alert]');
     if(signature!==person.name){alert.textContent='계정에 등록된 본인 이름을 정확하게 입력해 주세요.';return}
     if(!confirm('「'+r.title+'」에 서명할까요? 서명 후에는 수정할 수 없습니다.'))return;
     loading=true;refresh.disabled=true;form.querySelector('button').disabled=true;
     try{
      const saved=await api(u,'worker_sign',{id:r.id,digest:r.digest,signature,confirm:true});
      if(!live())return;
      r.signed_at=saved.signed_at;r.signed_name=saved.signed_name;paint();note.textContent='서명했습니다. 서명 완료에서 다시 확인할 수 있습니다.';
     }catch(err){alert.textContent=err.message==='not_pending'?'대기 중인 요청이 아닙니다. 새로고침해 주세요.':'서명 결과를 확인하지 못했습니다. 새로고침 후 확인해 주세요.'}
     finally{loading=false;refresh.disabled=false;form.querySelector('button').disabled=false}
    };
    list.append(box);
   }
   if(!list.childElementCount)list.innerHTML='<p class="ws-empty">'+(signed?'완료한 서명이 없습니다.':'서명할 문서가 없습니다.')+'</p>';
  }
  refresh.onclick=async()=>{
   if(loading||!live())return;
   loading=true;refresh.disabled=true;note.textContent='서명 요청을 확인하고 있습니다.';
   try{
    const result=await api(u,'worker_list');
    if(!live())return;
    person=result.person;rows=result.rows;
    q('[data-name]').textContent=person.site_name+' · '+person.name+' 님';paint();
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
    site.replaceChildren(...res.sites.map(s=>new Option(s.site_name,s.site_id)));
    site.value=res.site;site.disabled=u.role==='field';note.textContent=message;
    work.innerHTML=`<details data-history><summary><strong>요청 내역과 서명 현황 (${res.requests.length}건)</strong></summary></details>
     <h3>새 서명 요청</h3>`;
    const history=q('[data-history]');if(message)history.open=true;
    for(const r of res.requests){
     const n=r.recipients.filter(x=>x.signed_at).length;
     const box=document.createElement('details');box.innerHTML=header(r,n+'/'+r.recipients.length+'명')+details(r)+
      r.recipients.map(p=>`<p class="${p.signed_at?'ws-done':''}">${esc(p.signed_name||p.name)} · ${p.signed_at?time(p.signed_at)+' 서명 완료':'대기 중'}</p>`).join('');
     history.append(box);
    }
    if(!res.people.length){work.insertAdjacentHTML('beforeend','<p>서명을 요청할 수 있는 근로자가 없습니다. 재직 상태와 비밀번호 설정을 확인해 주세요.</p>');return}
    const form=document.createElement('form');
    form.innerHTML=`<label>업무<select name="category">${Object.entries(kinds).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>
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
