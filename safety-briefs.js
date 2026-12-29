// Private safety notices. No recipient phone numbers are sent to the browser.
(()=>{
 'use strict';
 const host='https://wjelumpbjklfrdjxbesj.supabase.co',endpoint=host+'/functions/v1/enl-incident-notify/briefs';
 const channels={alert:'산업재해 사고알리미',video:'숏폼 안전교육',ppe:'현장 안전조치 안내',work:'안전보건 공지사항'};
 const labels={video:'안전교육 영상',ppe:'보호구 도입 안내',safety:'안전작업 안내'};
 const roles={safety:'안전관리자',manager:'본사실무자',executive:'경영진',hq_worker:'본사근로자',field:'현장관리자',worker:'현장근로자'};
 const formats={'video/mp4':'mp4','application/pdf':'pdf','image/jpeg':'jpg','image/png':'png'};
 const results={sending:'처리 확인 중',accepted:'접수',failed:'접수 실패',unknown:'결과 미확인'};
 const errors={changed:'명부가 변경됐습니다. 받는 사람을 다시 확인해 주세요.',template:'카카오 승인 상태 또는 업무알림 양식을 확인해 주세요.',storage:'첨부파일을 준비하지 못했습니다.',file:'업로드한 파일을 확인할 수 없습니다.',forbidden:'이 계정으로 열 수 없습니다.',password_change:'초기 비밀번호를 먼저 변경해 주세요.',device_session_required:'로그인 후 다시 확인해 주세요.',already:'이미 등록된 요청입니다. 발송 내역에서 확인하세요.'};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const time=d=>new Date(d).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'});
 const msg=e=>errors[e.message]||'연결 상태를 확인하고 다시 시도해 주세요.';
 const key=u=>window.enlDeviceAuth.keyOf(u);
 const valid=u=>key(window.enlCurrentActor())===key(u)&&window.enlDeviceAuth.validFor(u);
 const url=s=>{if(!s?.startsWith(host+'/storage/v1/object/'))throw Error('storage');return s};
 async function api(u,action,params={}){
  if(!valid(u))throw Error('forbidden');
  const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,actor:window.enlCurrentActor(),...params}),
   signal:AbortSignal.timeout(action==='brief_send'?60000:30000)});
  const data=await r.json();if(!r.ok||!data.ok)throw Error(data.message);
  if(!valid(u))throw Error('forbidden');
  return data;
 }
 let cache=null,prompted='',activeDialog;
 function mark(button,n){
  button.querySelector('i')?.remove();
  if(n){
   const badge=document.createElement('i');badge.setAttribute('aria-label','미열람 '+n+'건');
   badge.className='sb-dot';if(button.classList.contains('sb-worker'))badge.textContent=n;button.append(badge);
  }
 }
 function refreshCount(u,apply,force=false){
  const identity=key(u),expires=window.enlDeviceAuth.active()?.expires,now=Date.now();
  if(force||cache?.identity!==identity||cache.expires!==expires||now-cache.at>45000){
   cache={identity,expires,at:now,request:api(u,'brief_count')};
  }
  const current=cache;
  current.request.then(({pending})=>{
   if(cache!==current||!valid(u)||window.enlDeviceAuth.active()?.expires!==expires)return;
   if(!Number.isInteger(pending)||pending<0){cache=null;return}
   apply(pending);
  }).catch(()=>{if(cache===current)cache=null});
 }
 const direct=new URL(location.href).searchParams.get('brief');
 const linkId=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
 let pendingId=linkId.test(direct||'')?direct:null;
 try{if(pendingId)sessionStorage.setItem('enl.brief',pendingId);else pendingId=sessionStorage.getItem('enl.brief')}catch{}
 function resume(u,nav){
  if(!linkId.test(pendingId||'')||activeDialog?.open||!valid(u))return false;
  const id=pendingId;pendingId=null;
  try{sessionStorage.removeItem('enl.brief')}catch{}
  if(direct){const target=new URL(location.href);target.searchParams.delete('brief');history.replaceState(history.state,'',target.href)}
  open(u,'in',id,nav);return true;
 }
 function mount(parent,u,icon,worker=false,nav){
  if(!parent||parent.querySelector('[data-briefs]'))return;
  const b=document.createElement('button');b.type='button';b.dataset.briefs='';b.innerHTML=icon+'<span>'+(u.role==='safety'?'안전보건 콘텐츠 배포':'안전 안내')+'</span>';
  if(worker){b.className='sb-worker';parent.prepend(b)}else parent.append(b);
  b.onclick=()=>open(u,null,null,nav);
  if(worker)resume(u);
  if(!valid(u))return;
  const identity=key(u);
  refreshCount(u,pending=>{
   if(!b.isConnected)return;
   mark(b,pending);
   if(!pending||worker||prompted===identity||document.querySelector('dialog[open],.sb-prompt'))return;
   prompted=identity;
   const notice=document.createElement('button');notice.className='sb-prompt';notice.textContent='새 안전 안내 '+pending+'건 보기 ›';
   notice.onclick=()=>{notice.remove();open(u,'in',null,nav)};
   parent.closest('.platform-hub')?.append(notice);setTimeout(()=>notice.remove(),12000);
  });
 }
 function open(u,initial,startId,nav){
  if(activeDialog?.open||!valid(u))return;
  const admin=u.role==='safety',d=document.createElement('dialog');activeDialog=d;d.className='sb-dialog';const heading=admin?'안전보건 콘텐츠 배포':'안전 안내';d.setAttribute('aria-label',heading);
  document.querySelector('.sb-prompt')?.remove();
  d.innerHTML=`<header><h2>${heading}</h2><button type="button" aria-label="닫기" data-exit>✕</button></header>
   <nav>${admin?'<button data-tab="write">배포 작성</button><button data-tab="out">발송 내역</button>':''}<button data-tab="in">받은 안내</button></nav><main></main>`;
  document.body.append(d);d.showModal();
  const q=s=>d.querySelector(s),box=q('main');let busy=false,epoch=0,blobs=[];
  function discard(){for(const blob of blobs)URL.revokeObjectURL(blob);blobs=[]}
  function release(){
   discard();
   const video=q('video');
   if(video){video.pause();video.removeAttribute('src');video.load()}
  }
  const live=t=>t===epoch&&d.open&&valid(u);
  const watch=setInterval(()=>{if(!valid(u))d.close()},500);
  d.onclose=()=>{clearInterval(watch);release();d.remove();if(activeDialog===d)activeDialog=null};
  d.oncancel=e=>{if(busy)e.preventDefault()};
  q('[data-exit]').onclick=()=>{if(!busy)d.close()};
  function lock(state){busy=state;d.querySelectorAll('nav button,[data-exit]').forEach(b=>b.disabled=state)}
  function reset(tab){
   release();box.innerHTML='<p role="status">불러오는 중…</p>';box.scrollTop=0;
   d.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));return ++epoch;
  }
  async function show(tab,id,submitted=false){
   if(busy)return;
   const t=reset(tab),sent=tab==='out';
   try{
    if(tab==='write'){const data=await api(u,'brief_directory',{distribution:true});if(live(t))compose(data,t);return}
    if(id){
     const {item,rows}=await api(u,sent?'brief_report':'brief_open',{id});
     if(!live(t))return;
     box.innerHTML=`<button data-back>‹ 목록으로</button><article><small>${channels[item.distribution?.type]||labels[item.kind]} · ${esc(item.author_name)} · ${time(item.created_at)}</small><h3>${esc(item.title)}</h3><div class="sb-body">${esc(item.body)}</div></article>`;
     q('[data-back]').onclick=()=>show(tab);
     if(!sent&&item.distribution?.work&&item.distribution.work!=='request'){
      const go=document.createElement('button');go.textContent='업무 바로가기';go.className='sb-go';
      q('article').append(go);
      go.onclick=async()=>{
       if(!live(t))return;
       go.disabled=true;
       if(await nav?.(item.distribution.work,d)){d.close();return}
       go.textContent='업무 접근 권한 또는 메뉴 상태를 확인해 주세요.';
      };
      if(startId===id){startId=null;await go.onclick();if(!live(t))return}
     }
     for(const file of item.links||(item.media?[item]:[])){
      const link=url(file.url),article=q('article');
      if(file.media==='mp4'){
       const v=document.createElement('video');v.controls=true;v.playsInline=true;v.preload='metadata';v.src=link;article.append(v);
      }else if(file.media!=='pdf'){
       const img=document.createElement('img');img.src=link;img.alt=item.title;article.append(img);
      }
      const a=document.createElement('a');a.href=link;a.target='_blank';a.rel='noopener noreferrer';a.textContent=file.media==='pdf'?'PDF 안내문 열기 ↗':'원본 열기 ↗';article.append(a);
     }
     if(sent){
      const n=k=>rows.filter(r=>r.state===k).length;
      box.insertAdjacentHTML('beforeend',`<h3>알림톡 접수 ${n('accepted')}건 · 열람 ${rows.filter(r=>r.opened_at).length}/${rows.length}명</h3><p>솔라피 접수와 실제 수신은 다릅니다. 열람은 안내를 연 기록이며 영상 시청 완료나 교육 이수를 의미하지 않습니다.</p>
       ${rows.map(r=>`<div class="sb-result"><b>${esc(r.recipient)} <small>${esc(r.affiliation)}</small></b><span>${results[r.state]} · ${r.opened_at?time(r.opened_at)+' 열람':'미열람'}</span></div>`).join('')}`);
     }else{
      refreshCount(u,n=>document.querySelectorAll('[data-briefs]').forEach(b=>mark(b,n)),true);
     }
     return;
    }
    const data=await api(u,sent?'brief_outbox':'brief_inbox');if(!live(t))return;
    const rows=data.rows||[];
    box.innerHTML=rows.length?rows.map(x=>`<button class="sb-row" data-id="${esc(x.id)}"><small>${channels[x.category]||labels[x.kind]} · ${time(x.created_at)}</small><b>${esc(x.title)}</b>
     <span>${sent?'접수 '+x.accepted+'/'+x.total+'건 · 실패 '+x.failed+'건 · 미확인 '+(x.total-x.accepted-x.failed)+'건 · 열람 '+x.opened+'명':x.opened_at?'열람함':'새 안내'}</span></button>`).join(''):'<p>아직 '+(sent?'보낸':'받은')+' 안전 안내가 없습니다.</p>';
    box.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>show(tab,b.dataset.id));
   }catch(e){if(live(t))box.textContent=submitted?'발송 요청은 등록됐지만 결과를 불러오지 못했습니다. 다시 보내지 말고 발송 내역을 확인해 주세요.':msg(e)}
  }
  d.querySelectorAll('nav button').forEach(b=>b.onclick=()=>show(b.dataset.tab));
  show(initial||(admin?'write':'in'),startId);
  function compose(data,t){
   const ended=(window.ENLContracts?.includeEnded?.([])||[]).map(s=>s.site_name);
   const rows=(data.rows||[]).filter(r=>!ended.includes(r.site)),selected=new Map(),drafts={};
   let id=crypto.randomUUID(),visible=[],type='',files=[];
   const groups={ceo:'대표이사',president:'사장',executive:'그 외 경영진',manager:'본사 실무자',hq_worker:'본사 근로자',chief:'현장소장',clerk:'서무',leader:'파트장',worker:'현장 근로자',safety:'안전관리자'};
   function category(r){
    if(r.role==='executive')return r.job==='대표이사'?'ceo':r.job==='사장'?'president':r.role;
    if(r.role==='field')return ({현장소장:'chief',서무:'clerk',파트장:'leader'})[r.job]||'field';
    return r.role;
   }
   if(rows.some(r=>category(r)==='field'))groups.field='기타 현장관리자';
   const config={
    alert:['01','산업재해 사고알리미','사고사례 확인',['발생일자','발생장소','사고개요']],
    video:['02','숏폼 안전교육','안전영상 시청',['영상제목','위험요인','안전수칙','영상시간']],
    ppe:['03','현장 안전조치 안내','안내자료 확인',['안내사항','검토사항']],
    work:['04','안전보건 공지사항','업무 바로가기',['업무명','안내내용','요청사항','처리기한']]
   };
   const tasks={request:'업무 요청 상세 · 안내 및 게시 요청',risk:'위험성평가',policy:'안전보건경영방침 및 목표',organization:'안전보건조직'};
   const hints={발생일자:'예) 2026년 12월 21일',발생장소:'예) 타 사업장 조경 작업 구역',사고개요:'사고가 발생한 작업과 상황',위험요인:'예) 예초기 날에 부딪혀 튀는 돌',안전수칙:'영상에서 강조할 수칙',영상시간:'예) 40초',검토사항:'현장 여건에 맞게 검토하고 적용할 사항',안내내용:'해당 업무를 안내하는 이유',요청사항:'현장에서 수행할 내용',처리기한:'예) 2027년 1월 15일까지'};
   const states={approved:'승인 완료',pending:'검수 중',missing:'일치하는 템플릿 없음',mismatch:'이미지·버튼 또는 링크 확인 필요',rejected:'반려',ambiguous:'승인본 중복',unavailable:'승인 상태 조회 불가'};
   const choices=arr=>arr.map(([v,k])=>`<option value="${esc(v)}">${esc(k)}</option>`).join('');
   const getSpec=()=>data.templates?.[type]||{status:'unavailable'};
   box.innerHTML=`<form>
    <div class="sb-types" role="group" aria-label="알림톡 종류">${Object.entries(config).map(([k,[n,v]])=>`<button type="button" data-type="${k}"><small>${n}</small>${v}</button>`).join('')}</div>
    <div class="sb-state" role="status"></div>
    <div class="sb-grid">
     <section><h3>콘텐츠 작성</h3>
      <div data-formats></div>
      <label data-task>이동할 업무 화면<select name="work">${choices(Object.entries(tasks))}</select><small>종사자 의견청취·산업안전보건위원회·법령 요지 게시는 업무 요청 상세에서 내용을 안내합니다.</small></label>
      <label><span data-title></span><input name="title" required maxlength="60" placeholder="콘텐츠 제목을 입력하세요"></label>
      <div data-fields></div>
      <div data-files></div><div data-local></div>
      <label>통합앱 상세 설명 (선택)<textarea name="body" maxlength="3000" rows="3" placeholder="알림톡에 담지 못한 설명을 추가하세요."></textarea></label>
     </section>
     <section><h3>발송 대상 선택 <b data-total aria-live="polite"></b></h3>
      <select aria-label="소속" name="site"><option value="">전체 사업장</option>${choices([...new Set(rows.map(r=>r.site))].sort((a,b)=>a.localeCompare(b,'ko')).map(v=>[v,v]))}${ended.length?'<optgroup label="종료 사업장" disabled class="enl-ended-group">'+ended.map(name=>`<option disabled class="enl-ended-site">${esc(name)} (사업장 종료)</option>`).join('')+'</optgroup>':''}</select>
      <div class="sb-tools"><button type="button" data-all>전체 선택</button><button type="button" data-clear>모두 해제</button></div>
      <div class="sb-groups">${Object.entries(groups).map(([k,v])=>`<label><input type="checkbox" data-group="${k}">${v}<small></small></label>`).join('')}</div>
      <small>그룹 선택은 위 사업장 기준입니다. 다른 사업장의 기존 선택은 유지됩니다. 같은 번호는 1건만 발송합니다.</small>
      <div class="sb-filter"><input type="search" placeholder="이름·소속·직급 검색" aria-label="이름 또는 소속 검색">
       <select aria-label="역할" name="role"><option value="">전체 역할</option>${choices(Object.entries(roles))}</select>
       <button type="button" data-add>검색 결과 선택</button></div>
      <div class="sb-people" role="group" aria-label="받는 사람"></div>
      <small data-skip role="status"></small><div data-chips></div>
     </section>
    </div>
    <footer><p role="alert"></p><button class="sb-go" type="submit">미리보기</button></footer></form><section class="sb-review" hidden></section>`;
   const form=q('form'),f=form.elements,search=q('[type=search]'),list=q('.sb-people'),error=q('[role=alert]'),review=q('.sb-review');
   const blocked=r=>r.reason||(type==='work'&&['worker','hq_worker'].includes(r.role)?'관리자 업무 전용':'');
   const scope=()=>rows.filter(r=>(!f.site.value||r.site===f.site.value)&&!blocked(r));
   function filter(){
    const term=search.value.trim().toLowerCase(),pool=scope(),top=list.scrollTop;
    const phones=new Set([...selected.values()].map(r=>r.group));
    for(const el of box.querySelectorAll('[data-group]')){
     const subset=pool.filter(r=>category(r)===el.dataset.group),count=new Set(subset.map(r=>r.group)).size;
     const n=new Set(subset.filter(r=>phones.has(r.group)).map(r=>r.group)).size;
     el.disabled=!count;el.checked=!!count&&count===n;el.indeterminate=n>0&&n<count;
     el.nextElementSibling.textContent=count;
    }
    visible=rows.filter(r=>(!f.role.value||r.role===f.role.value)&&(!f.site.value||r.site===f.site.value)&&[r.name,r.site,r.job,roles[r.role]].join(' ').toLowerCase().includes(term));
    list.innerHTML=visible.map(r=>`<label><input type="checkbox" value="${esc(r.id)}" ${blocked(r)?'disabled':''} ${selected.has(r.id)?'checked':''}><span><b>${esc(r.name)}</b> ${esc(r.job)}<small>${esc(r.site)} · ${esc(roles[r.role])}</small>${blocked(r)?'<em>'+esc(blocked(r))+'</em>':phones.has(r.group)&&!selected.has(r.id)?'<small>같은 번호 선택됨</small>':''}</span></label>`).join('')||'<p>검색 결과가 없습니다.</p>';
    list.scrollTop=top;
    const count=visible.filter(blocked).length;
    q('[data-add]').textContent='검색 결과 선택 ('+new Set(visible.filter(r=>!blocked(r)).map(r=>r.group)).size+')';
    q('[data-all]').textContent=f.site.value?'해당 사업장 전체 선택':'전체 선택';
    q('[data-skip]').textContent=count?'발송 불가 '+count+'명 제외':'';
    q('[data-total]').textContent=selected.size+'명';
    q('[data-chips]').innerHTML=[...selected.values()].map(r=>`<button type="button" data-remove="${esc(r.id)}" title="${esc(r.site)}">${esc(r.name)} ×</button>`).join('');
    q('.sb-go').disabled=!selected.size||selected.size>500;
    q('.sb-go').textContent='미리보기'+(selected.size?' · '+selected.size+'명':'');
    if(selected.size>500)error.textContent='한 번에 500명까지 선택할 수 있습니다.';
    else if(error.textContent.startsWith('한 번에'))error.textContent='';
   }
   function toggle(items,on){
    const phones=new Map([...selected.values()].map(r=>[r.group,r.id]));
    for(const r of items){
     if(blocked(r))continue;
     if(!on){selected.delete(phones.get(r.group));continue}
     if(!phones.has(r.group)){selected.set(r.id,r);phones.set(r.group,r.id)}
    }
    filter();
   }
   q('.sb-groups').onchange=e=>toggle(scope().filter(r=>category(r)===e.target.dataset.group),e.target.checked);
   list.onchange=e=>{
    const r=visible.find(x=>x.id===e.target.value);if(!r)return;
    if(e.target.checked)for(const x of selected.values())if(x.group===r.group)selected.delete(x.id);
    toggle([r],e.target.checked);
   };
   search.oninput=f.site.onchange=f.role.onchange=()=>{list.scrollTop=0;filter()};
   q('[data-all]').onclick=()=>toggle(scope(),true);
   q('[data-add]').onclick=()=>toggle(visible,true);
   q('[data-clear]').onclick=()=>{selected.clear();filter()};
   q('[data-chips]').onclick=e=>{if(e.target.dataset.remove){selected.delete(e.target.dataset.remove);filter()}};
   function attachments(){
    discard();q('[data-local]').replaceChildren();error.textContent='';
    const format=f.format?.value;
    const types={pdf:['application/pdf'],mp4:['video/mp4'],both:['video/mp4','application/pdf'],image:['image/jpeg,image/png']}[format]||[];
    files=[];
    q('[data-files]').innerHTML=types.map(accept=>`<label>${accept==='video/mp4'?'영상 MP4':accept==='application/pdf'?'안내문 PDF':'이미지 JPG·PNG'} · 최대 50MB<input type="file" required accept="${accept}"></label>`).join('');
    q('[data-files]').onchange=e=>{
     const file=e.target.files[0];
     error.textContent='';
     if(file&&(file.size>52428800||file.size<16||!e.target.accept.split(',').includes(file.type))){
      error.textContent='파일 종류와 용량을 확인해 주세요.';e.target.value='';
     }
     discard();q('[data-local]').replaceChildren();
     files=[...form.querySelectorAll('[type=file]')].map(el=>el.files[0]).filter(Boolean);
     for(const file of files){
      const a=document.createElement('a');a.href=URL.createObjectURL(file);blobs.push(a.href);a.target='_blank';a.rel='noopener noreferrer';a.textContent=formats[file.type].toUpperCase()+' 미리보기 ↗';q('[data-local]').append(a);
     }
    };
   }
   function change(k){
    if(type===k)return;
    if(type)drafts[type]=Object.fromEntries(new FormData(form));
    type=k;
    const [,name,,keys]=config[k],spec=getSpec(),saved=drafts[k]||{};
    for(const b of box.querySelectorAll('[data-type]'))b.setAttribute('aria-pressed',String(b.dataset.type===k));
    const options=Object.entries({pdf:'PDF 안내문',mp4:'숏폼 영상',both:'복합 (영상 + PDF)',image:'이미지',none:'본문만'}).filter(([v])=>k!=='work'&&(k!=='video'||['mp4','both'].includes(v)));
    q('[data-formats]').innerHTML=options.map(([v,label],i)=>`<label><input type="radio" name="format" value="${v}" ${i?'':'checked'}>${label}</label>`).join('');
    q('[data-formats]').onchange=attachments;
    q('[data-task]').hidden=k!=='work';
    q('[data-title]').textContent=k==='alert'?'콘텐츠 제목':keys[0];
    f.namedItem('title').value=saved.title||'';f.body.value=saved.body||'';
    q('[data-fields]').innerHTML=keys.filter(key=>hints[key]).map(key=>`<label>${key}<input name="${key}" maxlength="130" required placeholder="${hints[key]}" value="${esc(saved[key]||'')}"></label>`).join('');
    const prev=selected.size;
    for(const r of selected.values())if(blocked(r))selected.delete(r.id);
    q('.sb-state').textContent=name+' · '+states[spec.status]+(spec.status==='approved'?'':' · 미리보기만 가능')+(prev>selected.size?' · 일반 근로자 선택 해제됨':'');
    attachments();filter();
   }
   for(const b of box.querySelectorAll('[data-type]'))b.onclick=()=>change(b.dataset.type);
   change('alert');
   form.onsubmit=e=>{
    e.preventDefault();if(!selected.size||selected.size>500||busy)return;
    const title=f.namedItem('title').value.trim(),kind=['video','ppe'].includes(type)?type:'safety',people=[...selected.values()];
    const [num,name,button,keys]=config[type],spec=getSpec(),work=type==='work'?f.work.value:null;
    const fields=Object.fromEntries(keys.map(k=>[k,hints[k]?f.namedItem(k).value.trim():title]));
    if([title,...Object.values(fields)].some(s=>!s||/[\r\n#{}]|https?:|www\./i.test(s))){error.textContent='필수 입력란을 채우고 링크나 특수기호 # { }를 빼 주세요.';return}
    const detail=Object.entries(fields).filter(([k])=>hints[k]).map(([k,v])=>k+' · '+v).join('\n');
    const body=[detail,f.body.value.trim()].filter(Boolean).join('\n\n');
    const distribution={type,fields,work,second:files.length===2?'pdf':null,template:spec.id,revision:spec.revision};
    const sample=people[0],vars={'수신자명':sample.name,...fields};
    const preview=spec.content?spec.content.replace(/#\{([^}]+)\}/g,(_,k)=>vars[k]||''):sample.name+'님, '+name+'입니다.\n\n'+title+'\n'+detail;
    const ready=spec.status==='approved'&&!!spec.id;
    form.hidden=true;review.hidden=false;box.scrollTop=0;
    review.innerHTML=`<h3>알림톡 미리보기 · ${esc(sample.name)} 님 기준</h3>
     <div class="sb-sample"><div><img src="brief-${num}.png" alt="${name}"><div class="sb-bubble">${esc(preview)}</div><small>${esc(spec.extra||'')}</small><strong>${esc(spec.button||button)}</strong></div></div>
     <p>${spec.content?'':'예시 문구 · '}${states[spec.status]} · 로그인 후 ${work?tasks[work]:'안내 상세'} 화면으로 연결됩니다.</p>
     <details><summary>${esc(title)} · ${esc(files.map(r=>r.name).join(' / ')||'첨부 없음')}</summary><div class="sb-body">${esc(body)}</div></details>
     <h3>최종 발송 대상 ${people.length}명</h3><div class="sb-targets">${people.map(r=>esc(r.name)+' ('+esc(r.site)+')').join(' · ')}</div>
     <label class="sb-check"><input type="checkbox" ${ready?'':'disabled'}>수신 대상과 유료 알림톡 ${people.length}건을 확인했습니다. 문자로 대체 발송하지 않습니다.</label>
     <p role="status">${ready?'':'승인된 템플릿이 연결된 후에만 발송할 수 있습니다.'}</p><footer><button data-back>수정</button><button class="sb-go" data-send disabled>유료 발송 ${people.length}건</button></footer>`;

    const send=q('[data-send]'),check=q('.sb-check input'),status=q('.sb-review [role=status]'),back=q('[data-back]');
    check.onchange=()=>send.disabled=!ready||!check.checked;
    back.onclick=()=>{review.hidden=true;form.hidden=false;error.textContent=''};
    send.onclick=async()=>{
     if(busy||!ready||!check.checked||!live(t))return;
     lock(true);send.disabled=check.disabled=back.disabled=true;
     let sent=false;
     try{
      const media=files.length?formats[files[0].type]:null;
      for(const file of files){
       if(!live(t))return;
       const media=formats[file.type];
       status.textContent='파일을 업로드하고 있습니다.';
       const r=await api(u,'brief_upload',{id,media,size:file.size});
       if(!live(t))return;
       const res=await fetch(url(r.url),{method:'PUT',body:file,headers:{'Content-Type':file.type,'x-upsert':'false'},credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(150000)});
       if(!res.ok)throw Error('storage');
      }
      if(!live(t))return;
      status.textContent='알림톡 접수를 요청하고 있습니다.';sent=true;
      await api(u,'brief_send',{id,media,title,kind,body,distribution,people:people.map(({id,stamp})=>({id,stamp})),confirmPaid:true});
      if(live(t)){lock(false);show('out',id,true)}
     }catch(e){
      if(!live(t))return;
      if(sent&&!['changed','template','file','invalid','duplicate'].includes(e.message)||e.message==='already'){
       status.textContent='접수 결과를 확인할 수 없습니다. 중복 발송을 피하려면 발송 내역을 먼저 확인하세요.';
       back.textContent='발송 내역';back.disabled=false;back.onclick=()=>show('out');
      }else{
       status.textContent=msg(e);back.disabled=false;id=crypto.randomUUID();
      }
     }finally{lock(false)}
    };
   };
  }
 }
 window.enlSafetyBriefs={mount,resume};
})();
