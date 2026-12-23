// Private safety notices. No recipient phone numbers are sent to the browser.
(()=>{
 'use strict';
 const host='https://wjelumpbjklfrdjxbesj.supabase.co',endpoint=host+'/functions/v1/enl-incident-notify/briefs';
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
 function mount(parent,u,icon,worker=false){
  if(!parent||parent.querySelector('[data-briefs]'))return;
  const b=document.createElement('button');b.type='button';b.dataset.briefs='';b.innerHTML=icon+'<span>안전 안내</span>';
  if(worker){b.className='sb-worker';parent.prepend(b)}else parent.append(b);
  b.onclick=()=>open(u);
  if(!valid(u))return;
  const identity=key(u);
  refreshCount(u,pending=>{
   if(!b.isConnected)return;
   mark(b,pending);
   if(!pending||worker||prompted===identity||document.querySelector('dialog[open],.sb-prompt'))return;
   prompted=identity;
   const notice=document.createElement('button');notice.className='sb-prompt';notice.textContent='새 안전 안내 '+pending+'건 보기 ›';
   notice.onclick=()=>{notice.remove();open(u,'in')};
   parent.closest('.platform-hub')?.append(notice);setTimeout(()=>notice.remove(),12000);
  });
 }
 function open(u,initial){
  if(activeDialog?.open||!valid(u))return;
  const admin=u.role==='safety',d=document.createElement('dialog');activeDialog=d;d.className='sb-dialog';d.setAttribute('aria-label','안전 안내');
  document.querySelector('.sb-prompt')?.remove();
  d.innerHTML=`<header><h2>안전 안내</h2><button type="button" aria-label="닫기" data-exit>✕</button></header>
   <nav>${admin?'<button data-tab="write">알림톡 보내기</button><button data-tab="out">발송 내역</button>':''}<button data-tab="in">받은 안내</button></nav><main></main>`;
  document.body.append(d);d.showModal();
  const q=s=>d.querySelector(s),box=q('main');let busy=false,epoch=0,blob;
  function discard(){if(blob){URL.revokeObjectURL(blob);blob=null}}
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
    if(tab==='write'){const data=await api(u,'brief_directory');if(live(t))compose(data,t);return}
    if(id){
     const {item,rows}=await api(u,sent?'brief_report':'brief_open',{id});
     if(!live(t))return;
     box.innerHTML=`<button data-back>‹ 목록으로</button><article><small>${labels[item.kind]} · ${esc(item.author_name)} · ${time(item.created_at)}</small><h3>${esc(item.title)}</h3><div class="sb-body">${esc(item.body)}</div></article>`;
     q('[data-back]').onclick=()=>show(tab);
     if(item.media){
      const link=url(item.url),article=q('article');
      if(item.media==='mp4'){
       const v=document.createElement('video');v.controls=true;v.playsInline=true;v.preload='metadata';v.src=link;article.append(v);
      }else if(item.media!=='pdf'){
       const img=document.createElement('img');img.src=link;img.alt=item.title;article.append(img);
      }
      const a=document.createElement('a');a.href=link;a.target='_blank';a.rel='noopener noreferrer';a.textContent=item.media==='pdf'?'PDF 안내문 열기 ↗':'원본 열기 ↗';article.append(a);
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
    box.innerHTML=rows.length?rows.map(x=>`<button class="sb-row" data-id="${esc(x.id)}"><small>${labels[x.kind]} · ${time(x.created_at)}</small><b>${esc(x.title)}</b>
     <span>${sent?'접수 '+x.accepted+'/'+x.total+'건 · 실패 '+x.failed+'건 · 미확인 '+(x.total-x.accepted-x.failed)+'건 · 열람 '+x.opened+'명':x.opened_at?'열람함':'새 안내'}</span></button>`).join(''):'<p>아직 '+(sent?'보낸':'받은')+' 안전 안내가 없습니다.</p>';
    box.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>show(tab,b.dataset.id));
   }catch(e){if(live(t))box.textContent=submitted?'발송 요청은 등록됐지만 결과를 불러오지 못했습니다. 다시 보내지 말고 발송 내역을 확인해 주세요.':msg(e)}
  }
  d.querySelectorAll('nav button').forEach(b=>b.onclick=()=>show(b.dataset.tab));
  show(initial||(admin?'write':'in'));
  function compose(data,t){
   const rows=data.rows||[],selected=new Map();
   let id=crypto.randomUUID(),visible=[];
   const choices=(arr)=>arr.map(([v,k])=>`<option value="${esc(v)}">${esc(k)}</option>`).join('');
   box.innerHTML=`<form>
   <div class="sb-grid">
    <section><h3>1. 안내 내용</h3>
     <label>안내 유형<select name="kind">${choices(Object.entries(labels))}</select></label>
     <label>제목<input name="title" required maxlength="60" placeholder="예) 전기톱 작업 전 보호구 착용 안내"></label>
     <label>안내 본문<textarea name="body" required maxlength="4000" rows="5" placeholder="대상 작업과 확인할 내용을 적어 주세요."></textarea></label>
     <label><span data-file-title></span><input type="file" name="file"></label><small>파일 1개 · 최대 50MB</small><div data-local></div>
    </section>
    <section><h3>2. 받는 사람 <b data-total></b></h3>
     <div class="sb-filter"><input type="search" placeholder="이름, 소속, 직급 검색" aria-label="이름 또는 소속 검색">
      <select aria-label="역할" name="role"><option value="">전체 역할</option>${choices(Object.entries(roles))}</select>
      <select aria-label="소속" name="site"><option value="">전체 소속</option>${choices([...new Set(rows.map(r=>r.site))].sort((a,b)=>a.localeCompare(b,'ko')).map(v=>[v,v]))}</select></div>
     <div class="sb-tools"><button type="button" data-add>검색 결과 선택</button><button type="button" data-clear>선택 해제</button></div>
     <div class="sb-people" role="group" aria-label="받는 사람"></div>
     <div data-chips></div><small data-skip role="status"></small>
    </section>
   </div>
   <footer><p role="alert"></p><button class="sb-go" type="submit">발송 전 확인</button></footer></form><section class="sb-review" hidden></section>`;
   const form=q('form'),f=form.elements,search=q('[type=search]'),list=q('.sb-people'),error=q('[role=alert]'),review=q('.sb-review');
   const update=()=>{
    q('[data-total]').textContent=selected.size+'명';
    q('[data-chips]').innerHTML=[...selected.values()].map(r=>`<button type="button" data-remove="${esc(r.id)}" title="${esc(r.site)}">${esc(r.name)} ×</button>`).join('');
    q('.sb-go').disabled=!data.ready||!selected.size;
    q('.sb-go').textContent='발송 전 확인'+(selected.size?' · '+selected.size+'명':'');
   };
   const filter=()=>{
    const term=search.value.trim().toLowerCase();
    visible=rows.filter(r=>(!f.role.value||r.role===f.role.value)&&(!f.site.value||r.site===f.site.value)&&[r.name,r.site,r.job,roles[r.role]].join(' ').toLowerCase().includes(term));
    list.innerHTML=visible.map(r=>`<label><input type="checkbox" value="${esc(r.id)}" ${r.reason?'disabled':''} ${selected.has(r.id)?'checked':''}><span><b>${esc(r.name)}</b> ${esc(r.job)}<small>${esc(r.site)} · ${esc(roles[r.role])}</small>${r.reason?'<em>'+esc(r.reason)+'</em>':''}</span></label>`).join('')||'<p>검색 결과가 없습니다.</p>';
    const count=visible.filter(r=>r.reason).length;
    q('[data-add]').textContent='검색 결과 선택 ('+visible.length+')';
    q('[data-skip]').textContent=count?'번호 확인 필요 '+count+'명 제외':'';
    update();
   };
   function add(items){
    const groups=new Set([...selected.values()].map(x=>x.group));let duplicates=0;
    for(const r of items){
     if(r.reason||selected.has(r.id))continue;
     if(groups.has(r.group)){duplicates++;continue}
     selected.set(r.id,r);groups.add(r.group);
    }
    const top=list.scrollTop;filter();list.scrollTop=top;
    if(duplicates)q('[data-skip]').textContent+=' 동일 번호 '+duplicates+'명 중복 제외';
   }
   list.onchange=e=>{const r=visible.find(x=>x.id===e.target.value);if(!r)return;if(e.target.checked)add([r]);else{selected.delete(r.id);update()}};
   search.oninput=f.site.onchange=f.role.onchange=filter;
   q('[data-add]').onclick=()=>add(visible);
   q('[data-clear]').onclick=()=>{selected.clear();filter()};
   q('[data-chips]').onclick=e=>{if(e.target.dataset.remove){selected.delete(e.target.dataset.remove);filter()}};
   if(!data.ready)error.textContent='업무알림 템플릿 승인과 연결 상태를 확인한 뒤 다시 열어 주세요.';
   filter();
   function type(){
    const video=f.kind.value==='video';
    f.file.required=video;f.file.accept=video?'video/mp4':Object.keys(formats).join(',');
    q('[data-file-title]').textContent=video?'교육영상 첨부 (MP4 필수)':'첨부파일 (PDF, JPG, PNG, MP4 선택)';
    discard();f.file.value='';q('[data-local]').replaceChildren();
   }
   type();f.kind.onchange=type;
   f.file.onchange=()=>{
    discard();const file=f.file.files[0],local=q('[data-local]');local.replaceChildren();
    if(!file)return;
    if(file.size>52428800||file.size<16||!Object.hasOwn(formats,file.type)||(f.file.required&&file.type!=='video/mp4')){
     error.textContent='파일 종류와 용량을 확인해 주세요.';f.file.value='';return;
    }
    blob=URL.createObjectURL(file);const a=document.createElement('a');a.href=blob;a.target='_blank';a.rel='noopener noreferrer';a.textContent='첨부 미리보기 ↗';local.append(a);
   };
   form.onsubmit=e=>{
    e.preventDefault();if(!data.ready||!selected.size||busy)return;
    const title=f.namedItem('title').value.trim(),body=f.body.value.trim(),kind=f.kind.value,file=f.file.files[0],people=[...selected.values()];
    if(!title||/[\r\n#{}]|https?:|www\./i.test(title)||!body){error.textContent='제목과 본문을 입력하고 제목에서 링크나 특수기호 # { }를 빼 주세요.';return}
    const sample=people[0],vars={'성명':sample.name,'사업장명':sample.site,'업무구분':labels[kind],'요청사항':title+' · 통합앱의 안전 안내에서 확인해 주세요.','요청일자':new Date(Date.now()+32400000).toISOString().slice(0,10)};
    const preview=(data.template||'').replace(/#\{([^}]+)\}/g,(_,k)=>vars[k]||'');
    form.hidden=true;review.hidden=false;box.scrollTop=0;
    review.innerHTML=`<h3>알림톡 미리보기 · ${esc(sample.name)} 님 기준</h3><div class="sb-bubble">${esc(preview)}</div>
      <p>통합앱 로그인 후 <b>안전 안내</b>에서 본문과 첨부파일을 확인합니다.</p>
      <details><summary>안내 본문 · ${esc(file?.name||'첨부 없음')}</summary><div class="sb-body">${esc(body)}</div></details>
      <h3>최종 발송 대상 ${people.length}명</h3><div class="sb-targets">${people.map(r=>esc(r.name)+' ('+esc(r.site)+')').join(' · ')}</div>
      <label class="sb-check"><input type="checkbox">수신 대상과 유료 알림톡 ${people.length}건을 확인했습니다. 문자로 대체 발송하지 않습니다.</label>
      <p role="status"></p><footer><button data-back>수정</button><button class="sb-go" data-send disabled>유료 발송 ${people.length}건</button></footer>`;
    const send=q('[data-send]'),check=q('.sb-check input'),status=q('.sb-review [role=status]'),back=q('[data-back]');
    check.onchange=()=>send.disabled=!check.checked;
    back.onclick=()=>{review.hidden=true;form.hidden=false;error.textContent=''};
    send.onclick=async()=>{
     if(busy||!check.checked||!live(t))return;
     lock(true);send.disabled=check.disabled=back.disabled=true;
     let sent=false;
     try{
      const media=file?formats[file.type]:null;
      if(file){
       status.textContent='파일을 업로드하고 있습니다.';
       const r=await api(u,'brief_upload',{id,media,size:file.size});
       if(!live(t))return;
       const res=await fetch(url(r.url),{method:'PUT',body:file,headers:{'Content-Type':file.type,'x-upsert':'false'},credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(150000)});
       if(!res.ok)throw Error('storage');
      }
      if(!live(t))return;
      status.textContent='알림톡 접수를 요청하고 있습니다.';sent=true;
      await api(u,'brief_send',{id,media,title,kind,body,people:people.map(({id,stamp})=>({id,stamp})),confirmPaid:true});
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
 window.enlSafetyBriefs={mount};
})();
