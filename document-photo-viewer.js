(()=>{
'use strict';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
const button=(text,fn)=>{const n=make('button',text);n.type='button';n.onclick=fn;return n};
const isPdf=source=>typeof source==='string'&&source.startsWith('data:application/pdf;base64,');
let inputSequence=0;
async function prepare(file){
  if(file.type==='application/pdf'||/\.pdf$/i.test(file.name))throw Error('photo_only');
  if(!(file.type||'').startsWith('image/')&&!/\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(file.name))throw Error('invalid_file');
  return window.enlPrepareDocumentPhoto(file);
}
function preview(source,caption,onReady){
  const thumb=button('',()=>window.enlOpenDocumentPhoto(source,caption,thumb,ready));thumb.className='enl-proof-thumb';
  thumb.setAttribute('aria-haspopup','dialog');
  function ready(){thumb.dataset.loaded='true';thumb.dispatchEvent(new Event('evidence-ready'));onReady?.();}
  if(isPdf(source)){
    thumb.classList.add('enl-proof-pdf');thumb.setAttribute('aria-label',caption+' PDF 전체 페이지 열기');
    thumb.append(make('strong','PDF'),make('span',caption),make('span','PDF 열기 (전체 페이지)'));
  }else{
    const image=make('img');image.alt=caption;image.onload=ready;image.src=source;
    thumb.setAttribute('aria-label',caption+' 확대 보기');thumb.append(image,make('span','사진 클릭하여 확대 보기'));
  }
  return thumb;
}
function drop(input,control,{deferred=false}={}){
  input.id=input.id||'enl-document-file-'+(++inputSequence);
  input.accept='image/*,.jpg,.jpeg,.png,.webp,.heic,.heif';input.hidden=true;
  const zone=make('div',null,'enl-document-drop');zone.dataset.attachmentInput=input.id;
  const hint=make('span','출력하여 현장에 보관한 서류를 촬영한 사진을 끌어다 놓으세요. PDF는 제출할 수 없습니다.','attachment-drop-hint');
  const status=make('span',deferred?'수료일과 사진을 확인한 후 저장하세요.':'파일을 선택하거나 끌어다 놓으면 제출됩니다.','enl-document-drop-note');
  if(control.parentNode)control.replaceWith(zone);
  zone.append(control,hint,status,input);
  const sync=()=>{input.disabled=control.disabled;zone.setAttribute('aria-disabled',String(control.disabled));};
  sync();
  // Keep delegated drops subject to the same role, state and busy guards as clicks.
  const observer=new MutationObserver(()=>{if(!zone.isConnected){observer.disconnect();return;}sync();});
  observer.observe(control,{attributes:true,attributeFilter:['disabled']});
  const lifecycle=new MutationObserver(()=>{if(!zone.isConnected){observer.disconnect();lifecycle.disconnect();}});
  lifecycle.observe(document.body,{childList:true,subtree:true});
  return zone;
}
function complete(role,state){return state==='approved';}
function aggregate(states){const items=states.filter(s=>s!=null&&s!=='unimplemented');return !items.length||items.every(s=>s==='empty')?'empty':items.every(s=>s==='approved')?'approved':'progress';}
function status(state){return state==='approved'?'반기 확인완료':state==='empty'?'미작성':'작성중';}
function label(role,state){return status(state)+(state==='pending'?' / 안전관리자 승인 대기':'');}
function mark(control,done,text){control.classList.toggle('enl-submission-complete',done);control.textContent=(done?'✓ ':'')+text;}
// Each document owns its cue. Never move focus while the user is typing.
function guide(view,notice,target,message){
  const previous=view.querySelector('.org-next');
  if(previous!==target){
    previous?.classList.remove('org-next');
    target?.classList.add('org-next');
  }
  if(!target){
    if(notice.firstElementChild||notice.textContent!==message)notice.textContent=message;
    return;
  }
  if(notice.firstElementChild&&previous===target&&notice.firstElementChild.firstChild.textContent===message)return;
  const jump=button('',()=>{
    const control=target.control||target;
    control.focus({preventScroll:true});
    target.scrollIntoView({block:'center',inline:'nearest'});
  });
  jump.className='org-guide-jump';
  jump.append(make('span',message),make('span','바로가기'));
  notice.replaceChildren(jump);
}
// A single progress display for all three documents. The caller owns permissions and actions.
function sequence(workflow,title,names,goal){
  const guidance=make('p',null,'org-flow-guidance'),fieldGoal=make('p',null,'org-chart-field-goal');
  const progress=make('ol',null,'org-chart-progress'),upcoming=make('ol',null,'org-chart-upcoming');
  const flow=make('div',null,'org-flow-steps');
  guidance.setAttribute('role','status');
  progress.setAttribute('aria-label','마친 단계');
  upcoming.setAttribute('aria-label','남은 단계');
  workflow.append(make('h3',title+' 진행 순서 (총 '+names.length+'단계)'),guidance,fieldGoal,progress,flow,upcoming);
  const rows=names.map((name,index)=>{
    const label=(index+1)+'단계 '+name;
    const done=make('li'),check=make('span','✓','org-chart-check'),text=make('strong',label+' 완료');
    check.setAttribute('aria-hidden','true');done.append(check,text);progress.append(done);
    const next=make('li',label);
    if(index)upcoming.append(next);
    return {done,text,next,label};
  });
  function show(completed,{historic=false,requested=false}={}){
    const step=historic||completed===names.length?0:completed+1;
    rows.forEach(({done,next,text,label},i)=>{
      done.hidden=i>=completed;
      next.hidden=i+1<=step;
      if(i===2)text.textContent=label+(requested&&completed===3?' 요청':'')+' 완료';
    });
    progress.hidden=!completed;
    upcoming.hidden=!step||step===names.length;
    fieldGoal.hidden=historic;
    fieldGoal.textContent=!step?'전체 '+names.length+'단계 완료':step===names.length?'현장 업무 완료. 안전관리자 승인 대기 중입니다.':goal;
    for(const card of flow.children){
      const current=Number(card.dataset.step)===step;
      card.hidden=!current;
      if(current)card.setAttribute('aria-current','step');else card.removeAttribute('aria-current');
    }
    return step;
  }
  function card(number,role,kind,control){
    const node=make('div',null,'org-flow-step');
    node.dataset.step=String(number);node.dataset.kind=kind;
    node.setAttribute('role','group');node.setAttribute('aria-label',rows[number-1].label);
    node.append(make('strong',rows[number-1].label,'org-flow-heading'));
    if(control)node.append(control);
    node.append(make('span',role,'org-flow-role'));flow.append(node);
    return node;
  }
  return {guidance,flow,card,show};
}
window.enlDocumentEvidence={sequence,guide,prepare,preview,drop,isPdf,complete,label,mark,aggregate,status,
  error:error=>({photo_only:'PDF는 제출할 수 없습니다. 서류를 출력해 현장에 보관하고, 출력물을 촬영한 사진을 올려 주세요.',invalid_file:'출력물을 촬영한 사진파일을 선택해 주세요.',too_large:'파일이 너무 큽니다. 사진은 25MB 이하로 선택해 주세요.'}[error?.message]||'파일을 읽지 못했습니다. 사진파일을 확인해 주세요.')};
// 01 is the reference for every safety document menu. Controllers own API access,
// editor lifetimes and permissions. Shared views only render the scoped list.
function createWorkspace(panel,{title,admin=false,onManage,onFolder,onDocument,describe,state,decorate,intro,summary}){
  const el=make,ns='http://www.w3.org/2000/svg';
  const button=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b};
  const status=text=>{const node=el('p',text,'org-status');node.setAttribute('role','status');return node;};
  const layout=el('div',null,'org-workspace'),rail=el('details',null,'org-rail');
  const railBody=el('nav',null,'org-rail-list'),main=el('div',null,'org-main');
  panel.classList.add('org-panel');
  rail.open=true;railBody.setAttribute('aria-label','사업장별 서류');
  railBody.append(status('사업장 폴더를 불러오는 중입니다.'));
  rail.append(el('summary','사업장 폴더'),el('p','','org-summary'),railBody);
  main.append(status('사업장을 선택해 주세요.'));
  layout.append(rail,main);panel.replaceChildren(typeof title==='string'?el('h2',title):title,layout);
  if(onManage){
    const tools=el('div',null,'org-manage-tools');
    const mobile=el('details',null,'org-mobile-management'), mobileTools=el('div',null,'org-manage-tools');
    mobile.append(el('summary','폴더 관리'),mobileTools);
    layout.before(mobile);
    tools.setAttribute('role','group');tools.setAttribute('aria-label','사업장 폴더 관리');
    for(const [key,title,path] of [
      ['create','생성','M3 8h10M8 3v10'],
      ['rename','수정','m3 10-.5 3.5 3.5-.5 7.5-7.5-3-3L3 10Zm6-6 3 3'],
      ['delete','삭제','M2.5 4.5h11M6 4.5v-2h4v2m-6 0 .7 9h6.6l.7-9M7 7v4m2-4v4']
    ]){
      const b=button(title,()=>onManage(key));b.setAttribute('aria-label','폴더 '+title);b.dataset.folderAction=key;
      const icon=document.createElementNS(ns,'svg'),stroke=document.createElementNS(ns,'path');
      icon.setAttribute('viewBox','0 0 16 16');icon.setAttribute('aria-hidden','true');stroke.setAttribute('d',path);
      icon.append(stroke);b.prepend(icon);tools.append(b);b.disabled=!admin;
      if(key!=='create')b.dataset.needsSite='';
      const mobileButton=button(title,()=>onManage(key,true));
      mobileButton.setAttribute('aria-label','폴더 '+title);mobileButton.dataset.mobileFolderAction=key;
      if(key!=='create')mobileButton.dataset.needsSite='';
      mobileTools.append(mobileButton);mobileButton.disabled=!admin;
    }
    railBody.before(tools);
    tools.querySelectorAll('[data-needs-site]').forEach(b=>b.disabled=true);
    mobileTools.querySelectorAll('[data-needs-site]').forEach(b=>b.disabled=true);
  }
  let managerForm;
  function closeManager(){managerForm?.remove();managerForm=null;}
  function manage(action,mobile,{site,candidates,canLeave,save}){
    if(!admin||!canLeave())return;
    closeManager();
    if(action!=='create'&&!site)return;
    const form=el('form',null,'org-manage');managerForm=form;
    const name=el('input'),select=el('select'),note=status('');
    const submit=el('button',action==='delete'?'폴더 삭제':'저장','org-primary');
    submit.type='submit';name.maxLength=72;name.required=action!=='delete';
    const labeled=(title,control)=>{const label=el('label',title);label.append(control);form.append(label);};
    if(action==='create'){
      labeled('연결할 사업장',select);
      for(const s of candidates)select.add(new Option(s.site_name,s.site_id));
      select.onchange=()=>{name.value=select.selectedOptions[0]?.text||'';};select.onchange();
    }
    if(action!=='delete'){
      labeled('폴더 이름',name);
      if(action==='rename')name.value=site.folder_name||site.site_name;
    }else form.append(status('「'+(site.folder_name||site.site_name)+'」 폴더를 목록에서 숨길까요? 이 메뉴에서만 숨겨지며 폴더를 다시 만들면 기존 이력을 볼 수 있습니다.'));
    if(action==='create'&&!candidates.length){submit.disabled=true;note.textContent='등록된 모든 사업장에 폴더가 있습니다.';}
    form.append(submit,button('취소',closeManager),note);
    (mobile?panel.querySelector('.org-mobile-management .org-manage-tools'):rail.querySelector('.org-manage-tools')).after(form);
    form.onsubmit=async ev=>{
      ev.preventDefault();
      if(form.inert||!canLeave())return;
      const item=action==='create'?candidates.find(s=>s.site_id===select.value):site;
      if(!item)return;
      form.inert=true;
      try{
        await save(item,name.value);
        closeManager();
      }catch(err){
        note.textContent=err.message==='folder_changed'?'다른 사용자가 폴더를 변경했습니다. 다시 불러와 주세요.':'폴더 변경에 실패했습니다. 다시 시도해 주세요.';
      }finally{form.inert=false;}
    };
  }
  const collator=new Intl.Collator('ko-KR',{numeric:true,sensitivity:'base'});
  const name=s=>s.folder_name||s.site_name;
  const sorted=rows=>[...rows].sort((a,b)=>collator.compare(name(a),name(b)));
  function folder(site,compact){
    const b=button('',()=>onFolder(site.site_id,!compact),compact?'org-folder':'org-site-card');
    b.dataset.siteId=site.site_id;
    const work=site.active===false?'closed':state(site);
    b.dataset.status=work;
    const label=site.workLabel||(work==='closed'?'종료':work==='none'?'해당 없음':window.enlDocumentEvidence.status(work));
    b.append(el(compact?'span':'strong',name(site)),el(compact?'small':'span',label,'org-state '+(work==='approved'?'approved':work==='empty'?'pending':['none','closed'].includes(work)?'':'progress')));
    if(!compact)b.setAttribute('aria-label',name(site)+' 서류 메뉴 열기');
    return b;
  }
  function docButton(site,item,compact){
    const {key,label,disabled,schedule,description}=item;
    const b=button('',disabled?null:()=>onDocument(site,key),compact?'':'org-document-card');
    b.disabled=!!disabled;b.dataset.doc=key;b.dataset.owner=site.site_id;
    if(compact){b.textContent=label;b.title=schedule||label;}
    else{
      const heading=el('div',null,'org-document-heading');
      heading.append(el('strong',label));
      if(schedule)heading.append(el('span',schedule,'org-document-schedule'));
      b.append(heading,el('span',description,'org-status'));
    }
    if(item.state&&site.active!==false&&!disabled){
      const approved=item.state==='approved',text=item.statusLabel||window.enlDocumentEvidence.label('',item.state);
      const dot=el('span',approved?'✓':null,'org-document-dot'+(approved?' is-approved':item.state==='empty'?'':' is-progress'));
      dot.setAttribute('role','img');dot.setAttribute('aria-label',text);dot.title=text;
      b.setAttribute('aria-description',text);b.append(dot);
    }
    decorate?.(b,site,item,compact);
    return b;
  }
  function paintRail(rows,selected,doc){
    rail.querySelector('summary').textContent='사업장 폴더 ('+rows.length+')';
    const count=rows.filter(s=>s.active!==false&& !['approved','none'].includes(state(s))).length;
    rail.querySelector('.org-summary').textContent=summary?.(rows)||'서류 승인 미완료 '+count+'곳';
    const scroll=railBody.scrollTop,focus=railBody.contains(document.activeElement)?document.activeElement.dataset:null;
    panel.querySelectorAll('[data-needs-site]').forEach(b=>b.disabled=!admin||!selected);
    railBody.replaceChildren();
    for(const s of sorted(rows)){
      const expanded=s.site_id===selected,b=folder(s,true);
      b.setAttribute('aria-expanded',String(expanded));railBody.append(b);
      if(!expanded)continue;
      const children=el('div',null,'org-submenu');
      children.setAttribute('role','group');children.setAttribute('aria-label',name(s));
      for(const item of describe(s)){
        const sub=docButton(s,item,true);
        if(doc===item.key)sub.setAttribute('aria-current','page');
        children.append(sub);
      }
      railBody.append(children);
    }
    if(focus)Array.from(railBody.querySelectorAll('button')).find(b=>focus.doc?
      b.dataset.doc===focus.doc&&b.dataset.owner===focus.owner:b.dataset.siteId===focus.siteId)?.focus({preventScroll:true});
    railBody.scrollTop=scroll;
  }
  function paintSites(rows){
    const heading=el('div',null,'org-page-title'),grid=el('div',null,'org-site-grid');
    heading.append(el('h3','사업장 목록'),status(intro));
    for(const s of sorted(rows))grid.append(folder(s,false));
    main.replaceChildren(heading,grid);
    if(!rows.length)main.append(status('조회 가능한 사업장 폴더가 없습니다.'));
  }
  function paintDocuments(site){
    const back=button('← 사업장 목록',()=>onFolder(null,true),'org-back');
    const head=el('div',null,'org-page-title'),grid=el('div',null,'org-document-grid');
    head.append(el('h3',name(site)),status('조회할 서류를 선택하세요.'));
    for(const item of describe(site))grid.append(docButton(site,item,false));
    main.replaceChildren(back,head,grid);
    if(!grid.childElementCount)main.append(status('조회 가능한 서류가 없습니다.'));
  }
  return {main,rail,railBody,paintSites,paintRail,paintDocuments,manage,closeManager,get managing(){return !!managerForm}};
}
window.enlDocumentWorkspace=createWorkspace;
let pdfEngine;
const pdfAssets=new URL('assets/vendor/pdfjs-5.6.205/',document.baseURI).href;
window.enlLoadDocumentPdf=()=>{
  // PDF.js 5.6 uses this Map method before rendering even a single page.
  if(!Map.prototype.getOrInsertComputed)Object.defineProperty(Map.prototype,'getOrInsertComputed',{
    configurable:true,writable:true,value(key,create){
      if(!this.has(key))this.set(key,create(key));
      return this.get(key);
    }
  });
  if(!pdfEngine)pdfEngine=import(pdfAssets+'pdf.mjs').then(lib=>{lib.GlobalWorkerOptions.workerSrc=pdfAssets+'pdf.worker.mjs';return lib;}).catch(error=>{pdfEngine=null;throw error;});
  return pdfEngine;
};
function openPdf(source,description,trigger,onReady){
  const host=trigger.closest('.policy-panel,.org-panel');if(!host)return;
  host.querySelector('.enl-photo-viewer')?.close();
  const bytes=Uint8Array.from(atob(source.split(',')[1]),c=>c.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
  const dialog=make('dialog',null,'enl-photo-viewer enl-pdf-viewer'),bar=make('div',null,'enl-photo-toolbar');
  dialog.setAttribute('aria-label',description+' PDF 보기');
  const open=make('a','새 창에서 열기');open.href=url;open.target='_blank';open.rel='noopener noreferrer';open.onclick=()=>onReady?.();
  const download=make('a','PDF 내려받기');download.href=url;download.download=description.replace(/[\\/:*?"<>|]/g,'_')+'.pdf';
  const close=button('닫기',()=>dialog.close());close.autofocus=true;
  bar.append(make('strong','제출된 PDF'),open,download,close);
  const help=make('p','PDF를 불러오는 중입니다.','enl-photo-help');help.setAttribute('role','status');
  const viewport=make('div',null,'enl-photo-viewport enl-pdf-viewport'),canvas=make('canvas');viewport.append(canvas);
  canvas.setAttribute('role','img');
  let loading,pdf,renderTask,pageNumber=1,zoom=1,rendering=false,released=false;
  const pager=make('div',null,'enl-photo-toolbar'),count=make('output','불러오는 중');count.setAttribute('aria-live','polite');
  const previous=button('이전 페이지',()=>{pageNumber--;draw();}),next=button('다음 페이지',()=>{pageNumber++;draw();});
  const smaller=button('축소',()=>{zoom=Math.max(.5,zoom-.25);draw();}),larger=button('확대',()=>{zoom=Math.min(3,zoom+.25);draw();}),fit=button('화면 맞춤',()=>{zoom=1;draw();});
  const controls=[previous,next,smaller,larger,fit];controls.forEach(b=>b.disabled=true);pager.append(previous,count,next,smaller,larger,fit);
  dialog.append(bar,pager,help,viewport);host.append(dialog);
  const cleanup=()=>{if(released)return;released=true;renderTask?.cancel();loading?.destroy()?.catch(()=>{});URL.revokeObjectURL(url);observer.disconnect();};
  const observer=new MutationObserver(()=>{if(!dialog.isConnected)cleanup();});observer.observe(host,{childList:true,subtree:true});
  dialog.addEventListener('close',()=>{cleanup();dialog.remove();if(trigger.isConnected)trigger.focus();},{once:true});
  async function draw(){
    if(released||rendering||!pdf)return;rendering=true;controls.forEach(b=>b.disabled=true);
    try{
      const page=await pdf.getPage(pageNumber);if(released)return;
      const natural=page.getViewport({scale:1}),width=Math.max(240,viewport.clientWidth-24);
      const scale=Math.min(2,width/natural.width)*zoom,view=page.getViewport({scale});
      const density=Math.min(window.devicePixelRatio||1,2,Math.sqrt(16000000/(view.width*view.height)));
      canvas.width=Math.ceil(view.width*density);canvas.height=Math.ceil(view.height*density);
      canvas.style.width=Math.round(view.width)+'px';canvas.style.height=Math.round(view.height)+'px';
      renderTask=page.render({canvasContext:canvas.getContext('2d'),viewport:view,transform:density===1?null:[density,0,0,density,0,0]});
      await renderTask.promise;if(released)return;
      count.textContent=pageNumber+' / '+pdf.numPages+' 페이지';canvas.setAttribute('aria-label',description+' '+pageNumber+' / '+pdf.numPages+' 페이지');
      help.textContent='이전 / 다음 페이지로 전체 내용을 확인하세요. 원본 PDF도 내려받을 수 있습니다.';viewport.scrollTop=0;viewport.scrollLeft=0;
      onReady?.();page.cleanup();
    }catch(error){if(!released)help.textContent='PDF를 표시하지 못했습니다. 새 창에서 열거나 내려받아 확인하세요.';}
    finally{rendering=false;if(!released){previous.disabled=!pdf||pageNumber<=1;next.disabled=!pdf||pageNumber>=pdf.numPages;smaller.disabled=!pdf||zoom<=.5;larger.disabled=!pdf||zoom>=3;fit.disabled=!pdf;}}
  }
  dialog.showModal();
  (async()=>{
    try{
      const lib=await window.enlLoadDocumentPdf();if(released)return;
      loading=lib.getDocument({data:bytes,isEvalSupported:false,cMapUrl:pdfAssets+'cmaps/',cMapPacked:true,standardFontDataUrl:pdfAssets+'standard_fonts/',wasmUrl:pdfAssets+'wasm/'});
      pdf=await loading.promise;if(released)return;await draw();
    }catch(error){if(!released)help.textContent=error?.name==='PasswordException'?'암호가 있는 PDF입니다. 새 창에서 열거나 내려받아 확인하세요.':'PDF를 표시하지 못했습니다. 새 창에서 열거나 내려받아 확인하세요.';}
  })();
}
window.enlOpenDocumentPhoto=(source,description,trigger,onReady)=>{
  if(isPdf(source)){openPdf(source,description,trigger,onReady);return;}
  const host=trigger.closest('.policy-panel,.org-panel');
  if(!host)return;
  host.querySelector('.enl-photo-viewer')?.close();
  const dialog=make('dialog',null,'enl-photo-viewer');
  dialog.setAttribute('aria-label',description+' 확대 보기');
  const toolbar=make('div',null,'enl-photo-toolbar'),viewport=make('div',null,'enl-photo-viewport');
  const image=make('img');image.alt=description;image.draggable=false;
  image.tabIndex=0;image.setAttribute('role','button');
  const label=make('output','불러오는 중');label.setAttribute('aria-live','polite');
  let scale=1,fit=true;
  function resize(){
    if(!image.naturalWidth)return;
    image.style.width=fit?'100%':Math.round(image.naturalWidth*scale)+'px';
    image.style.height=fit?'100%':'auto';
    image.style.objectFit=fit?'contain':'initial';
    image.style.cursor=fit?'zoom-in':'zoom-out';
    image.setAttribute('aria-label',fit?'사진 클릭하여 원본 크기로 확대':'사진 클릭하여 화면에 맞추기');
    label.textContent=fit?'화면 맞춤':Math.round(scale*100)+'%';
    smaller.disabled=!fit&&scale<=.1;larger.disabled=!fit&&scale>=4;
    original.disabled=fitted.disabled=false;
  }
  function zoom(delta){
    if(!image.naturalWidth)return;
    if(fit)scale=Math.min(viewport.clientWidth/image.naturalWidth,viewport.clientHeight/image.naturalHeight);
    fit=false;scale=Math.max(.1,Math.min(4,scale+delta));resize();
  }
  function showFit(){fit=true;viewport.scrollTo(0,0);resize()}
  function showOriginal(){fit=false;scale=1;viewport.scrollTo(0,0);resize()}
  const smaller=button('축소',()=>zoom(-.25)),larger=button('확대',()=>zoom(.25));
  const original=button('원본 크기',showOriginal),fitted=button('화면 맞춤',showFit);
  const close=button('닫기',()=>dialog.close());close.autofocus=true;
  for(const control of [smaller,larger,original,fitted])control.disabled=true;
  image.onclick=()=>fit?showOriginal():showFit();
  image.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();image.click()}};
  toolbar.append(make('strong','게시 사진 확대 보기'),smaller,label,larger,original,fitted,close);
  viewport.tabIndex=0;viewport.setAttribute('aria-label','확대한 사진은 스크롤하여 다른 부분을 확인할 수 있습니다.');
  viewport.append(image);
  const help=make('p','사진을 누르면 원본 크기로 확대됩니다. 확대 버튼과 스크롤로 날짜와 글씨를 확인하세요.','enl-photo-help');
  dialog.append(toolbar,help,viewport);
  dialog.addEventListener('close',()=>{dialog.remove();if(trigger.isConnected)trigger.focus()},{once:true});
  // Native modal top layer keeps the viewer separate from the document layout.
  // Keeping it inside the workspace also removes the photo on navigation/logout.
  host.append(dialog);
  image.onload=resize;
  image.onerror=()=>{help.textContent='사진을 불러오지 못했습니다. 닫은 뒤 다시 열어 주세요.';label.textContent='불러오기 실패';};
  dialog.showModal();image.src=source;
};
})();
