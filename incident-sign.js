// The standalone page never loads the application login, email gate, or account storage.
(function(){
 'use strict';
 const api='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-incident-sync-v411';
 const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const messages={
  signature_locked:'비밀번호를 5회 잘못 입력해 서명 인증을 15분간 중지합니다. 잠시 후 다시 시도하세요.',
  signature_password:'비밀번호가 맞지 않습니다. 통합앱 비밀번호를 확인하세요.',
  signature_expired:'서명 요청이 만료·회수되었거나 이미 처리되었습니다. 최근 알림톡을 확인하거나 안전관리자에게 문의하세요.',
  signature_confirm:'서명 내용과 동의 항목을 확인하세요.',
  signature_new_password:'기존 비밀번호와 휴대폰 끝 네 자리는 새 비밀번호로 사용할 수 없습니다.'
 };
 async function request(body){
  const r=await fetch(api,{method:'POST',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
   headers:{'Content-Type':'application/json','X-ENL-App':'incident-report-v2'},body:JSON.stringify(body)});
  const result=await r.json();
  if(!r.ok||!result.ok)throw Error(result.message);
  return result;
 }
 // Keep the live canvas in CSS pixels. Map the entire sheet uniformly to
 // the existing 1000 × 460 evidence format, including after rotation.
 function bindPad(root,openLayer,name,grant){
  let chosen=null;
  const find=s=>root.querySelector(s),area=find('.sig-writing'),pad=find('.sig-canvas'),undo=find('[data-undo]'),
    erase=find('[data-erase]'),expand=find('[data-enlarge]'),submit=find('.sig-submit'),status=find('.sig-ink');
  const lines=[],ctx=pad.getContext('2d');
  let active=null,total=0,limit=false,frame=0,box,w=0,h=0,source=null;
  const encoded=()=>{
   if(chosen)return chosen;
   if(!w||!h)return [];
   const {width,height,strokes}=source||{width:w,height:h,strokes:lines};
   const k=Math.min(1000/width,460/height),dx=(1000-width*k)/2,dy=(460-height*k)/2;
   return strokes.map(line=>line.map((v,i)=>Math.round(v*k+(i%2?dy:dx))));
  };
  function valid(){
   let len=0,l=1000,r=0,t=460,b=0;
   for(const line of encoded())for(let j=0;j<line.length;j+=2){
    const x=line[j],y=line[j+1];
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
    if(j)len+=Math.hypot(x-line[j-2],y-line[j-1]);
   }
   return len>=60&&Math.max(r-l,b-t)>=32;
  }
  function update(){
   undo.disabled=erase.disabled=active!==null||!lines.length;
   expand.disabled=active!==null;
   submit.disabled=active!==null||limit||!valid();
   status.textContent=limit?'입력 한도를 넘었습니다. 한 획을 취소하거나 다시 써 주세요.':
    lines.length&&active===null&&submit.disabled?'조금 더 크게 서명해 주세요.':'';
   area.classList.toggle('has-ink',!!lines.length);
  }
  function paint(){
   frame=0;ctx.clearRect(0,0,w,h);
   ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#102f54';ctx.lineWidth=3.25;
   for(const a of lines){
    ctx.beginPath();ctx.moveTo(a[0],a[1]);
    if(a.length===2)ctx.lineTo(a[0]+.01,a[1]);
    for(let j=2;j<a.length-2;j+=2)ctx.quadraticCurveTo(a[j],a[j+1],(a[j]+a[j+2])/2,(a[j+1]+a[j+3])/2);
    ctx.lineTo(a.at(-2),a.at(-1));ctx.stroke();
   }
  }
  const draw=()=>{if(!frame)frame=requestAnimationFrame(paint)};
  function size(){
   const r=pad.getBoundingClientRect();
   if(!r.width||!r.height||w===r.width&&h===r.height)return;
   if(active!==null)finish();
   if(w&&h&&lines.length){
    // Always fit from the last writing surface so repeated rotation never shrinks the ink.
    source??={width:w,height:h,strokes:lines.map(a=>a.slice())};
    const {width,height,strokes}=source,k=Math.min(r.width/width,r.height/height);
    lines.splice(0,lines.length,...strokes.map(a=>a.map((v,i)=>v*k+(i%2?r.height-height*k:r.width-width*k)/2)));
   }
   w=r.width;h=r.height;
   const ratio=Math.min(3,window.devicePixelRatio||1);
   pad.width=Math.round(w*ratio);pad.height=Math.round(h*ratio);
   ctx.setTransform(pad.width/w,0,0,pad.height/h,0,0);draw();update();
  }
  function append(e){
   if(limit||active===null)return;
   const a=lines.at(-1),x=Math.max(0,Math.min(w,e.clientX-box.left)),y=Math.max(0,Math.min(h,e.clientY-box.top));
   if(!Number.isFinite(x+y)||a.length&&Math.hypot(x-a.at(-2),y-a.at(-1))<.65)return;
   if(total>=3500){limit=true;return}
   a.push(x,y);total++;
  }
  function move(e){
   if(e.pointerId!==active)return;
   if(e.cancelable)e.preventDefault();
   for(const p of e.getCoalescedEvents?.()||[])append(p);
   append(e);draw();
  }
  function finish(e){
   if(active===null||e&&e.pointerId!==active)return;
   if(e?.type==='pointerup')move(e);
   active=null;
   // Keep the part actually written even if the OS takes pointer capture.
   if(!lines.at(-1)?.length)lines.pop();
   draw();update();
  }
  pad.onpointerdown=e=>{
   if(active!==null||!e.isPrimary||e.button!==0||limit)return;
   e.preventDefault();size();
   if(total>=3500||lines.length>=64){limit=true;update();return}
   source=null;box=pad.getBoundingClientRect();active=e.pointerId;lines.push([]);
   try{pad.setPointerCapture(active)}catch{}
   append(e);draw();update();
  };
  pad.onpointermove=move;pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=finish;
  pad.oncontextmenu=e=>e.preventDefault();
  const resize=new ResizeObserver(size);resize.observe(pad);size();
  function reset(){source=null;active=null;lines.length=0;total=0;limit=false;draw();update()}
  undo.onclick=()=>{source?.strokes.pop();total-=(lines.pop()?.length||0)/2;limit=false;draw();update()};
  erase.onclick=reset;
  expand.onclick=()=>{
   const home=area.parentElement;
   const {panel}=openLayer('자필서명','sig-large',()=>{
    if(home.isConnected){home.append(area);expand.hidden=false;size()}
   },'작성 마침');
   expand.hidden=true;panel.append(area);size();
  };
  update();
  const picker=window.enlPen.picker(area,name,ink=>{chosen=ink.length?ink:null;reset()},
   encoded,params=>request({action:'signature_template_grant',grant,...params}));
  return {encoded,reset:picker.reset,get style(){return picker.style},destroy(){resize.disconnect();cancelAnimationFrame(frame);source=null;lines.length=0}};
 }
 const clean=v=>String(v??'').trim();
 function when(v,unknown=false){
  const s=clean(v);
  if(!s)return '';
  if(/^\d{4}-\d\d-\d\d$/.test(s))return s.replaceAll('-','.')+' (시간 미상)';
  if(!/^\d{4}-\d\d-\d\d[T ]/.test(s))return s;
  let local=s;
  if(/(Z|[+-]\d\d:\d\d)$/.test(s)&&Number.isFinite(Date.parse(s)))local=new Date(Date.parse(s)+32400000).toISOString();
  return local.slice(0,10).replaceAll('-','.')+(unknown?' (시간 미상)':' '+local.slice(11,16));
 }
 function report(data,full=false){
  const d=data.document,f=Object.fromEntries(d.fields),get=k=>clean(f[k]);
  const raw=get('사고 개요'),tags={};
  for(const m of raw.matchAll(/\[([^\]\n]{1,20})\]\s*([^[]*)/g))tags[m[1]]=clean(m[2]);
  const brief=(v,n)=>{
   const s=clean(v).replace(/\s+/g,' ');
   if(s.length<=n)return esc(s);
   const part=s.slice(0,n),end=part.lastIndexOf(' ');
   return '<details class="sig-brief"><summary><span>'+esc(part.slice(0,end>n*.64?end:n))+'…</span><b>더 보기</b></summary><p>'+esc(v)+'</p></details>';
  };
  const role=label=>label==='재발방지 계획'&&get('재발방지 계획')?'<span class="sig-source safety">안전관리자 작성</span>':
    ['조치 결과','조치 내용'].includes(label)?'<span class="sig-source field">현장 작성</span>':'';
  const row=(label,value,n=90)=>value?'<div class="sig-fact"><dt>'+esc(label)+role(label)+'</dt><dd>'+(full?esc(value):brief(value,n))+'</dd></div>':'';
  const block=(label,body,cls='')=>body?'<section class="sig-card '+cls+'"><h2>'+label+'</h2><dl>'+body+'</dl></section>':'';
  const group=keys=>keys.map(k=>row(k,get(k))).join('');
  const date=when(get('발생 일시'),d.timeUnknown),type=[get('사고 구분'),get('사고 유형')].filter(Boolean).join(' · ');
  const how=get('사고 경위')||tags['사고 경위']||raw||get('작업 내용');
  const damage=[...new Set([get('피해 대상'),get('피해 내용')].filter(Boolean))].join(' · ')||tags['피해 상황'];
  const meta=row('발생 일시',date)+row('발생 장소',get('장소')||(!date&&tags['사고 개요']))+row('사고 유형',type);
  const causeLabel=d.investigating&&get('사고원인 분석')?'사고원인 분석 (조사 중)':'사고원인 분석';
  if(full){
   return block('사고개요',meta+group(['보고자','담당 기안자','담당 안전관리자','부상자','작업자','담당 업무','작업 내용'])+
     row('사고 경위',get('사고 경위'))+row('보고서 기재 개요',raw!==get('사고 경위')?raw:''))+
    block('피해 및 초동 조치',group(['피해 대상','피해 내용','진단명','의사 소견','휴업 예상','진료비','진료비 상세','복구 예상비','견적 상세','초동 조치','특이사항']))+
    block('원인 및 재발방지조치',row(causeLabel,get('사고원인 분석')||(d.investigating?'조사 중':''))+group(['근본 원인','최초 예방 대책','재발방지 계획','조치 기한','조치 담당자','조치 내용','시행일','완료일','추가 확인사항','제출자','검토 의견']));
  }
  const plan=get('재발방지 계획')||get('최초 예방 대책')||tags['재발 방지 대책'];
  const action=get('조치 내용');
  return block('사고개요',meta+row('사고 경위',how,114)+row('피해 내용',damage,74)+group(['휴업 예상','진료비','복구 예상비']),'sig-primary')+
   block('원인 및 조치',row(causeLabel,get('사고원인 분석')||(d.investigating?'조사 중':''))+row('초동 조치',get('초동 조치'),65)+
    row('재발방지 계획',plan==='후속 단계에서 안전관리자가 별도 수립'?'':plan,106)+row('조치 결과',action,106)+
    (action?row('완료일',get('완료일')):row('조치 기한',get('조치 기한'))));
 }
 function create(root,source,options={},finish=()=>{}){
  const modal=root.tagName==='DIALOG';
  root.classList.add('enl-sign-box');
  const q=s=>root.querySelector(s);
  let busy=false,expires,changed=false,signed=false,transferShown=false;
  const alive=()=>root.isConnected&&(!modal||root.open);
  function clear(){clearTimeout(expires);release();root.replaceChildren()}
  if(modal){
   root.setAttribute('aria-label','사고보고 결재');
   root.oncancel=e=>{if(busy)e.preventDefault()};
   root.onclose=()=>{clear();root.remove();finish({signed,changed})};
   root.showModal();
  }
  function view(title,html){
   release();
   root.innerHTML='<div class="sig-head"><span>이앤엘　|　전자서명</span>'+(modal?'<button type="button" class="sig-close">닫기</button>':'')+'</div>'+
    '<div class="sig-main"><h1 tabindex="-1">'+esc(title)+'</h1>'+html+'<div class="sig-msg" role="status" aria-live="polite"></div></div>';
   if(modal)q('.sig-close').onclick=()=>{if(!busy)root.close()};
   q('h1').focus({preventScroll:true});root.scrollTop=0;
   if(!modal)window.scrollTo(0,0);
  }
  function warn(message){
   const msg=q('.sig-main > .sig-msg');msg.textContent=message;msg.scrollIntoView({block:'nearest'});
  }
  function timeout(){
   clearTimeout(expires);
   expires=setTimeout(()=>{if(!alive())return;if(busy){timeout();return}if(signed){exitSign();return}access('보호를 위해 화면을 닫았습니다. 비밀번호를 다시 입력하세요.')},600000);
  }
  async function run(button,fn,submit=false){
   if(!alive()||busy)return;
   busy=true;
   const text=button.textContent,main=q('.sig-main');main.inert=true;button.disabled=true;
   button.textContent=submit?'서명 저장 중…':'확인 중…';q('.sig-main > .sig-msg').textContent='';
   try{await fn()}
   catch(e){
    if(!alive())return;
    if(submit&&!messages[e.message]){
     clearTimeout(expires);view('서명 결과 확인 필요','<p>연결 문제로 저장 결과를 확인하지 못했습니다. 새로 서명하기 전에 안전관리자에게 진행 상태를 확인하세요.</p>');
    }else if(e.message==='signature_expired')access(messages[e.message]);
    else warn(messages[e.message]||'연결 상태를 확인하고 다시 시도하세요.');
   }finally{
    busy=false;main.inert=false;button.textContent=text;button.disabled=false;
   }
  }
  function access(reason){
   clearTimeout(expires);
   view('사고보고 결재','<p>통합앱 비밀번호를 입력하면 사고보고서와 서명란이 열립니다.</p>'+
    '<form><label>통합앱 비밀번호<input type="password" autocomplete="current-password" name="pw" maxlength="128" required></label>'+
    (options.inbox&&options.multiple?'<label class="sig-check"><input type="checkbox" name="keep">현재 목록의 사고보고 결재에 한해 5분간 본인 확인 유지</label>':'')+
    '<button class="sig-go" type="submit">문서 확인하기</button></form>');
   if(reason)warn(reason);
   const form=q('form');
   const hintSession=source.token?{}:{deviceSession:window.enlDeviceAuth?.active()?.token};
   request({action:'signature_access',...source,...hintSession,hintOnly:true}).then(data=>{
    if(data.phoneInitial===true&&alive()&&form.isConnected&&q('form')===form){
     form.insertAdjacentHTML('beforebegin','<p class="sig-initial"><strong>초기 비밀번호는 <b>휴대폰 번호 뒤 4자리</b>입니다.</strong><br>처음 로그인하면 새 비밀번호로 변경한 뒤 서명할 수 있어요.</p>');
    }
   }).catch(()=>{});
   form.onsubmit=e=>{e.preventDefault();run(q('.sig-go'),async()=>{
    const field=form.elements.pw,proof=await hash(field.value);field.value='';
    const session=source.token?{}:{deviceSession:window.enlDeviceAuth?.active()?.token};
    const data=await request({action:'signature_access',...source,...session,proof,verifyInbox:!!(options.inbox&&form.elements.keep?.checked)});
    if(!alive())return;
    if(data.inboxCheck&&options.inbox)options.inbox.check=data.inboxCheck;
    timeout();if(data.change)changePassword(data.grant);else review(data);
   })};
  }
  function changePassword(grant){
   view('초기 비밀번호 변경','<p>처음 한 번만 변경하면 서명으로 이어집니다. 새 비밀번호는 통합앱 로그인에도 사용됩니다. 다른 기기는 다시 로그인해야 할 수 있습니다.</p>'+
    '<form><label>새 비밀번호 (숫자 또는 문자 6~32자)<input name="next" type="password" required minlength="6" maxlength="32" autocomplete="new-password"></label>'+
    '<label>새 비밀번호 확인<input name="again" type="password" required minlength="6" maxlength="32" autocomplete="new-password"></label>'+
    '<button type="submit" class="sig-go">변경하고 문서 보기</button></form>');
   const form=q('form');
   form.onsubmit=e=>{
    e.preventDefault();const f=form.elements;
    if(f.next.value!==f.again.value)return warn('두 비밀번호가 서로 다릅니다.');
    if(Array.from(f.next.value.replace(/\s/g,'')).length<6||!/[\p{L}\p{N}]/u.test(f.next.value))return warn('숫자 또는 문자를 포함해 6자 이상 입력하세요.');
    run(q('.sig-go'),async()=>{
     const nextProof=await hash(f.next.value);
     f.next.value=f.again.value='';
     const data=await request({action:'signature_change',grant,nextProof});
     if(!alive())return;
     changed=true;timeout();review(data);
    });
   };
  }
  const layers=[];
  let dispose=()=>{};
  function openLayer(title,cls,onClose=()=>{},label='닫기'){
   const dlg=document.createElement('dialog');
   dlg.className='sig-layer '+cls;dlg.setAttribute('aria-label',title);
   dlg.innerHTML='<div class="sig-toolbar"><strong>'+esc(title)+'</strong><button type="button" autofocus>'+esc(label)+'</button></div><div class="sig-panel"></div>';
   const panel=dlg.querySelector('.sig-panel'),trigger=document.activeElement;
   const close=()=>{
    if(!dlg.isConnected)return;
    if(dlg.open)dlg.close();dlg.remove();
    layers.splice(layers.indexOf(close),1);onClose();
    if(!layers.length)document.documentElement.classList.remove('sig-layer-on');
    if(trigger?.isConnected)trigger.focus({preventScroll:true});
   };
   layers.push(close);document.documentElement.classList.add('sig-layer-on');
   dlg.querySelector('button').onclick=close;
   dlg.oncancel=e=>{e.preventDefault();close()};dlg.onclose=close;
   document.body.append(dlg);dlg.showModal();
   return {panel,close};
  }
  function release(){while(layers.length)layers.at(-1)();dispose();dispose=()=>{}}
  function links(container,files){
   if(!files?.length)return;
   const placeholder=container.querySelector('.sig-files');
   if(!placeholder)return;
   placeholder.innerHTML='<h2>첨부파일 <span>'+files.length+'건</span></h2><div class="sig-grid"></div>';
   const grid=placeholder.querySelector('.sig-grid');
   for(const file of files){
    const b=document.createElement('button');b.type='button';
    const ext=(file.format||file.name?.split('.').at(-1)||'').toLowerCase();
    const kind=ext==='pdf'?'PDF':ext==='xlsx'?'Excel':'사진';
    const url=String(file.url||'');
    const safe=url.startsWith('https://wjelumpbjklfrdjxbesj.supabase.co/storage/v1/object/sign/enl-incident-files/')||
     /^data:image\/(png|jpeg|webp);base64,/i.test(url);
    b.className='sig-file';b.disabled=!safe;
    b.innerHTML='<span class="sig-thumb"></span><strong>'+esc(file.kind)+' · '+kind+'</strong><span class="sig-fname">'+esc(file.name)+'</span>';
    const thumb=b.firstElementChild;
    b.setAttribute('aria-label',file.kind+' '+file.name+(safe?' 원본 보기':' 열람 불가'));
    grid.append(b);
    if(!safe){thumb.textContent='열람 불가';continue}
    if(kind==='사진'){
     const img=new Image();img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
     img.onerror=()=>{thumb.textContent='사진 보기'};img.src=url;thumb.append(img);
    }else{
     thumb.textContent=kind;thumb.classList.add(kind==='PDF'?'is-pdf':'is-xlsx');
     if(kind==='PDF'){
      const load=()=>import('./incident-media.js?v=4813-r258').then(m=>m.thumbnail(thumb,url)).catch(()=>{});
      if('IntersectionObserver' in window){
       const io=new IntersectionObserver(hits=>{if(hits.some(h=>h.isIntersecting)){io.disconnect();load()}});
       io.observe(thumb);
       const previous=dispose;dispose=()=>{previous();io.disconnect()};
      }else load();
     }
    }
    b.onclick=()=>{
     let cleanup=()=>{};
     const {panel}=openLayer(file.name,'sig-preview',()=>cleanup());
     panel.innerHTML='<div class="sig-file-body" role="status">원본을 불러오는 중입니다.</div><div class="sig-file-bar"></div>';
     const host=panel.firstElementChild,bar=panel.lastElementChild;
     if(!url.startsWith('data:')){
      const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=kind==='Excel'?'엑셀 원본 열기':'원본 파일 열기';bar.append(a);
     }
     const fail=()=>{host.textContent='파일을 표시할 수 없습니다. 원본 파일을 확인해 주세요.'};
     if(kind==='사진'){
      const img=new Image();img.referrerPolicy='no-referrer';img.alt=file.name;img.onerror=fail;img.src=url;host.replaceChildren(img);
     }else{
      const ctrl=new AbortController();cleanup=()=>ctrl.abort();
      import('./incident-media.js?v=4813-r258').then(m=>m.preview(host,bar,url,kind,ctrl.signal)).catch(fail);
     }
    };
   }
  }
  function original(snapshot){
   const {panel}=openLayer('사고 원문 · 읽기 전용','sig-original');
   panel.innerHTML='<h1>'+esc(snapshot.site)+'</h1>'+report(snapshot,true)+'<section class="sig-files"></section>';
   links(panel,snapshot.document.files);
  }
  function exitSign(){
   clearTimeout(expires);
   if(modal){release();root.close();return}
   window.removeEventListener('pagehide',hide);
   clear();root.textContent='열람을 종료했습니다. 이 창을 닫으셔도 됩니다.';
   root.classList.add('sig-ended');
   try{window.close()}catch{}
  }
  function hide(){clear()}
  if(!modal)window.addEventListener('pagehide',hide);
  function complete(title,snapshot,duty){
   view(title,'<p class="sig-finished">'+esc(snapshot.site)+' · '+esc(duty)+'</p>'+
    '<button type="button" class="sig-go" data-original>사고 원문 보기</button>'+
    '<button type="button" class="sig-end" data-finish>닫기</button>'+
    '<p class="sig-help">서명한 사고보고서를 읽기 전용으로 볼 수 있습니다. 창을 닫으셔도 됩니다. 10분 뒤 열람이 종료되며, 첨부파일은 먼저 만료될 수 있습니다.</p>');
   q('[data-original]').onclick=()=>original(snapshot);
   q('[data-finish]').onclick=exitSign;
  }
  function showTransferNotice(doc){
   if(transferShown||doc.previouslyApprovedTransfer!==true)return;
   const at=when(Object.fromEntries(doc.fields)['발생 일시'],doc.timeUnknown);
   const {panel,close}=openLayer('기결재 사고 이관 안내','sig-transfer',()=>{},'확인');
   const dialog=panel.closest('dialog'),ok=dialog.querySelector('button');
   dialog.setAttribute('aria-describedby','sig-transfer-description');
   panel.id='sig-transfer-description';
   panel.innerHTML='<h2>과거에 발생했던 사고내용입니다.</h2>'+
    '<p>이미 결재가 완료된 사고보고서를 통합앱으로 이관한 건입니다.</p>'+
    (at?'<div>사고 발생일시 <b>'+esc(at)+'</b></div>':'');
   panel.append(ok);
   ok.focus({preventScroll:true});
   dialog.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}
   });
   transferShown=true;
  }
  function review(data){
   const exec=['executive','president'].includes(data.stage);
   const duty={author:data.substitute?'작성 (대행)':'작성',chief:'확인',safety:'검토',executive:'경영진 결재',president:'최종결재'}[data.stage];
   const snapshot={site:data.site,document:data.document};
   view('사고보고 결재','<div class="sig-person"><strong>'+esc(data.site)+'</strong><div><b>'+esc(duty)+'</b>'+esc([data.person,window.ENLApprovalSheet.displayPosition({...data,name:data.person})].filter(Boolean).join(' '))+'</div></div>'+
    report(snapshot)+'<button class="sig-read" type="button" data-original>사고 원문 보기 <span aria-hidden="true">›</span></button>'+
    '<section class="sig-files"></section>'+
    '<section class="sig-action"><h2>결재 및 서명</h2>'+
    (exec?'<label>결재 구분<select name="decision"><option value="approve">승인</option><option value="reject">반려</option></select></label>':'')+
    (exec||data.stage==='safety'?'<label>의견'+(exec?' (반려 시 필수)':'')+'<textarea rows="2" maxlength="2000"></textarea></label>':'')+
    (data.terms?'<details open><summary>전자서명 이용 동의 · 최초 1회</summary><p>'+esc(data.terms)+'</p></details>':'')+
    '<label class="sig-check"><input type="checkbox"><span>'+(data.terms?'전자서명 이용에 동의하며, ':'')+'사고보고 내용을 확인하고 본인이 직접 서명합니다.</span></label></section>'+
    '<div class="sig-home"><section class="sig-writing"><div class="sig-pad-top"><h2>자필서명</h2><button type="button" data-enlarge>크게 쓰기</button></div>'+
    '<div class="sig-paper"><canvas class="sig-canvas" aria-label="마우스 또는 손가락으로 서명하는 칸"></canvas><span>여기에 서명해 주세요</span></div>'+
    '<div class="sig-edit"><button type="button" data-undo>한 획 취소</button><button type="button" data-erase>다시 쓰기</button></div>'+
    '<div class="sig-msg sig-ink" role="status"></div></section></div><button type="button" class="sig-go sig-submit" disabled>서명 완료</button>');
   const check=q('input[type=checkbox]'),reason=q('textarea'),select=q('select'),submit=q('.sig-submit');
   if(reason)reason.value=options.note??data.note??'';
   if(exec&&options.decision==='reject')select.value='reject';
   q('[data-original]').onclick=()=>original(snapshot);
   const pen=bindPad(root,openLayer,data.person,data.grant);dispose=pen.destroy;
   links(root,snapshot.document.files);
   const decision=()=>select?.value||'sign';
   if(exec){
    const label=()=>{submit.textContent=decision()==='reject'?'반려 서명 완료':'승인 서명 완료';submit.classList.toggle('reject',decision()==='reject')};
    select.onchange=()=>{pen.reset();check.checked=false;label()};label();
   }
   showTransferNotice(data.document);
   submit.onclick=()=>{
    if(!check.checked){check.focus();return warn('내용을 확인한 뒤 서명 동의란에 체크해 주세요.')}
    if(decision()==='reject'&&!reason.value.trim()){reason.focus();return warn('반려 사유를 입력해 주세요.')}
    run(submit,async()=>{
     const result=await request({action:'signature_submit',grant:data.grant,termsId:data.termsId,consent:check.checked,confirm:true,
      signatureStyle:pen.style,ink:pen.encoded(),decision:decision(),note:reason?.value.trim()||''});
     if(!alive())return;
     signed=true;clearTimeout(expires);
     if(options.inbox&&!changed){exitSign();return}
     if(result.next){
      view('작성 서명 완료','<p>서무를 대행하는 소장은 조치 확인란에도 직접 서명합니다.</p><button class="sig-go">확인 서명으로 이동</button>');
      q('.sig-go').onclick=()=>access();timeout();return;
     }
     complete(decision()==='reject'?'반려가 완료되었습니다.':result.closed?'최종결재가 완료되었습니다.':'서명이 완료되었습니다.',snapshot,duty);
     timeout();
    },true);
   };
  }
  if(options.inbox?.check&&modal&&!source.token){
   view('전자서명','<p>결재 문서를 확인하고 있습니다.</p>');
   request({action:'signature_access',...source,deviceSession:window.enlDeviceAuth?.active()?.token,inboxCheck:options.inbox.check})
    .then(data=>{if(alive()){timeout();review(data)}})
    .catch(()=>{delete options.inbox.check;if(alive())access('본인 확인이 다시 필요합니다.')});
  }else access();
 }
 window.enlPasswordSign=(incidentId,options)=>new Promise(resolve=>{
  const d=document.createElement('dialog');document.body.append(d);create(d,{incidentId},options,resolve);
 });
 const root=document.getElementById('enl-sign');
 if(!root)return;
 const key=location.hash.slice(1);
 history.replaceState(null,'',location.pathname);
 if(window.top!==window||!/^[a-f0-9-]{36}$/.test(key)){root.textContent='받으신 알림톡에서 서명 링크를 다시 열어 주세요.';return}

 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 create(root,{token:key});
})();
