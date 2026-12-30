/* Integrated home: transparent illustration atlas, vector pictograms and existing scoped routes. */
(()=>{
 'use strict';
 const homeFeedLimit=4;
 const safe=v=>esc(String(v??''));
 const api=(body,timeout)=>window.enlIncidentApi({...body,actor:window.enlCurrentActor()},timeout);

 // Board rich text is serialized to an allowlisted document, never stored as raw HTML.
 const boardTags=new Set('p div br strong b em i u s h1 h2 h3 hr ul ol li a img table tbody tr td th span'.split(' '));
 const boardPinned=x=>x.pinned??(x.label==='important');
 function boardMediaIcons(item,files){
  const inline=new Set();
  function scan(nodes){for(const n of Array.isArray(nodes)?nodes:[]){
   if(typeof n.text==='string'||!boardTags.has(n.tag))continue;
   if(n.tag==='img'&&n.assetId)inline.add(n.assetId);scan(n.children);
  }}
  scan(item.document);
  const assetIds=files?files.map(f=>f.id):(item.asset_ids||[]);
  const attached=!!item.alert_video||!!item.file_name||assetIds.some(id=>!inline.has(id));
  const icon=(kind,label,path)=>'<span class="hub-post-indicator" data-post-media="'+kind+'" role="img" aria-label="'+label+'" title="'+label+'"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg></span>';
  const images=inline.size?icon('image','본문 이미지 있음','<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/>'):'';
  const disk=attached?icon('attachment','첨부파일 있음','<path d="M5 3h12l4 4v14H3V3h2Z"/><path d="M7 3v6h10V3M7 21v-8h10v8M14 5v2"/>'):'';
  return images||disk?'<span class="hub-post-indicators">'+images+disk+'</span>':'';
 }
 function boardColor(value){
  if(/^#[0-9a-f]{6}$/i.test(value))return value.toLowerCase();
  const rgb=(value||'').match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
  return rgb?'#'+rgb.slice(1).map(v=>Number(v).toString(16).padStart(2,'0')).join(''):null;
 }
 function boardNodes(root){return [...root.childNodes].flatMap(n=>{
  if(n.nodeType===3)return [{text:n.textContent}];if(n.nodeType!==1)return [];
  const raw=n.tagName.toLowerCase();if(['script','style','iframe','object','embed','svg','template'].includes(raw))return [];
  const tag=({font:'span',strike:'s',mark:'span'})[raw]||raw;if(tag==='img')return n.dataset.assetId?[{tag,assetId:n.dataset.assetId}]:[];
  const children=boardNodes(n);if(!boardTags.has(tag))return children;
  const out={tag,children};if(tag==='a'){try{const u=new URL(n.getAttribute('href'));if(!['https:','http:'].includes(u.protocol))return children;out.href=u.href}catch{return children}}
  if(['left','center','right'].includes(n.style.textAlign))out.align=n.style.textAlign;
  const size=parseInt(n.style.fontSize)||[0,12,14,16,18,24,32][Number(n.getAttribute('size'))];if([12,14,16,18,24,32].includes(size))out.size=size;
  const color=boardColor(n.style.color||n.getAttribute('color'));if(color)out.color=color;
  const highlight=boardColor(n.style.backgroundColor)||(raw==='mark'?'#ffe471':null);if(highlight)out.highlight=highlight;
  if([1.2,1.5,1.8,2].includes(Number(n.style.lineHeight)))out.lineHeight=Number(n.style.lineHeight);
  return [out];
 });}
 function boardRender(nodes,root,images={}){for(const n of nodes||[]){
  if(typeof n.text==='string'){root.append(document.createTextNode(n.text));continue}if(!boardTags.has(n.tag))continue;
  const e=document.createElement(n.tag);if(n.tag==='img'){e.dataset.assetId=n.assetId;e.alt='본문 이미지';if(images[n.assetId])e.src=images[n.assetId];}
  if(n.tag==='a'){try{const u=new URL(n.href);if(['https:','http:'].includes(u.protocol)){e.href=u.href;e.target='_blank';e.rel='noopener noreferrer'}}catch{}}
  if(['left','center','right'].includes(n.align))e.style.textAlign=n.align;
  if([12,14,16,18,24,32].includes(n.size))e.style.fontSize=n.size+'px';if(/^#[0-9a-f]{6}$/i.test(n.color))e.style.color=n.color;
  if(/^#[0-9a-f]{6}$/i.test(n.highlight))e.style.backgroundColor=n.highlight;
  if([1.2,1.5,1.8,2].includes(n.lineHeight))e.style.lineHeight=n.lineHeight;
  boardRender(n.children,e,images);root.append(e);
 }}
 function boardBlob(file){return URL.createObjectURL(new Blob([Uint8Array.from(atob(file.base64),c=>c.charCodeAt(0))],{type:file.mime||'application/octet-stream'}));}
 function boardEditor(form,item,assets,urls){
  const text=form.elements.body;const wrapper=document.createElement('div');wrapper.className='hub-rich-editor';
  wrapper.innerHTML='<span class="board-field-caption">내용</span><div class="hub-editor-toolbar" role="toolbar" aria-label="본문 서식"></div><div class="hub-editor-content" contenteditable="true" role="textbox" aria-label="게시글 내용" aria-multiline="true"></div><label class="hub-file-drop">파일을 끌어다 놓거나 선택하세요 (본문 사진 포함 최대 5개, 각 5MB, 합계 10MB)<input type="file" multiple data-board-files accept=".pdf,.xlsx,.xls,.doc,.docx,.ppt,.pptx,.hwp,.hwpx,.zip,.jpg,.jpeg,.png"></label><div data-board-assets></div>';
  text.parentElement.after(wrapper);text.parentElement.hidden=true;
  const editor=wrapper.querySelector('[contenteditable]'),toolbar=wrapper.querySelector('[role=toolbar]'),list=wrapper.querySelector('[data-board-assets]'),note=form.querySelector('[role=status]');
  if(item.document)boardRender(item.document,editor,urls);else editor.textContent=item.body||'';
  function bodyImageIds(){return new Set(Array.from(editor.querySelectorAll('img[data-asset-id]'),img=>img.dataset.assetId))}
  const inlineIds=bodyImageIds();
  function filesForSave(){
   const used=bodyImageIds();
   return assets.filter(file=>!inlineIds.has(file.id)||used.has(file.id));
  }
  let selection=null;
  function remember(){
   const sel=window.getSelection();
   if(sel?.rangeCount&&editor.contains(sel.anchorNode)&&editor.contains(sel.focusNode))selection=sel.getRangeAt(0).cloneRange();
  }
  function restore(){
   editor.focus();
   const sel=window.getSelection();
   if(selection&&editor.contains(selection.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(selection)}
   else if(!editor.contains(sel.anchorNode)){const range=document.createRange();range.selectNodeContents(editor);range.collapse(false);sel.removeAllRanges();sel.addRange(range)}
  }
  for(const event of ['keyup','mouseup','touchend','input','focusout'])editor.addEventListener(event,remember);
  function command(cmd,value){restore();document.execCommand(cmd,false,value);remember()}
  const group=()=>{const g=document.createElement('span');g.className='board-tool-group';toolbar.append(g);return g};
  function button(parent,label,icon,run){
   const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.textContent=icon;
   b.onmousedown=e=>e.preventDefault();b.onclick=run;parent.append(b);return b;
  }
  function select(parent,label,options,onchange,initial){
   const el=document.createElement('select');el.title=label;el.setAttribute('aria-label',label);
   for(const [value,caption] of options)el.add(new Option(caption,value));
   el.value=initial;el.onchange=()=>onchange(el.value);parent.append(el);return el;
  }
  for(const controls of [
   [['실행 취소','↶','undo'],['다시 실행','↷','redo']],
   [['제목 1','H₁','formatBlock','h1'],['제목 2','H₂','formatBlock','h2'],['제목 3','H₃','formatBlock','h3'],['일반 문단','¶','formatBlock','p']],
   [['굵게','B','bold'],['기울임','Ⅰ','italic'],['밑줄','U','underline'],['취소선','S','strikeThrough']],
   [['왼쪽 정렬','≡','justifyLeft'],['가운데 정렬','≡','justifyCenter'],['오른쪽 정렬','≡','justifyRight']],
   [['글머리 목록','• ☰','insertUnorderedList'],['번호 목록','1. ☰','insertOrderedList'],['구분선','―','insertHorizontalRule']]
  ]){
   const g=group();for(const [label,icon,cmd,value] of controls){const b=button(g,label,icon,()=>command(cmd,value));b.dataset.command=cmd;
    if(cmd.startsWith('justify'))b.innerHTML='<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M1 3h14M'+({justifyLeft:1,justifyCenter:4,justifyRight:7}[cmd])+' 6h8M1 9h14M'+({justifyLeft:1,justifyCenter:4,justifyRight:7}[cmd])+' 12h8" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
   }
  }
  const colors=group();
  for(const [name,cmd,def,icon] of [['글자색','foreColor','#183651','A'],['형광펜','hiliteColor','#ffe471','▰']]){
   const label=document.createElement('label');label.className='board-color';label.title=name;label.textContent=icon;
   const input=document.createElement('input');input.type='color';input.value=def;input.setAttribute('aria-label',name);
   input.onchange=()=>command(cmd,input.value);
   const apply=button(colors,name+' 적용',icon,()=>command(cmd,input.value));apply.style.borderBottomColor=def;
   input.addEventListener('change',()=>{apply.style.borderBottomColor=input.value});label.textContent='▾';label.append(input);colors.append(label);
  }
  const fonts=group(),sizes=[12,14,16,18,24,32];
  select(fonts,'글자 크기',sizes.map(n=>[String(n),n+'px']),v=>command('fontSize',String(sizes.indexOf(Number(v))+1)),'14');
  select(fonts,'줄 간격',[['1.2','1.2줄'],['1.5','1.5줄'],['1.8','1.8줄'],['2','2줄']],v=>{
   restore();let range=window.getSelection().getRangeAt(0);
   let blocks=[...editor.querySelectorAll('p,div,h1,h2,h3,li,td,th')].filter(b=>range.intersectsNode(b));
   if(!blocks.length){command('formatBlock','p');range=window.getSelection().getRangeAt(0);blocks=[...editor.querySelectorAll('p')].filter(b=>range.intersectsNode(b))}
   for(const block of blocks)block.style.lineHeight=v;remember();
  },'1.8');
  const inserts=group();
  const table=select(inserts,'표 삽입',[['','▦ 표'],['2x2','2 × 2'],['3x3','3 × 3'],['4x3','4 × 3']],v=>{
   if(!v)return;const [rows,cols]=v.split('x').map(Number);
   command('insertHTML','<table><tbody>'+('<tr>'+'<td><br></td>'.repeat(cols)+'</tr>').repeat(rows)+'</tbody></table><p><br></p>');table.value='';
  },'');
  const imagePicker=document.createElement('input');imagePicker.type='file';imagePicker.accept='image/jpeg,image/png';imagePicker.hidden=true;wrapper.append(imagePicker);
  button(inserts,'본문 이미지 삽입','사진 삽입',()=>imagePicker.click());
  imagePicker.onchange=async()=>{
   if([...imagePicker.files].some(f=>!/[.](jpe?g|png)$/i.test(f.name))){note.textContent='본문 사진은 JPG 또는 PNG 파일을 선택하세요.';imagePicker.value='';return}
   const added=await addFiles([...imagePicker.files],true);imagePicker.value='';if(added?.length){const a=added[0];command('insertHTML','<img data-asset-id="'+a.id+'" src="'+urls[a.id]+'" alt="본문 이미지">');paint()}};
  const source=document.createElement('textarea');source.className='board-source';source.hidden=true;source.setAttribute('aria-label','본문 HTML 소스');editor.after(source);
  function applySource(){
   if(source.hidden)return;
   const template=document.createElement('template');template.innerHTML=source.value;
   const nodes=boardNodes(template.content);editor.replaceChildren();boardRender(nodes,editor,urls);
   source.hidden=true;editor.hidden=false;selection=null;
   for(const id of bodyImageIds())inlineIds.add(id);
   paint();
   for(const el of toolbar.querySelectorAll('button,select,input'))el.disabled=false;
   toggle.setAttribute('aria-pressed','false');
  }
  const toggle=button(inserts,'HTML 소스 편집','</>',()=>{
   if(!source.hidden){applySource();editor.focus();return}
   const clean=document.createElement('div');boardRender(boardNodes(editor),clean);source.value=clean.innerHTML;
   editor.hidden=true;source.hidden=false;
   for(const el of toolbar.querySelectorAll('button,select,input'))el.disabled=el!==toggle;
   toggle.setAttribute('aria-pressed','true');source.focus();
  });
  editor.addEventListener('paste',e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'))});
  editor.addEventListener('drop',e=>e.preventDefault());
  const dialog=form.closest('dialog');
  const attachmentCount=document.createElement('span');
  attachmentCount.className='board-attachment-count';attachmentCount.setAttribute('role','status');
  dialog.querySelector('header button').before(attachmentCount);
  function paint(){
   const downloads=assets.filter(file=>!inlineIds.has(file.id));
   attachmentCount.textContent=downloads.length?'첨부 '+downloads.length+'개':'';
   list.replaceChildren();for(const f of downloads){const line=document.createElement('div');line.className='hub-asset-row';const name=document.createElement('span');name.textContent=f.name;line.append(name);
   if(f.mime?.startsWith('image/')){const b=document.createElement('button');b.type='button';b.textContent='본문에 넣기';b.onclick=()=>{applySource();const p=document.createElement('p');p.style.textAlign='center';boardRender([{tag:'img',assetId:f.id}],p,urls);editor.append(p);inlineIds.add(f.id);paint()};line.append(b)}
   const remove=document.createElement('button');remove.type='button';remove.textContent='제외';remove.onclick=()=>{applySource();assets.splice(assets.indexOf(f),1);editor.querySelectorAll('img').forEach(n=>{if(n.dataset.assetId===f.id)n.remove()});paint()};line.append(remove);list.append(line);
  }}paint();
  const picker=wrapper.querySelector('[data-board-files]'),drop=picker.closest('label');
  async function addFiles(selected,inline=false){
   if(!selected.length||picker.disabled)return;
   picker.disabled=true;form.dataset.filesPending='true';form.querySelector('[type=submit]').disabled=true;
   try{const current=filesForSave();if(current.length+selected.length>5||current.reduce((n,f)=>n+f.size,0)+selected.reduce((n,f)=>n+f.size,0)>10485760)throw Error();
    const added=[];for(const f of selected){if(!f.size||f.size>5242880||f.name.length>180||!/[.](pdf|xlsx?|docx?|pptx?|hwpx?|zip|jpe?g|png)$/i.test(f.name))throw Error();
     const base64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(f)});
     const a={id:crypto.randomUUID(),name:f.name,size:f.size,base64,mime:/\.png$/i.test(f.name)?'image/png':/\.jpe?g$/i.test(f.name)?'image/jpeg':'application/octet-stream'};added.push(a);
    }
    if(!form.closest('dialog')?.open)return;for(const a of added){assets.push(a);if(inline)inlineIds.add(a.id);urls[a.id]=boardBlob(a)}paint();note.textContent='';return added;
   }catch{note.textContent='파일은 최대 5개, 각 5MB, 합계 10MB이며 지원 형식이어야 합니다.'}finally{delete form.dataset.filesPending;form.querySelector('[type=submit]').disabled=false;picker.disabled=false;picker.value=''}
  }
  picker.onchange=()=>addFiles([...picker.files]);
  picker.id='board-files-'+crypto.randomUUID();
  dialog.dataset.attachmentInput=picker.id;
  const files=form.querySelector('[data-file-section]');files.append(drop,list);
  return {editor,applySource,filesForSave};
 }
 const paths={arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',calendar:'<rect x="3" y="5" width="18" height="17" rx="2"/><path d="M7 2v6m10-6v6M3 11h18M7 15h2m3 0h2m3 0h1M7 18h2m3 0h2"/>',notice:'<path d="M3 10h5l11-6v16L8 14H3zM7 14l2 7h3l-2-6M22 9v6"/>',clock:'<circle cx="12" cy="13" r="9"/><path d="M9 1h6m-3 3v9l4 2"/>',file:'<path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8m-8 4h6"/>',grid:'<rect x="2" y="2" width="8" height="8" rx="2"/><rect x="14" y="2" width="8" height="8" rx="2"/><rect x="2" y="14" width="8" height="8" rx="2"/><rect x="14" y="14" width="8" height="8" rx="2"/>'};
 Object.assign(paths,{
  approvals:'<path d="M11 4H4v17h17v-9M9 16l1-5L19 2l3 3-9 9zM17 4l3 3"/>',
  bell:'<path d="M18.5 9a6.5 6.5 0 0 0-13 0c0 4.7-.7 6.3-2.1 8.2a.8.8 0 0 0 .7 1.3h15.8a.8.8 0 0 0 .7-1.3c-1.4-1.9-2.1-3.5-2.1-8.2Z"/><path d="M10 21a2.3 2.3 0 0 0 4 0M12 2.5v-1"/>',
  person:'<circle cx="12" cy="8" r="4" fill="currentColor" stroke="none"/><path d="M3 21c.6-4.7 4.1-7.2 9-7.2s8.4 2.5 9 7.2" fill="currentColor" stroke="none"/>',
  grid:'<rect x="2" y="2" width="8" height="8" rx="1.5" fill="#244479" stroke="none"/><rect x="14" y="2" width="8" height="8" rx="1.5" fill="#31598e" stroke="none"/><rect x="2" y="14" width="8" height="8" rx="1.5" fill="#2373ff" stroke="none"/><rect x="14" y="14" width="8" height="8" rx="1.5" fill="#1555ed" stroke="none"/>'
 });
 const svg=(key,extra={})=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[key]||extra[key]||paths.file)+'</svg>';
 // A compact vector vocabulary for navigation, separate from the large card illustrations.
 const sidebarKeys=new Set('home incident risk tbm organization training safety-card budget health training-new-hire training-regular training-msds training-special-substance training-special-flammable msds support system policy law voice emergency ppe ergonomics rules favorites history approvals notices documents dashboard bulletins schedule'.split(' '));
 function sidebarIcon(key,custom){
  const id=sidebarKeys.has(key)?key:'module';
  const use=key==='personnel'?'<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a7 6 0 0 1 13-3M19 12v9m-4.5-4.5h9"/>':'<use href="assets/sidebar-outline-r188.svg#'+id+'"/>';
  const glyph=custom?'<g transform="translate(0 1) scale(.74)">'+use+'</g><text x="23" y="22" text-anchor="end" font-family="system-ui,sans-serif" font-size="10" font-weight="800" fill="currentColor" stroke="none">'+custom+'</text>':use;
  return '<svg class="hub-nav-picto" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+glyph+'</svg>';
 }
 const descriptions={incident:'사고 발생 시<br>신속한 보고 및 관리',risk:'작업 공정별 위험요인<br>발굴 및 개선관리',tbm:'작업 전 안전회의<br><span>(Tool Box Meeting) 관리</span>',organization:'안전보건 조직 및<br>역할 책임 관리',training:'법정 직무 특별교육의<br>계획, 운영, 이력관리',msds:'화학물질정보<br>(MSDS) 등록 관리',support:'업무 기록, 알림센터 등<br>공통업무 지원',system:'사용자, 권한, 코드,<br>환경설정 등 시스템 운영'};
 const safetyIcons={policy:'방침과 목표',law:'법령 요지',voice:'의견 청취',emergency:'비상 대응',ppe:'보호구',ergonomics:'근골격계 조사',rules:'관리규정'};
 Object.assign(descriptions,{policy:'방침 및 추진 목표',law:'주요 법령 확인',voice:'의견 접수 및 조치',emergency:'비상계획 및 훈련',ppe:'지급 내역 및 점검',ergonomics:'부담작업 조사',rules:'규정 및 개정 이력'});
 const seoulDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'});
 const seoulTime=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const day=d=>seoulDay.format(d||new Date());
 const time=v=>v?seoulTime.format(new Date(v)):'';
 const date=v=>v?day(new Date(v)).replaceAll('-','.'):'';
 function relative(v){const t=Date.parse(v);if(!Number.isFinite(t))return '';const m=Math.max(0,Math.floor((Date.now()-t)/60000));return m<1?'방금 전':m<60?m+'분 전':m<1440?Math.floor(m/60)+'시간 전':date(v)}
 function dialog(host,title){const d=document.createElement('dialog');d.className='hub-dialog';d.innerHTML='<header><h2>'+safe(title)+'</h2><button type="button" aria-label="닫기">×</button></header><div class="hub-dialog-body"></div>';host.append(d);d.querySelector('header button').onclick=()=>d.close();d.onclose=()=>d.remove();d.showModal();return d;}
 const artworkCells={incident:0,risk:1,tbm:2,organization:3,training:4,msds:5,support:6,system:7};
 let artworkImage,stopArtwork=()=>{};
 function loadArtwork(){
  if(!artworkImage)artworkImage=new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>{artworkImage=null;reject(new Error('artwork_load_failed'))};im.src='assets/hub-icons-r43.png'});
  return artworkImage;
 }
 function renderArtwork(host){
  stopArtwork();let stopped=false,frame=0,observer,ratioQuery;
  const nodes=Array.from(host.querySelectorAll('.hub-art:not(.hub-shortcut-art)'));
  if(!nodes.length)return;
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(paint)};
  function watchRatio(){ratioQuery?.removeEventListener('change',onRatio);ratioQuery=matchMedia('(resolution: '+(window.devicePixelRatio||1)+'dppx)');ratioQuery.addEventListener('change',onRatio)}
  function onRatio(){watchRatio();schedule()}
  async function paint(){
   let im;try{im=await loadArtwork()}catch{return}
   if(stopped||!host.isConnected)return;
   const dpr=window.devicePixelRatio||1,cell=im.naturalWidth/3;
   // Keep both hover steps on physical pixels at fractional screen scales.
   host.style.setProperty('--hub-hover-lift',(-2*Math.max(1,Math.round(dpr))/dpr)+'px');
   for(const node of nodes){
    if(!node.isConnected)continue;
    const key=Object.keys(artworkCells).find(k=>node.classList.contains('hub-art-'+k));if(key===undefined)continue;
    const width=node.getBoundingClientRect().width;if(!width)continue;
    const physical=Math.max(1,Math.round(width*dpr)),size=physical/dpr;
    const pixels=Math.max(physical,Math.round(size*2)); // At least 2x sampling, including ordinary desktop displays.
    let canvas=node.querySelector('canvas');if(!canvas){canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');node.append(canvas)}
    canvas.width=pixels;canvas.height=pixels;
    const ctx=canvas.getContext('2d');if(!ctx)continue;
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    const n=artworkCells[key];ctx.drawImage(im,(n%3)*cell,Math.floor(n/3)*cell,cell,cell,0,0,pixels,pixels);
    // Align the finished bitmap to physical pixels; avoid a transformed raster layer.
    node.classList.add('hub-art-ready');const rect=node.getBoundingClientRect();
    canvas.style.width=size+'px';canvas.style.height=size+'px';
    canvas.style.left=(Math.round(rect.left*dpr)/dpr-rect.left)+'px';
    canvas.style.top=(Math.round((rect.top-size/2)*dpr)/dpr-rect.top)+'px';
   }
  }
  if(typeof ResizeObserver==='function'){
   observer=new ResizeObserver(schedule);
   nodes.forEach(n=>{observer.observe(n);if(n.parentElement)observer.observe(n.parentElement)});
  }
  window.addEventListener('resize',schedule);watchRatio();schedule();
  stopArtwork=()=>{stopped=true;cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener('resize',schedule);ratioQuery?.removeEventListener('change',onRatio)};
 }
 function decorateCard(row,m,support){if(support&&m.key!=='system')return;
  const b=row.querySelector('.platform-card'),icon=b.querySelector('.platform-icon');icon.className='hub-art hub-art-'+m.key;icon.replaceChildren();
  if(m.key==='incident'||m.key==='tbm')icon.classList.add('hub-shortcut-art');
  const art=m.iconKey||m.key;
  if(Object.hasOwn(safetyIcons,art)){
   row.classList.add('hub-safety-card');
   icon.className='hub-art hub-safety-art';
   const img=document.createElement('img');img.src='assets/safety-cards/'+art+'.webp';img.alt='';img.width=320;img.height=320;icon.append(img);
  }
  if(row.dataset.state==='live' && row.dataset.on==='true')b.querySelector('small').textContent='운영중';
  b.querySelector('strong').classList.add('hub-card-title');
  b.insertAdjacentHTML('beforeend','<span class="hub-card-description">'+(descriptions[m.key]||'')+'</span><span class="hub-card-arrow" aria-hidden="true">'+svg('arrow')+'</span>');
 }
 const bannerNotices={
  welcome:['286f859b-4f6d-497a-b086-c2286a266f01','통합홈 이용 안내'],
  opening:['286f859b-4f6d-497a-b086-c2286a266f02','시스템 오픈 및 이용 문의'],
  health:['286f859b-4f6d-497a-b086-c2286a266f03','건강검진 대상 확인 및 예약'],
  fire:['286f859b-4f6d-497a-b086-c2286a266f04','골프장 화재예방 점검'],
  report:['286f859b-4f6d-497a-b086-c2286a266f05','사고 발생 즉시 보고']
 };
 function inspectionLink(href){
    let url;try{url=new URL(href)}catch{return null;}
    if(!url.pathname.endsWith('/stable412.html'))return null;
    const params=url.searchParams;
    if(params.getAll('enlRoute').length!==1||params.get('enlRoute')!=='organization')return null;
    if(params.getAll('site').length!==1||params.getAll('doc').length!==1)return null;
    const site=params.get('site'),doc=params.get('doc');
    if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(site)||!['chart','appointment','certificate'].includes(doc))return null;
    return {key:'organization',site,doc};
  }
 function mount(host,u,{go,icons,names,featureName,manageCards}){
  const admin=u.role==='safety',userKey=JSON.stringify([u.id||u.personnelId,u.role,u.siteId||'']);let catalog=null,content={notices:[],events:[],favorites:[]},loaded=false,contentError='',recent=[],recentError='',busy=false;
  const fieldAccount=['field','worker'].includes(u.role);
  const sameUser=()=>{const a=currentUser?.();return a&&JSON.stringify([a.id||a.personnelId,a.role,a.siteId||''])===userKey&&host.isConnected};
  const action=(key,label,cls='')=>'<button type="button" class="'+cls+'" data-hub="'+key+'"'+(key==='notifications'?' aria-label="알림센터"':key==='menu'?' aria-label="메뉴 열기"':key==='search'?' aria-label="통합검색"':'')+'>'+label+'</button>';
  const panel=(key,title,icon,more)=>'<section class="hub-panel hub-'+key+'"><header><h2>'+svg(icon,icons)+title+'</h2>'+action(key,more||'더보기 ›')+'</header><div data-list="'+key+'"><p class="hub-empty">불러오는 중입니다.</p></div></section>';
  host.innerHTML='<aside class="hub-sidebar"><div class="hub-logo"><img class="hub-wordmark" src="assets/brand/enl-official.png" width="834" height="415" alt="이앤엘 Eighteen &amp; Life"></div><nav aria-label="통합시스템 메뉴"></nav><section class="hub-favorites"><header><h2>'+sidebarIcon('favorites')+'즐겨찾기</h2>'+action('favorites','＋')+'</header><div></div></section><div class="hub-sidebar-wave" aria-hidden="true"></div></aside><button class="hub-sidebar-backdrop" type="button" data-hub="close-menu" aria-label="메뉴 닫기"></button><div class="hub-middle hub-home-content">'+
    '<section class="hub-panel home-inbox" aria-label="내 결재 대기" data-state="loading">'+
     '<header><h2>'+sidebarIcon('approvals')+'내 결재 대기 <span hidden></span></h2>'+
      '<div class="home-inbox-tools">'+
      '<button type="button" data-mine hidden>내 목록 ›</button>'+
      (admin?'<button type="button" data-all-approvals hidden>전체 <span>대기 </span><b></b>›</button>':'')+
      '<button type="button" data-retry-inbox hidden>다시 조회</button></div></header>'+
     '<div class="home-inbox-body"><p role="status">결재 목록을 확인하고 있습니다.</p>'+
      '<button type="button" data-inbox-page="-1" aria-label="이전 결재 목록" hidden>‹</button>'+
      '<div class="home-inbox-list" aria-live="polite"></div>'+
      '<button type="button" data-inbox-page="1" aria-label="다음 결재 목록" hidden>›</button></div></section>'+
    '<div class="home-agenda">'+panel('schedule','월간 일정','calendar','일정관리 ›')+
    panel('bulletins','공지사항','notice')+panel('incidentAlerts','사고알리미','incident')+'</div>'+
    '<section class="hub-features"><header class="hub-section-heading"><h2>'+svg('grid')+'주요 업무기능</h2><p>안전보건 업무를 한 곳에서 통합 관리하세요.</p>'+action('guide','ⓘ 모듈 안내')+(admin?action('manage-cards','카드 관리','hub-card-manager')+action('edit','편집','hub-edit-toggle'):'')+'</header><div class="platform-modules feature-list"></div></section></div><p class="hub-status" role="status" aria-live="polite"></p><section class="hub-support hub-tool-panel" hidden><h2>공통업무지원서비스</h2>'+panel('recent','최근 업무 기록','clock')+'<section class="platform-services feature-list"><div class="platform-grid"></div></section></section><section class="hub-module-preview hub-tool-panel" hidden><h2></h2><p>이 업무의 세부 기능은 구현 중입니다.</p></section>';
  const area=host.querySelector('.platform-modules'),services=host.querySelector('.platform-services .platform-grid'),status=host.querySelector('.hub-status');
  const recentLink=host.querySelector('[data-hub=recent]');
  recentLink.closest('section').hidden=recentLink.hidden=!window.enlHistoryAvailable?.(u);
  recentLink.dataset.recentHistory='';recentLink.dataset.historyScope='all';
  function bindHeader(){
   const topbar=host.closest('.app-shell')?.querySelector('.topbar');
   if(!topbar)return;
   cleanup();
   const avatar=topbar.querySelector('.user-chip .avatar');
   if(avatar)avatar.innerHTML=svg('person');
   topbar.querySelector('.user-chip')?.setAttribute('aria-label',(u.name||'사용자')+' 계정 메뉴');
   topbar.querySelector('.topbar-tools').insertAdjacentHTML('beforeend',action('search',svg('search')+'<span>업무, 문서, 교육, 사고 등 통합검색</span><kbd>Ctrl + K</kbd>','hub-search')+action('notifications',svg('bell'),'hub-bell'));
   topbar.querySelector('.brand').insertAdjacentHTML('beforebegin',action('menu','☰','hub-mobile-menu'));
   topbar.querySelectorAll('[data-hub]').forEach(b=>b.onclick=()=>dispatch(b.dataset.hub));
  }
  bindHeader();
  function items(){return catalog?[...catalog.modules,...catalog.services]:[];}
  const entry=key=>items().find(x=>x.key===key);
  const canBrowseDocuments=['field','safety','manager','executive'].includes(u.role);
  // Document taxonomy is a navigation label, independent of module rollout and permissions.
  const documentSections=[
    {key:'organization',displayName:'01. 안전보건 조직'},
    {key:'policy',displayName:'02. 안전보건 경영방침 및 목표'},
    {key:'law',displayName:'03. 산업안전보건법령 요지'},
    {key:'budget',displayName:'04. 안전보건관리 예산편성 및 집행'},
    {key:'training',displayName:'05. 교육관리',children:[
      {key:'training-new-hire',displayName:'05-1. 신규 채용 시 교육'},
      {key:'training-regular',displayName:'05-2. 정기 안전보건 교육'},
      {key:'training-msds',displayName:'05-3. 물질안전보건 교육'},
      {key:'training-special-substance',displayName:'05-4. 특별안전보건교육(물질)'},
      {key:'training-special-flammable',displayName:'05-5. 특별안전보건교육(인화성액체)'}
    ]},
    {key:'msds',displayName:'06. 물질안전보건자료'},
    {key:'voice',displayName:'07. 종사자 의견 청취'},
    {key:'risk',displayName:'08. 위험성 평가'},
    {key:'emergency',displayName:'09. 비상사태 대비 및 대응'},
    {key:'incident',displayName:'10. 사고관리'},
    {key:'ppe',displayName:'11. 보호구 지급 및 관리'},
    {key:'ergonomics',displayName:'12. 근골격계 유해위험요인조사'},
    {key:'health',displayName:'13. 근로자 건강진단'}
  ];
  function documentMenuItems(){
    if(!catalog)return [];
    const standard=documentSections.filter(m=>!catalog.omitted?.includes(m.key));
    const known=new Set(documentSections.map(m=>m.key));
    const extras=(catalog.documentMenus||[]).filter(m=>!known.has(m.key)&&!catalog.omitted?.includes(m.key));
    return [...standard,...extras];
  }
  function documentMenuInfo(key){return documentMenuItems().flatMap(m=>[m,...(m.children||[])]).find(m=>m.key===key);}
  function documentInfo(key){
    if(!canBrowseDocuments||!key.startsWith('document:'))return null;
    return documentMenuInfo(key.slice('document:'.length));
  }
  const moduleAvailable=m=>!!m&&m.enabled!==false&&m.canEnter!==false&&m.state!=='hidden'&&(m.state==='live'||m.preview);
  const canRegister=()=>window.enlCanRegisterPersonnel?.(u)&&(!admin||moduleAvailable(entry('system')));
  const entering=new Map();
  async function allowed(key){
    const m=entry(key);if(!moduleAvailable(m)){status.textContent='현재 접근할 수 없는 업무입니다.';return false;}
    // These list endpoints enforce the same module gate and actor permissions on the server.
    // Render their loading view immediately instead of waiting for a redundant enter request.
    if(['organization','risk','policy'].includes(key))return sameUser();
    try{if(!entering.has(key))entering.set(key,api({action:'platform_enter',key}).finally(()=>entering.delete(key)));await entering.get(key);return sameUser();}
    catch{status.textContent='접근 권한 또는 연결 상태를 확인해 주세요.';return false;}
  }
  function clickFeature(key){return selectTab(key);}
  function support(){return selectTab('support');}
  function addShortcut(grid,key){
   const supportCard=key==='support',row=document.createElement('article');
   row.className='feature-card-wrap '+(supportCard?'hub-support-card':'hub-boards-card');
   row.dataset.key=key;row.dataset.state='live';row.dataset.on='true';
   const art='<span class="hub-art hub-shortcut-art" aria-hidden="true"></span>';
   const title=supportCard?'공통업무지원<wbr>서비스':'게시판';
   const description=supportCard?descriptions.support:'공지사항, 사고알리미,<br>안전뉴스와 요청게시판';
   row.innerHTML=action(key,art+'<strong class="hub-card-title">'+title+'</strong><span class="hub-card-description">'+description+'</span><small>운영중</small><span class="hub-card-arrow" aria-hidden="true">'+svg('arrow')+'</span>','platform-card');
   row.firstElementChild.onclick=supportCard?support:()=>selectTab('bulletins');
   grid.append(row);return row;
  }
  // Tab membership belongs to this signed-in dashboard and disappears with it on logout.
  const opened=['home'];
  const boards={
    bulletins:{kind:'notice',title:'공지사항',icon:'bulletins'},
    incidentAlerts:{kind:'alert',title:'사고알리미',icon:'incident'},
    safetyNews:{kind:'news',title:'안전뉴스',icon:'notices'},
    resources:{kind:'resource',title:'자료실',icon:'documents'},
    safetyRequests:{kind:'request',title:'안전보건 요청게시판',icon:'voice'}
  };
  const canWriteBoard=kind=>admin||(kind==='request'&&u.role==='field'&&['현장소장','파트장','서무'].includes(u.position));
  const canManageBoard=item=>admin||(item.kind==='request'&&u.role==='field'&&['현장소장','파트장','서무'].includes(u.position)&&item.created_by===(u.id||u.personnelId)&&item.site_id===u.siteId);
  const sidebarBuiltins={safetyCard:{title:'안전관리카드',icon:'safety-card'},boards:{title:'게시판',icon:'bulletins'}};
  const boardKey=kind=>Object.keys(boards).find(key=>boards[key].kind===kind);
  const builtins={clientDashboard:'고객사 대시보드 관리',...Object.fromEntries(Object.entries(boards).map(([key,b])=>[key,b.title])),home:'통합 홈',safetyCard:sidebarBuiltins.safetyCard.title,support:'공통업무지원서비스',schedule:'일정관리',personnel:'근무자 관리',recent:'최근 업무 기록',inquiry:admin?'문의함':'안전관리자 문의'};
  const taskCounts=new Map(),personalCounts=['manager','executive','final'].includes(u.role);
  function personalBadge(button,count){
    if(!button)return;
    let badge=button.querySelector(':scope > .hub-personal-count');
    if(!count||button.disabled){badge?.remove();return}
    if(!badge){badge=document.createElement('span');badge.className='hub-personal-count';button.append(badge)}
    if(badge.textContent!==String(count))badge.textContent=String(count);
    badge.setAttribute('aria-label','미확인 또는 처리 필요 '+count+'건');
  }
  let stripSignature='';
  let active='home',request=0,incidentView='',inquiryOrigin='home';
  const strip=document.createElement('nav');
  strip.className='hub-worktabs';strip.setAttribute('aria-label','열린 업무');
  function tabTitle(key){
    if(Object.hasOwn(builtins,key))return builtins[key];
    const info=documentInfo(key);if(info)return info.displayName;
    const m=entry(key);return (key!=='incident'&&documentMenuInfo(key)?.displayName)||(m?featureName(m):(names[key]||key));
  }
  function paintTabs(){
    const header=host.closest('.app-shell')?.querySelector('.topbar');
    if(!header)return;
    if(header.nextElementSibling!==strip)header.after(strip);
    const selectedFeature=documentInfo(active)?.key||active;
    const trainingGroup=host.querySelector('.hub-training-menus');
    if(trainingGroup){const selected=!!documentMenuItems().find(m=>m.key==='training')?.children?.some(m=>m.key===selectedFeature);trainingGroup.classList.toggle('has-active',selected);if(selected)trainingGroup.open=true;}
    const selectedMenu=active==='resources'?'resources':boards[active]?'boards':['home','support','safetyCard','schedule','personnel','clientDashboard'].includes(active)?active:'feature:'+selectedFeature;
    host.querySelectorAll('.hub-sidebar nav [data-hub]').forEach(b=>{
      const selected=b.dataset.hub===selectedMenu&&(selectedMenu!=='feature:incident'||!!b.closest('.hub-document-menus')===(active==='document:incident'));b.classList.toggle('on',selected);
      if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
    });
    const signature=JSON.stringify([active,opened.map(k=>[k,tabTitle(k)])]);
    if(signature===stripSignature)return;
    stripSignature=signature;
    const hadFocus=strip.contains(document.activeElement);
    strip.replaceChildren();
    for(const key of opened){
      const item=document.createElement('div'),pick=document.createElement('button');
      item.className='hub-worktab';pick.type='button';pick.dataset.worktab=key;
      pick.innerHTML=sidebarIcon(key==='clientDashboard'?'dashboard':boards[key]?.icon||sidebarBuiltins[key]?.icon||(sidebarKeys.has(key)?key:entry(key)?.iconKey))+'<span>'+safe(tabTitle(key))+'</span>';
      if(active===key){item.classList.add('selected');pick.setAttribute('aria-current','page');}
      if(personalCounts)personalBadge(pick,taskCounts.get(key));
      pick.onclick=()=>selectTab(key);item.append(pick);
      if(key!=='home'){
        const close=document.createElement('button');close.type='button';close.className='hub-tab-close';
        close.setAttribute('aria-label',tabTitle(key)+' 탭 닫기');close.textContent='×';
        close.onclick=()=>closeTab(key);item.append(close);
      }
      strip.append(item);
    }
    const picked=strip.querySelector('[aria-current="page"]');
    if(hadFocus)picked?.focus({preventScroll:true});
    if(picked){const a=picked.parentElement.getBoundingClientRect(),b=strip.getBoundingClientRect();if(a.right>b.right)strip.scrollLeft+=a.right-b.right+8;else if(a.left<b.left)strip.scrollLeft+=a.left-b.left-8;}
  }
  const org=window.enlOrganization?.(host,u,api,sameUser);
  const policy=window.enlPolicyManagement?.(host,u,api,sameUser);
  const safetyCards=window.enlSafetyCards?.(host,u,api,sameUser,()=>selectTab('home'));
  let riskPending=[],policyPending=[];
  host.setPolicyPending=items=>{policyPending=items;if(sameUser()&&catalog)paintApprovals()};
  host.setRiskPending=items=>{riskPending=items;if(sameUser()&&catalog)paintApprovals()};
  const risk=window.enlRiskAssessment?.(host,u,api,sameUser);
  function canLeave(preserve=false,key=active,sourceDialog=null){
    if(!preserve&&key==='clientDashboard'&&host.querySelector('[data-list-workspace="clientDashboard"]')?.canLeave?.()===false)return false;
    if(window.ENLProcessing?.active())return false;
    if(window.enlUiModalBusy?.(sourceDialog))return false;
    if(key==='organization'&&org&&!(preserve?org.canSuspend():org.canLeave()))return false;
    if(key==='policy'&&policy&&!(preserve?policy.canSuspend():policy.canLeave()))return false;
    if(key==='risk'&&risk&&!(preserve?risk.canSuspend():risk.canLeave()))return false;
    if(key==='safetyCard'&&safetyCards&&!(preserve?safetyCards.canSuspend():safetyCards.canLeave()))return false;
    const target=key===active?document.querySelector('#view'):retainedTabs.get(key)?.root;
    const changed=target?.querySelector('[data-worktab-edited],[data-wf440-dirty="1"]');
    if(window.enlIncidentSaveInProgress?.()){
      alert('저장 중입니다. 저장이 끝나면 탭을 이동해 주세요.');return false;
    }
    return preserve||!changed||confirm('저장하지 않은 내용이 있습니다. 작성 중인 내용을 버리고 이동할까요?');
  }
  function placeFrame(view){
    const atHome=active==='home';
    if(atHome&&host.dataset.workspace&&host.dataset.workspace!=='home')host.reloadCatalog?.();
    host.classList.toggle('hub-incident-workspace',!atHome);
    host.dataset.workspace=active;
    if(!atHome){resetHomeInbox();player.querySelector('video')?.pause()}
    for(const v of host.querySelectorAll('.hub-board-post video'))if(v.closest('[data-list-workspace]')?.dataset.listWorkspace!==active)v.pause();
    if(active==='support')loadRecent();
    if(atHome){if(host.parentElement!==view)view.replaceChildren(host);}
    else if(host.nextElementSibling!==view)view.before(host);
    host.querySelector('.hub-support').hidden=active!=='support';
    const preview=host.querySelector('.hub-module-preview');
    preview.hidden=active==='document:incident'||Object.hasOwn(builtins,active)||['incident','system','history','notices','approvals','organization','risk','policy'].includes(active);
    for(const panel of host.querySelectorAll('[data-list-workspace]'))panel.hidden=panel.dataset.listWorkspace!==active;
    if(!preview.hidden){
      preview.querySelector('h2').textContent=tabTitle(active);
      preview.querySelector('p').textContent='이 업무의 세부 기능은 구현 중입니다.';
    }
    paintTabs();
  }
  // Retain the real DOM and its handlers, including File inputs and editor closures.
  // The map belongs to this actor's shell only; nothing is shared across logins.
  const retainedTabs=new Map(),scrolled=new Set();
  const trackScroll=e=>{const n=e.target;if(n instanceof Element&&(n.closest('#view')||host.contains(n)))scrolled.add(n);};
  document.addEventListener('scroll',trackScroll,true);
  let restoringTab=null;
  host.ownsRetainedNode=node=>sameUser()&&[...retainedTabs.values()].some(saved=>saved.root===node||saved.root.contains(node));
  function retainTab(){
    const view=host.closest('.app-shell').querySelector('#view');
    const scrolls=[view,...scrolled].filter(n=>n.isConnected&&(view.contains(n)||host.contains(n)))
      .filter(n=>n.scrollTop||n.scrollLeft).map(n=>[n,n.scrollTop,n.scrollLeft]);
    scrolled.clear();
    retainedTabs.set(active,{root:view,route:currentView,x:window.scrollX,y:window.scrollY,scrolls,
      incidentPhotos:active==='incident'?[...incidentPhotos]:null,actionPhotos:active==='incident'?[...actionPhotos]:null});
    if(view.contains(host))view.before(host);
    const next=document.createElement('div');next.id='view';view.replaceWith(next);
    return next;
  }
  host.restoreTabView=root=>{
    const saved=restoringTab;restoringTab=null;
    if(!saved||!sameUser())return null;
    if(root.contains(host))root.before(host);
    root.replaceWith(saved.root);retainedTabs.delete(active);
    if(saved.incidentPhotos){incidentPhotos=saved.incidentPhotos;actionPhotos=saved.actionPhotos;}
    placeFrame(saved.root);
    if(active==='safetyCard')safetyCards?.refreshLinked();
    requestAnimationFrame(()=>{if(sameUser()&&saved.root.isConnected){
      for(const [node,top,left] of saved.scrolls){node.scrollTop=top;node.scrollLeft=left;scrolled.add(node);}
      window.scrollTo(saved.x,saved.y);
    }});
    return saved.root;
  };
  host.canSwitchAccount=()=>{
    for(const key of new Set([...opened,active]))if(!canLeave(false,key))return false;
    return true;
  };
  host.updateLocation=()=>{
    if(!sameUser())return {};
    const panel=[...host.querySelectorAll('[data-list-workspace]')].find(n=>n.dataset.listWorkspace===active);
    const site=active==='personnel'?document.getElementById('registrationSite')?.value:
      panel?.dataset.siteId;
    return {key:active,site,doc:panel?.dataset.docKey,
      schedule:panel?._schedule?.snapshot(),tab:document.querySelector('#view [data-sa415-tab].on')?.dataset.sa415Tab,
      card:active==='safetyCard'?history.state?.enlCard?.id:undefined,
      post:boards[active]&&history.state?.enlBoardPost?.key===active?history.state.enlBoardPost.id:undefined};
  };
  async function openDocuments(tool,key,resume){
    await tool.open(resume?.site);
    if(resume?.policyEntry&&sameUser()&&active===key)return tool.openEdition?.(resume.link,resume.kind);
    if(resume?.riskEntry&&sameUser()&&active===key)return tool.openPending?.(resume.riskEntry);
    if(!resume?.doc||!sameUser()||active!==key)return;
    const panel=host.querySelector('[data-list-workspace="'+key+'"]');
    const choice=[...panel.querySelectorAll('.org-document-card[data-doc]')].find(b=>
      b.dataset.owner===resume.site&&b.dataset.doc===resume.doc);
    if(choice&&!choice.disabled)choice.click();
  }
  // Retained work tabs all share the same shell URL. Keep visits scoped to this signed-in frame.
  const previousTabs=[];
  let goingBack=false;
  host.returnToOrigin=async()=>{
    if(goingBack||!sameUser())return;
    goingBack=true;
    try{
      while(previousTabs.length){
        const key=previousTabs.pop();
        if(key===active||!opened.includes(key))continue;
        if(await selectTab(key,false,'all',false,undefined,true))return;
        previousTabs.push(key);return;
      }
      if(active!=='home')await selectTab('home',false,'all',false,undefined,true);
    }finally{goingBack=false}
  };
  host.backOne=()=>{
    if(!sameUser()||active==='home')return false;
    if(goingBack)return true;
    const panel=[...host.querySelectorAll('[data-list-workspace]')].find(n=>!n.hidden&&n.dataset.listWorkspace===active);
    if(panel?.backOne){
      if(window.ENLProcessing?.active()||window.enlIncidentSaveInProgress?.())return true;
      const dialog=panel.querySelector('dialog[open]');
      if(dialog){dialog.requestClose?dialog.requestClose():dialog.close();return true}
      if(window.enlUiModalBusy?.()||document.querySelector('dialog[open],#modalRoot .modal'))return true;
      if(panel.backOne())return true;
      host.returnToOrigin();return true;
    }
    if(currentView==='platform-tool'&&!panel?.querySelector('.hub-board-post')&&active!=='safetyCard'&&!document.querySelector('dialog[open],#modalRoot .modal')){
      host.returnToOrigin();return true;
    }
    return false;
  };
  function showTab(key,historyScope='all',fromMenu=false,resume){
    if(active===returnModule&&key!==active)returnModule='';
    if(active==='approvals'&&!['approvals',returnModule].includes(key))inboxVerification={};
    if(active==='incident')incidentView=currentView;
    if(key==='inquiry'&&key!==active)inquiryOrigin=active;
    if(active==='safetyCard'&&history.state?.enlCard?.owner===userKey)history.replaceState({enlModuleEntry:userKey},'');
    const view=retainTab();
    if(fromMenu){
      discardTabState(key);
      if(key==='incident'){incidentPhotos=[];actionPhotos=[];}
    }
    const saved=retainedTabs.get(key);
    if(!opened.includes(key))opened.push(key);
    const keepEditing=admin&&host.classList.contains('hub-editing')&&[key,active].every(k=>['home','support'].includes(k));
    active=key;host.classList.remove('hub-menu-open');
    if(!keepEditing){host.classList.remove('hub-editing');host.querySelector('.hub-edit-toggle')?.replaceChildren('편집')}
    status.textContent='';
    placeFrame(view);
    const native={personnel:'personnel',home:'platform',system:'system-admin',history:'common-history',recent:'history',inquiry:['field','worker'].includes(u.role)?'field-inquiry':'inquiry',notices:'notice-center',incident:incidentView||(['field','worker'].includes(u.role)?'home':'stats')};
    restoringTab=saved||null;
    if(!saved&&(key==='history'||key==='recent'))window.enlRequestHistory?.(historyScope);
    go(saved?.route||native[key]||'platform-tool');
    if(key==='home'){renderArtwork(host);loadContent();}
    if(saved){if(key==='safetyCard')safetyCards.remember();if(key==='approvals')approvalWorkspace();return;}
    if(key==='document:incident')incidentDocuments(resume?.site);
    if(['organization','policy','risk'].includes(key))openDocuments({organization:org,policy,risk}[key],key,resume);
    if(key==='safetyCard'){
      if(resume?.card)history.replaceState({...history.state,enlCard:{owner:userKey,id:resume.card}},'');
      safetyCards.open();
    }
    if(key==='approvals')approvalWorkspace();
    if(boards[key])listBoard(key).then(()=>{
      if(resume?.post&&active===key&&sameUser())readContent({id:resume.post,kind:boards[key].kind},key);
    });
    if(key==='schedule')listSchedule(resume?.schedule);
    if(key==='clientDashboard'&&admin&&sameUser()){
      let panel=host.querySelector('[data-list-workspace="clientDashboard"]');
      if(!panel){
        panel=document.createElement('section');panel.className='hub-tool-panel';
        panel.dataset.listWorkspace=key;host.append(panel);
        panel.textContent='고객사 화면을 불러올 수 없습니다. 새로고침해 주세요.';
        window.ENLClientDashboard?.mount(panel,sameUser);
      }
      panel.hidden=false;
    }
    window.scrollTo(0,0);
  }
  async function selectTab(key,closing=false,historyScope='all',fromMenu=false,resume,back=false,sourceDialog=null){
    if(key==='clientDashboard'&&(!admin||!sameUser()))return false;
    if(key==='safetyCard'&&fieldAccount||key==='personnel'&&!canRegister())return false;
    if(key==='boardAll')key='bulletins';
    if(key==='safetyCard'&&!safetyCards){status.textContent='안전관리카드를 불러오지 못했습니다. 새로고침해 주세요.';return false;}
    if(key==='organization'&&!org){status.textContent='조직도 화면을 불러오지 못했습니다. 새로고침해 주세요.';return false;}
    if(key==='policy'&&!policy){status.textContent='경영방침 및 목표 화면을 불러오지 못했습니다. 새로고침해 주세요.';return false;}
    if(key==='risk'&&!risk){status.textContent='위험성평가 화면을 불러오지 못했습니다. 새로고침해 주세요.';return false;}
    if(key==='recent'&&!window.enlHistoryAvailable?.(u))return false;
    const token=++request;
    if(key===active&&!fromMenu){host.classList.remove('hub-menu-open');return true;}
    if(key==='document:incident'&&(!documentInfo(key)||!window.enlDocumentWorkspace||!await allowed('incident'))){
      if(!closing)return false;
      key='home';
    }
    if(!Object.hasOwn(builtins,key)&&!documentInfo(key)&&!(await allowed(key))){
      if(!closing)return false;
      key='home';
    }
    if(token!==request||!sameUser())return false;
    if(key!==active&&!canLeave(true,active,sourceDialog))return false;
    if(fromMenu&&opened.includes(key)&&!canLeave(false,key,sourceDialog))return false;
    if(key==='home')previousTabs.length=0;
    else if(!back&&!closing&&active!==key){
      previousTabs.push(active);
      if(previousTabs.length>60)previousTabs.shift();
    }
    showTab(key,historyScope,fromMenu,resume);return true;
  }
  async function closeTab(key){
    if(key==='home')return;
    const index=opened.indexOf(key);if(index<0||!canLeave(false,key))return;
    if(key===active){
      const next=key==='inquiry'&&opened.includes(inquiryOrigin)?inquiryOrigin:key==='recent'?'home':opened[index-1];
      if(!await selectTab(next,true))return;
    }else ++request;
    const remove=opened.indexOf(key);if(remove<0||active===key)return;
    opened.splice(remove,1);discardTabState(key);
    for(let i=previousTabs.length-1;i>=0;i--)if(previousTabs[i]===key)previousTabs.splice(i,1);
    paintTabs();strip.querySelector('[aria-current]')?.focus({preventScroll:true});
  }
  function discardTabState(key){
    retainedTabs.delete(key);
    if(key==='document:incident')host.querySelector('[data-list-workspace="document:incident"]')?.remove();
    if(key==='organization')org?.leave();
    if(key==='policy')policy?.leave();
    if(key==='risk')risk?.leave();
    if(key==='safetyCard')safetyCards?.leave();
    if(key==='approvals'){inboxVerification={};returnModule='';host.querySelector('[data-list-workspace=approvals]')?.remove()}
    if(boards[key]||key==='schedule'||key==='clientDashboard'){host.querySelector('[data-list-workspace="'+key+'"]')?.remove();boardPages.delete(key);}
    if(key==='incident')incidentView='';
  }
  function selectMenu(key){
    const target=key==='boards'?'bulletins':key.replace(/^feature:/,'');
    return selectTab(target,false,'all',true);
  }
  host.activateWorkTab=selectTab;
  host.leaveInquiry=()=>selectTab(opened.includes(inquiryOrigin)?inquiryOrigin:'home');
  host.syncWorkView=(view,actor)=>{
    if(JSON.stringify([actor.id||actor.personnelId,actor.role,actor.siteId||''])!==userKey)return;
    const fixed={personnel:'personnel',platform:'home',history:'recent',inquiry:'inquiry','field-inquiry':'inquiry','common-history':'history','notice-center':'notices','system-admin':'system',more:'system'};
    const next=fixed[currentView]||(currentView==='platform-tool'?active:'incident');
    if(!opened.includes(next))opened.push(next);
    active=next;placeFrame(view);
  };
  host.restoreIncidentFrame=(view,actor)=>{
    if(JSON.stringify([actor.id||actor.personnelId,actor.role,actor.siteId||''])!==userKey)return;
    view.closest('.app-shell').enlWorkspaceFrame=host;
    view.before(host);host.syncWorkView(view,actor);bindHeader();
  };
  paintTabs();
  function menuPictogram(key){
    if(sidebarKeys.has(key))return sidebarIcon(key);
    const customModules=catalog.modules.filter(m=>!sidebarKeys.has(m.key)).sort((a,b)=>a.key.localeCompare(b.key));
    return sidebarIcon(entry(key)?.iconKey,customModules.findIndex(m=>m.key===key)+1);
  }
  let sidebarDraft=null, sidebarRevision=0, moving='', savingSidebar=false, documentsExpanded=true, trainingExpanded=false;
  const sidebarOrder=()=>catalog?.sidebarMenuOrder||[...Object.keys(sidebarBuiltins),...(catalog?.sidebarOrder||catalog?.homeOrder||[])];
  const sidebar=host.querySelector('.hub-sidebar');
  const editPanel=document.createElement('div');
  if(admin){
    editPanel.className='hub-sidebar-editor';
    editPanel.innerHTML='<button type="button" data-edit>편집모드</button><button type="button" data-cancel hidden>취소</button><small role="status"></small>';
    sidebar.querySelector('.hub-favorites').after(editPanel);
    editPanel.querySelector('[data-edit]').onclick=async()=>{
      if(!catalog||savingSidebar)return;
      if(!sidebarDraft){
        sidebarRevision=catalog.revision;sidebarDraft=[...sidebarOrder()];
        navigation();return;
      }
      savingSidebar=true;navigation();
      try{
        const next=[...sidebarDraft];
        const r=await api({action:'platform_sidebar_order',layoutVersion:2,order:next,revision:sidebarRevision});
        if(!sameUser())return;
        catalog.sidebarMenuOrder=next;catalog.revision=r.revision;sidebarDraft=null;
        editPanel.querySelector('small').textContent='순서를 저장했습니다.';
        await host.reloadCatalog();
      }catch(err){
        if(err.message==='catalog_changed'){
          sidebarDraft=null;await host.reloadCatalog();
          editPanel.querySelector('small').textContent='다른 변경을 불러왔습니다. 다시 편집해 주세요.';
        }else editPanel.querySelector('small').textContent='저장에 실패했습니다. 다시 시도해 주세요.';
      }finally{savingSidebar=false;navigation();}
    };
    editPanel.querySelector('[data-cancel]').onclick=()=>{sidebarDraft=null;editPanel.querySelector('small').textContent='';navigation();};
  }
  const inquiry=document.createElement('button');
  inquiry.type='button';inquiry.className='hub-inquiry';inquiry.dataset.wfInquirySidebar='';
  inquiry.textContent=builtins.inquiry;inquiry.onclick=()=>selectMenu('inquiry');sidebar.append(inquiry);
  if(admin){window.ENLStorageUsage?.mount(sidebar,u,api,sameUser);sidebar.append(editPanel);}
  function moveSidebar(key,target){
    if(!sidebarDraft||savingSidebar)return;
    const from=sidebarDraft.indexOf(key),to=sidebarDraft.indexOf(target);
    if(from<0||to<0||from===to)return;
    sidebarDraft.splice(to,0,sidebarDraft.splice(from,1)[0]);navigation();
  }
  const documentApprovalStates=new Map();
  function documentApproval(key){
    if(!moduleAvailable(entry(key)))return null;
    if(documentApprovalStates.has(key))return documentApprovalStates.get(key);
    return {count:null,total:null,label:'작성 상태 확인 중'};
  }
  function paintDocumentApprovals(){
    const group=sidebar.querySelector('.hub-document-menus');if(!group)return;
    const paint=(node,state)=>{
      let dot=node.querySelector(':scope > .hub-document-dot');
      if(!state||node.disabled||state.count===0&&!state.total){dot?.remove();return;}
      const approved=state.count===0&&state.total>0,progress=!approved&&(state.progress>0||state.count>0&&state.total>state.count),label=approved?'반기 확인완료':progress?'작성중':state.count==null?'작성 상태 확인 중':'미작성';
      if(!dot){dot=document.createElement('span');dot.setAttribute('role','img');node.append(dot);}
      dot.className='hub-document-dot'+(approved?' is-approved':progress?' is-progress':state.count==null?' is-unknown':'');dot.textContent=approved?'✓':'';
      dot.setAttribute('aria-label',label);dot.title=label;
    };
    for(const button of group.querySelectorAll('button[data-hub]'))paint(button,documentApproval(button.dataset.hub.slice('feature:'.length)));
    const education=group.querySelector('.hub-training-menus>summary');
    if(education){
      const children=documentMenuItems().find(m=>m.key==='training')?.children||[];
      const states=children.map(m=>documentApproval(m.key)).filter(Boolean);
      const pending=states.filter(s=>s.count!==0).length;
      paint(education,states.length?{count:pending,total:states.reduce((n,s)=>n+(s.total||0),0),progress:states.filter(s=>s.progress>0||s.count===0&&s.total>0).length,label:'교육 서류 작성 상태'}:null);
    }
  }
  host.setDocumentApprovalState=(key,count,label,total,completeLabel,progress=0)=>{
    documentApprovalStates.set(key,{count,total,completeLabel,progress,label:label||'안전관리자 승인 미완료 '+count+'건'});
    paintDocumentApprovals();
  };
  host.setTaskCount=(key,count)=>{
    taskCounts.set(key,count);
    if(personalCounts)personalBadge(strip.querySelector('[data-worktab="'+key+'"]'),count);
    const selector='[data-hub="feature:'+key+'"]';
    for(const button of sidebar.querySelectorAll(selector)){
      if(button.closest('.hub-document-menus'))continue;
      let dot=button.querySelector('.hub-task-dot');
      if(!count||button.disabled){dot?.remove();continue;}
      if(!dot){dot=document.createElement('span');dot.className='org-dot hub-task-dot';dot.setAttribute('role','img');button.append(dot);}
      const label='미확인 또는 처리 필요 '+count+'건';dot.setAttribute('aria-label',label);dot.title=label;
    }
  };
  function navigation(){
    const nav=sidebar.querySelector('nav');
    const previousGroup=nav.querySelector('.hub-document-menus');if(previousGroup)documentsExpanded=previousGroup.open;
    const previousTraining=nav.querySelector('.hub-training-menus');if(previousTraining)trainingExpanded=previousTraining.open;
    nav.innerHTML=action('home',sidebarIcon('home')+'<span>홈</span>',active==='home'?'on':'');
    nav.firstElementChild.onclick=()=>selectMenu('home');
    const approvalsMenu=entry('approvals');
    if(moduleAvailable(approvalsMenu)){
     const b=document.createElement('button');b.type='button';b.dataset.hub='feature:approvals';
     b.innerHTML=sidebarIcon('approvals')+'<span>통합결재 대기</span>';
     b.onclick=()=>selectMenu('approvals');nav.append(b);
    }
    window.enlSafetyBriefs?.mount(nav,u,sidebarIcon('notices'),false,briefWork);
    const scheduleButton=document.createElement('button');scheduleButton.type='button';scheduleButton.dataset.hub='schedule';scheduleButton.innerHTML=sidebarIcon('schedule')+'<span>일정관리</span>';scheduleButton.onclick=()=>selectMenu('schedule');nav.append(scheduleButton);
    if(canRegister()){
      const register=document.createElement('button');register.type='button';register.dataset.hub='personnel';
      register.innerHTML=sidebarIcon('personnel')+'<span>근무자 관리</span>';
      register.onclick=()=>selectMenu('personnel');nav.append(register);
    }
    if(admin){
      const client=document.createElement('button');
      client.type='button';client.dataset.hub='clientDashboard';
      client.innerHTML=sidebarIcon('dashboard')+'<span>고객사 대시보드 관리</span>';
      client.onclick=()=>selectMenu('clientDashboard');nav.append(client);
      const edit=editPanel.querySelector('[data-edit]'),cancel=editPanel.querySelector('[data-cancel]');
      edit.textContent=sidebarDraft?'순서 저장':'편집모드';edit.disabled=!catalog||savingSidebar;
      edit.setAttribute('aria-pressed',String(!!sidebarDraft));cancel.hidden=!sidebarDraft;cancel.disabled=savingSidebar;
    }
    const numbered=documentMenuItems();
    // Keep the primary accident shortcut, with the same destination under 10. 사고관리.
    const grouped=new Set(numbered.filter(m=>m.key!=='incident').map(m=>m.key));
    const order=(sidebarDraft||sidebarOrder()).filter(k=>!grouped.has(k)&&!(fieldAccount&&k==='safetyCard'));
    for(const [i,key] of order.entries()){
      if(key==='approvals'||key==='resources')continue;
      const m=entry(key),support=key==='support',builtin=sidebarBuiltins[key];
      const hidden=catalog?.omitted?.includes(key)||m?.state==='hidden';
      if((!m&&!support&&!builtin)||(!admin&&hidden))continue;
      const icon=builtin?sidebarIcon(builtin.icon):menuPictogram(key);
      const unavailable=!builtin&&!support&&!moduleAvailable(m);
      const label=icon+'<span>'+safe(builtin?.title||(support?'공통업무지원서비스':featureName(m)))+(unavailable?' (구현중)':'')+'</span>';
      const row=document.createElement('div');row.className='hub-sidebar-row';
      row.innerHTML=action(builtin||support?key:'feature:'+key,label,(key==='boards'?active!=='resources'&&boards[active]:active===key)?'on':'');
      const button=row.firstElementChild;
      if(hidden){row.classList.add('is-hidden');button.insertAdjacentHTML('beforeend','<small>숨김</small>');}
      if(unavailable){button.disabled=true;button.classList.add('is-unimplemented');}
      if(hidden||sidebarDraft||unavailable){button.setAttribute('aria-disabled','true');}
      else button.onclick=()=>selectMenu(button.dataset.hub);
      if(sidebarDraft){
        row.classList.add('is-editing');row.draggable=!savingSidebar;
        row.ondragstart=e=>{moving=key;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',key);};
        row.ondragover=e=>{if(moving){e.preventDefault();e.dataTransfer.dropEffect='move';}};
        row.ondrop=e=>{e.preventDefault();moveSidebar(moving,key);moving='';};row.ondragend=()=>moving='';
        for(const [offset,symbol,name] of [[-1,'↑','위로'],[1,'↓','아래로']]){
          const step=document.createElement('button');step.type='button';step.textContent=symbol;step.className='hub-order-step';
          step.disabled=savingSidebar||!order[i+offset];step.setAttribute('aria-label',button.textContent+' '+name);
          step.onclick=()=>moveSidebar(key,order[i+offset]);row.append(step);
        }
      }
      nav.append(row);
      if(key==='boards'){
       const library=document.createElement('button');library.type='button';library.dataset.hub='resources';
       library.innerHTML=sidebarIcon('documents')+'<span>자료실</span>';
       library.onclick=()=>selectMenu('resources');nav.append(library);
      }
    }
    if(numbered.length){
      const group=document.createElement('details'),heading=document.createElement('summary');
      group.className='hub-document-menus';group.setAttribute('aria-label','안전보건 서류관리');
      group.open=documentsExpanded;
      group.ontoggle=()=>{documentsExpanded=group.open;};
      heading.innerHTML=sidebarIcon('documents')+'<span>안전보건 서류관리</span>';group.append(heading);
      const appendDocument=(parent,item)=>{
        const module=entry(item.key),row=document.createElement('div');
        row.className='hub-sidebar-row';
        row.innerHTML=action('feature:'+item.key,menuPictogram(item.key)+'<span>'+safe(item.displayName)+'</span>',active===item.key||active==='document:'+item.key?'on':'');
        const b=row.firstElementChild;
        const available=moduleAvailable(module);
        b.disabled=!!sidebarDraft||!available;
        if(!available){b.classList.add('is-unimplemented');b.querySelector('span').append(document.createTextNode(' (구현중)'));b.setAttribute('aria-disabled','true');}
        if(!b.disabled)b.onclick=()=>selectMenu(item.key==='incident'?'document:incident':item.key);
        parent.append(row);
      };
      for(const item of numbered){
        if(!item.children){appendDocument(group,item);continue;}
        const training=document.createElement('details'),title=document.createElement('summary');
        training.className='hub-training-menus';training.setAttribute('aria-label',item.displayName);
        const available=item.children.some(child=>moduleAvailable(entry(child.key)));
        training.open=available&&trainingExpanded;training.ontoggle=()=>{trainingExpanded=training.open;};
        title.innerHTML=menuPictogram(item.key)+'<span>'+safe(item.displayName)+'</span>';training.append(title);
        if(!available){training.classList.add('is-unimplemented');title.setAttribute('aria-disabled','true');title.tabIndex=-1;title.querySelector('span').append(document.createTextNode(' (구현중)'));title.onclick=e=>e.preventDefault();}
        for(const child of item.children)appendDocument(training,child);
        group.append(training);
      }
      nav.append(group);
    }
    paintFavorites();org?.badges();policy?.badges();for(const [key,count] of taskCounts)host.setTaskCount(key,count);paintDocumentApprovals();
  }
  function favoriteChoices(){return [...items().filter(m=>moduleAvailable(m)&&!catalog?.omitted?.includes(m.key)&&(m.key!=='system'||admin)).map(m=>({key:m.key,title:featureName(m)})),{key:'bulletins',title:'공지사항'},{key:'schedule',title:'전체 일정'}]}
  function paintFavorites(){const box=host.querySelector('.hub-favorites>div'),choices=favoriteChoices();box.replaceChildren();for(const key of content.favorites){const x=choices.find(v=>v.key===key);if(!x)continue;const b=document.createElement('button');b.type='button';b.innerHTML=menuPictogram(key)+'<span>'+safe(x.title)+'</span>';b.onclick=()=>selectMenu(key);box.append(b)}if(!box.children.length)box.innerHTML='<p>자주 쓰는 메뉴를 추가하세요.</p>'}
  function favorites(){const d=dialog(host,'즐겨찾기 설정'),box=d.querySelector('.hub-dialog-body');box.innerHTML='<form class="hub-form">'+favoriteChoices().map(x=>'<label class="hub-check"><input type="checkbox" name="favorite" value="'+x.key+'" '+(content.favorites.includes(x.key)?'checked':'')+'>'+safe(x.title)+'</label>').join('')+'<button type="submit">저장</button><p role="status"></p></form>';box.querySelector('form').onsubmit=async ev=>{ev.preventDefault();const form=ev.currentTarget,b=form.querySelector('button');b.disabled=true;try{const favorites=Array.from(form.querySelectorAll(':checked'),x=>x.value);await api({action:'platform_hub_favorites',favorites});if(!sameUser())return;content.favorites=favorites;paintFavorites();d.close()}catch{form.querySelector('[role=status]').textContent='저장하지 못했습니다. 다시 시도해 주세요.'}finally{b.disabled=false}}}
  // The document menu is a scoped index. Editing and review remain in the incident module.
  function incidentDocuments(preferred){
    host.querySelector('[data-list-workspace="document:incident"]')?.remove();
    const panel=document.createElement('section'),header=document.createElement('div');
    panel.className='hub-tool-panel org-panel';panel.dataset.listWorkspace='document:incident';
    header.className='org-page-title';
    const title=document.createElement('h2'),link=document.createElement('button');
    title.textContent='사고관리';link.type='button';link.textContent='사고관리 열기';
    link.onclick=()=>selectTab('incident');header.append(title,link);host.append(panel);
    const restricted=['field','worker'].includes(u.role);
    const sites=new Map();
    function addSite(id,name){
      if(!id||id==='site-hq'||(restricted&&(!u.siteId||String(id)!==String(u.siteId))))return;
      if(!sites.has(id))sites.set(id,{site_id:id,site_name:name||'사업장',reports:[]});
      return sites.get(id);
    }
    for(const site of data.sites||[])addSite(site.id,site.name);
    for(const report of scopedIncidents())addSite(report.siteId,siteById(report.siteId)?.name)?.reports.push(report);
    const rows=[...sites.values()];
    const complete=i=>window.ENLContracts?.archived?.(i)||i.status==='closed'||(i.status==='approved'&&i.corrective?.status==='approved');
    for(const site of rows){
      site.reports.sort((a,b)=>String(b.occurredAt||'').localeCompare(String(a.occurredAt||'')));
      site.remaining=site.reports.filter(r=>!complete(r)).length;
      site.workLabel=site.remaining?'진행 중 '+site.remaining+'건':site.reports.length?'확인 완료 '+site.reports.length+'건':'등록 없음';
    }
    let selected=sites.has(preferred)&&!window.ENLContracts?.ended?.(preferred)?preferred:null;
    const view=window.enlDocumentWorkspace(panel,{title:header,intro:'사업장을 선택하면 사고보고서를 최신순으로 확인할 수 있습니다.',
      summary:()=> '진행 중인 사고 '+rows.reduce((sum,s)=>sum+s.remaining,0)+'건',
      state:s=>s.remaining?'progress':s.reports.length?'approved':'none',
      describe:s=>s.reports.map(i=>({key:i.id,label:(i.eventType?i.eventType+' ':'')+'사고보고서',
        schedule:i.occurredAt?new Date(i.occurredAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}):'',
        description:window.ENLContracts?.archived?.(i)?'사업장 종료 · 행정 종결':complete(i)?(i.status==='closed'?'종결':'확인 완료'):'진행 중',state:complete(i)?'approved':'progress',statusLabel:window.ENLContracts?.archived?.(i)?'사업장 종료 · 행정 종결':complete(i)?(i.status==='closed'?'종결':'확인 완료'):'진행 중'})),
      onDocument:(_,id)=>openIncident(id),
      onFolder(id,force){
        selected=force||selected!==id?id:null;
        panel.dataset.selected=selected||'';view.paintSummary(rows,selected);
        if(selected)view.paintDocuments(sites.get(selected));else view.paintSites(rows);
      }
    });
    panel.dataset.selected=selected||'';view.paintSummary(rows,selected);
    if(selected)view.paintDocuments(sites.get(selected));else view.paintSites(rows);
  }
  function scopedIncidents(){return (data.incidents||[]).filter(i=>!i.bulkInvalidation?.active&&(!['field','worker'].includes(u.role)||String(i.siteId)===String(u.siteId)))}
  let fieldSignatures=new Set(),signQuery='',lastSignQuery=0;
  function approvals(){
    const m=entry('incident');if(!m||m.enabled===false||m.state!=='live'||m.canEnter===false)return [];
    const all=scopedIncidents().filter(i=>i.status!=='closed'&&!window.ENLContracts?.archived?.(i));
    if(u.role==='field'&&window.enlIncidentApi){
     const pending=all.filter(i=>i.corrective?.status==='submitted'&&i.siteId===u.siteId);
     const query=JSON.stringify(pending.map(i=>[i.id,i._syncVersion]));
     if(query!==signQuery||Date.now()-lastSignQuery>60000){
      if(query!==signQuery)fieldSignatures.clear();
      signQuery=query;lastSignQuery=Date.now();
      if(pending.length)window.enlIncidentApi({action:'closing_inbox',actor:window.enlCurrentActor(u)}).then(r=>{
       if(!sameUser()||query!==signQuery||!Array.isArray(r.ids))return;
       fieldSignatures=new Set(r.ids);paintApprovals();
      }).catch(()=>{});
     }
     return pending.filter(i=>fieldSignatures.has(i.id));
    }
    const decisions=personalCounts?window.enlReaderAttention?.(u,all).decisions:null;
    return all.filter(i=>u.role==='safety'?!!window.enlSafetyWork?.(i)?.report||i.corrective?.status==='submitted'&&!window.ENLApprovalSheet?.activeMarks(i).some(m=>m.stage==='safety'):decisions?.has(i.id)).sort((a,b)=>(Date.parse(b.updatedAt)||0)-(Date.parse(a.updatedAt)||0));
  }
  async function openIncident(id){if(!await allowed('incident'))return;const i=scopedIncidents().find(x=>x.id===id);if(!i){status.textContent='현재 조회할 수 없는 사고입니다.';return}host.querySelectorAll('dialog[open]').forEach(d=>d.close());if(window.enlOpenIncidentReview)window.enlOpenIncidentReview(id,u.role==='safety',u);else if(typeof openIncidentModal==='function')openIncidentModal(id,u.role==='safety',u);else go('incidents');}
  function rowButton(box,title,detail,callback,icon='file'){const b=document.createElement('button');b.type='button';b.className='hub-data-row';b.innerHTML=svg(icon)+'<strong>'+safe(title)+'</strong><time>'+safe(detail)+'</time>';b.onclick=callback;box.append(b);return b}
  const approvalCategories={all:'전체',incident:'사고보고',risk:'위험성평가',policy:'경영방침 및 목표',tbm:'TBM',organization:'안전보건조직',training:'안전보건교육'};
  function approvalBody(box,compact=false,pending=approvals()){
    const selected=compact?'all':box.dataset.category||'all';box.replaceChildren();
    if(!compact){
      const tabs=document.createElement('nav');tabs.className='hub-category-tabs';tabs.setAttribute('aria-label','결재 업무 분류');
      for(const [key,label] of Object.entries(approvalCategories)){
        const b=document.createElement('button');b.type='button';b.dataset.approvalCategory=key;
        const count=({all:pending.length+riskPending.length+policyPending.length,risk:riskPending.length,policy:policyPending.length,incident:pending.length})[key];
        b.textContent=label+(count==null?' / 준비 중':personalCounts&&!count?'':' '+count);
        b.setAttribute('aria-pressed',String(key===selected));
        b.onclick=()=>{box.dataset.category=key;approvalBody(box,compact)};tabs.append(b);
      }
      box.append(tabs);
    }
    const rows=document.createElement('div');box.append(rows);
    if(!['all','incident','risk','policy'].includes(selected)){rows.innerHTML='<p class="hub-empty">'+safe(approvalCategories[selected])+' 결재 기능은 준비 중입니다.</p>';return;}
    const combined=[...(['all','policy'].includes(selected)?policyPending.map(p=>({p,at:p.at})):[]),...(!['all','incident'].includes(selected)?[]:pending.map(i=>({i,at:i.updatedAt}))),...(!['all','risk'].includes(selected)?[]:riskPending.map(r=>({r,at:r.at})))];
    if((riskPending.length||policyPending.length)&&selected==='all')combined.sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0));
    for(const {i,r,p} of (compact?combined.slice(0,homeFeedLimit):combined)){
      if(p){
        const row=rowButton(rows,p.year+'년 '+(p.kind==='policy'?'경영방침':p.kind==='objectives'?'경영목표':'경영방침 및 목표'),p.label,()=>selectTab('policy',false,'all',true,{policyEntry:true,kind:p.kind}));
        row.classList.add('hub-approval-row');row.querySelector('svg').outerHTML='<span class="hub-approval-badge">경영방침</span>';continue;
      }
      if(r){
       const title=(r.common?'본사 공통':r.name)+' · '+({rules:'실시규정',initial:'최초평가',event:'수시평가',regular:'정기평가'})[r.kind];
       const row=rowButton(rows,title,r.day||'확인 대기',()=>selectTab('risk',false,'all',true,{site:r.site,riskEntry:r}));
       row.classList.add('hub-approval-row');row.querySelector('svg').outerHTML='<span class="hub-approval-badge">위험성평가</span>';continue;
      }
      const documentName=(siteById(i.siteId)?.name||'')+' '+(i.eventType||'사고')+' '+(i.corrective?.status==='submitted'?'조치결과 · '+window.ENLApprovalSheet.nextLabel(i):'사고보고서');
      const row=rowButton(rows,documentName.trim(),relative(i.updatedAt),async()=>{
        if(i.corrective?.status!=='submitted'||!window.openUnifiedCorrectiveModal)return openIncident(i.id);
        if(!await allowed('incident')||!sameUser())return;
        host.querySelectorAll('dialog[open]').forEach(d=>d.close());window.openUnifiedCorrectiveModal(i.id,u);
      });row.classList.add('hub-approval-row');row.title=documentName.trim();
      row.querySelector('svg').outerHTML='<span class="hub-approval-badge">사고보고</span>';
    }
    if(!combined.length)rows.innerHTML='<p class="hub-empty">본인에게 배정된 결재 대기 업무가 없습니다.</p>';
  }
  function paintApprovals(){
    const pending=approvals();
    const readable=moduleAvailable(entry('incident'));
    let tasks=0;
    if(readable){
      if(u.role==='safety')tasks=window.enlSafetyActionCounts?.(u)?.total||0;
      else if(u.role==='field')tasks=(window.enlFieldAttentionCount?.(u)||0)+pending.length;
      else if(personalCounts)tasks=window.enlReaderAttention?.(u,scopedIncidents()).total||0;
    }
    host.setTaskCount('incident',tasks);
    if(readable){const unapproved=scopedIncidents().filter(i=>i.status!=='closed'&&!window.ENLContracts?.archived?.(i)&&(i.status!=='approved'||i.corrective?.status!=='approved')).length;host.setDocumentApprovalState('incident',unapproved,'안전관리자 사고 검토 또는 조치 확인 미완료 '+unapproved+'건',scopedIncidents().length,'반기 확인완료',scopedIncidents().length);}
    const box=host.querySelector('[data-list-workspace=approvals] [data-approval-list]');
    if(box&&!box.parentNode.hidden)approvalBody(box,false,pending);
  }
  let inboxSequence=0,returnModule='',inboxVerification={};
  const inboxModule={incident:'사고보고',policy:'경영방침 및 목표',risk:'위험성평가'};
  const inboxTime=at=>at?new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'';
  function noticeDialog(){
   if(!admin||!sameUser())return;
   const d=dialog(host,'결재 대기 안내'),box=d.querySelector('.hub-dialog-body');
   d.classList.add('inbox-dialog');
   const note=document.createElement('p'),list=document.createElement('div'),reload=document.createElement('button');
   note.setAttribute('role','status');reload.type='button';reload.textContent='새로고침';
   box.append(note,list,reload);
   const live=()=>d.open&&sameUser();
   const states={inspecting:'템플릿 검수 중',missing:'템플릿 등록 대기',ambiguous:'동일한 이름의 템플릿이 여러 개입니다.',rejected:'템플릿 반려',config:'발송 설정 확인 필요',mismatch:'템플릿 문구 또는 버튼 주소 확인 필요',unavailable:'템플릿 조회 실패'};
   const results={accepted:'솔라피 접수',sending:'접수 결과 확인 필요',failed:'발송 실패',unknown:'접수 여부 확인 필요',blocked:'템플릿 확인 필요 · 발송 안 됨'};
   async function preview(message=''){
    if(!live()||reload.disabled)return;
    reload.disabled=true;list.replaceChildren();note.textContent='결재 대기 내역을 확인하고 있습니다.';
    try{
     const {spec,people}=await api({action:'inbox_preview'},17000);
     if(!live())return;
     const ready=spec.state==='approved'&&!!spec.id;
     note.textContent=[message,ready?'':'발송 보류 · '+(states[spec.state]||'템플릿 확인 필요'),
      people.length?'결재 대기 '+people.length+'명 · 한 사람의 대기 문서를 알림톡 한 건으로 안내합니다. 계정별 24시간에 한 번만 요청할 수 있습니다.':'현재 안내할 결재 대기자가 없습니다.'].filter(Boolean).join('\n');
     for(const p of people){
      const row=document.createElement('article'),info=document.createElement('details'),send=document.createElement('button');
      const identity=p.site+' · '+p.name+' '+(p.position||'');
      info.innerHTML='<summary>'+safe(identity)+' <b>'+p.items.length+'건</b></summary><ol>'+p.items.map(t=>'<li>'+safe(t.title)+'<small>'+safe(inboxTime(t.at))+'</small></li>').join('')+'</ol>';
      if(p.last){const last=document.createElement('small');last.textContent='최근 안내 '+inboxTime(p.last)+' · '+(results[p.state]||'');row.append(last)}
      row.prepend(info);send.type='button';
      send.disabled=!ready||!p.valid||p.recent;
      send.textContent=!p.valid?'연락처 확인':p.recent?'24시간 이내 요청':ready?'안내 발송':'발송 대기';
      send.onclick=async()=>{
       if(!live()||send.disabled||reload.disabled||!send.isConnected)return;
       if(!confirm(identity+' 님의 결재 대기 문서 '+p.items.length+'건을 유료 알림톡 1건으로 안내할까요?'))return;
       reload.disabled=send.disabled=true;list.inert=true;note.textContent='안내 요청 중입니다.';
       let message;
       try{
        const r=await api({action:'inbox_send',key:p.key,name:p.name,stamp:p.stamp,documents:p.items.length,templateId:spec.id,count:1,confirmPaid:true},30000);
        message=identity+' · '+(results[r.state]||'접수 여부 확인 필요');
       }catch(err){message=err.message==='inbox_changed'?'결재 내역이나 최근 발송 상태가 바뀌어 발송하지 않았습니다.':'접수 여부를 확인할 수 없습니다. 재요청 전 발송 내역을 확인하세요.'}
       finally{reload.disabled=false;list.inert=false}
       if(live()){box.scrollTop=0;await preview(message)}
      };
      row.append(send);list.append(row);
     }
    }catch{if(live())note.textContent=message+' 발송 대상과 템플릿을 불러오지 못했습니다. 새로고침해 주세요.'}
    finally{reload.disabled=false}
   }
   reload.onclick=()=>preview();preview();
  }
  function addNoticeButton(container){
   if(!admin||!container||container.querySelector('[data-inbox-notice]'))return;
   const b=document.createElement('button');b.type='button';b.dataset.inboxNotice='';b.textContent='결재 대기 안내';
   b.onclick=noticeDialog;container.append(b);
  }
  let counterSeq=0;
  function setInboxCount(n){
    counterSeq++;
    if(!Number.isInteger(n))return;
    host.setTaskCount('approvals',n);
    if(allApprovals){
     allApprovals.querySelector('b').textContent=n+'건 ';
     allApprovals.classList.toggle('has-pending',n>0);
    }
  }
  async function countInbox(){
    if(!moduleAvailable(entry('approvals')))return;
    const seq=++counterSeq;
    try{
     const {count}=await api({action:'inbox_count'});
     if(sameUser()&&seq===counterSeq)setInboxCount(count);
    }catch{/* Keep the last confirmed number until another successful refresh. */}
  }
  const homeInbox=host.querySelector('.home-inbox');
  const homeList=homeInbox.querySelector('.home-inbox-list'),homeCount=homeInbox.querySelector('h2 span');
  const homeMessage=homeInbox.querySelector('[role=status]'),mine=homeInbox.querySelector('[data-mine]');
  const allApprovals=homeInbox.querySelector('[data-all-approvals]'),retryInbox=homeInbox.querySelector('[data-retry-inbox]');
  let homeInboxSeq=0,homeStart=0,homeSize=0;
  const pageButtons=homeInbox.querySelectorAll('[data-inbox-page]');
  function pageInbox(direction=0){
   const width=homeInbox.clientWidth;
   const size=width>=1010?3:width>=670?2:1;
   const total=homeList.childElementCount;
   if(!direction&&homeSize===size)return;
   homeSize=size;
   const last=Math.max(0,Math.ceil(total/size)-1);
   homeStart=Math.max(0,Math.min(last,Math.floor(homeStart/size)+direction))*size;
   homeList.style.setProperty('--slots',Math.max(1,Math.min(size,total)));
   Array.from(homeList.children).forEach((button,index)=>{button.hidden=index<homeStart||index>=homeStart+size});
   pageButtons.forEach((button,i)=>{
    button.hidden=total<=size;
    button.disabled=i===0?homeStart===0:homeStart+size>=total;
   });
  }
  for(const button of pageButtons)button.onclick=()=>pageInbox(Number(button.dataset.inboxPage));
  const resizeInbox=()=>pageInbox();
  const inboxResize=typeof ResizeObserver==='function'?new ResizeObserver(resizeInbox):null;
  if(inboxResize)inboxResize.observe(homeInbox);
  else window.addEventListener('resize',resizeInbox);
  mine.onclick=()=>{if(sameUser()&&active==='home')void showInbox()};
  if(allApprovals)allApprovals.onclick=()=>{if(sameUser()&&active==='home')void selectMenu('approvals')};
  function inboxState(state,message,count){
   const ready=state==='pending'||state==='empty';
   homeInbox.dataset.state=state;
   homeCount.hidden=!ready;
   homeCount.textContent=ready?count+'건':'';
   homeMessage.textContent=message;
   homeMessage.hidden=!message;
   mine.hidden=!ready;
   if(allApprovals)allApprovals.hidden=!ready;
   retryInbox.hidden=state!=='error';
   homeList.replaceChildren();
   homeStart=homeSize=0;
   for(const button of pageButtons)button.hidden=true;
  }
  function resetHomeInbox(){
   homeInboxSeq++;
   inboxState('loading','결재 목록을 확인하고 있습니다.');
   if(allApprovals){allApprovals.querySelector('b').textContent='';allApprovals.classList.remove('has-pending')}
  }
  host.inboxCatalogError=()=>{
   if(!sameUser()||active!=='home')return;
   homeInboxSeq++;
   inboxState('error','결재 메뉴를 불러오지 못했습니다.');
   retryInbox.onclick=()=>{resetHomeInbox();void host.reloadCatalog()};
  };
  async function refreshHomeInbox(){
   if(!sameUser()||active!=='home')return resetHomeInbox();
   if(!moduleAvailable(entry('approvals'))){
    homeInboxSeq++;
    inboxState('unavailable','현재 계정에서는 결재 메뉴를 이용할 수 없습니다.');
    return;
   }
   const seq=++homeInboxSeq;
   const live=()=>seq===homeInboxSeq&&sameUser()&&active==='home'&&moduleAvailable(entry('approvals'));
   try{
    // The admin total includes other recipients. Only display rows from the personal list.
    const {items}=await api({action:'inbox_list'});
    if(!live())return;
    if(!Array.isArray(items))throw Error('missing_inbox');
    if(!admin)setInboxCount(items.length);
    if(!items.length)return inboxState('empty','현재 결재할 문서가 없습니다.',0);
    inboxState('pending','',items.length);
    for(const [index,item] of items.entries()){
     const b=document.createElement('button');b.type='button';
     const label=inboxModule[item.module]||'결재',at=item.at?'요청 '+inboxTime(item.at):'';
     b.title=[label,item.title,at].filter(Boolean).join(' · ');
     b.setAttribute('aria-label',(index+1)+' / '+items.length+' '+b.title+' 결재하기');
     b.innerHTML='<span>'+safe(label)+'</span><small>'+(item.at?'<time>'+safe(date(item.at).slice(5))+' · </time>':'')+
       (index+1)+'/'+items.length+'</small><strong>'+safe(item.title)+'</strong><b>결재 ›</b>';
     b.onclick=()=>{if(live())void showInbox(null,'',item)};
     homeList.append(b);
    }
    pageInbox();
   }catch{
    if(!live())return;
    inboxState('error','내 결재 목록을 불러오지 못했습니다.');
    retryInbox.onclick=()=>{resetHomeInbox();refreshInbox()};
   }
  }
  function refreshInbox(){
   if(admin||active!=='home')void countInbox();
   void refreshHomeInbox();
  }
  function adminGroups(panel,rows){
    const output=panel.querySelector('.inbox-groups'),query=panel.querySelector('[data-inbox-search]').value.trim().toLowerCase();
    const mode=panel.dataset.mode,byPerson=mode==='person';
    const groups=new Map(),people=new Set(),documents=new Set();let assignments=0;
    for(const r of rows){
      const doc=r.module+':'+r.document;
      const who=[r.name,r.position,'·',r.site].filter(Boolean).join(' ');
      const what=[inboxModule[r.module],r.title,r.day].filter(Boolean).join(' · ');
      if(query&&!(who+' '+what).toLowerCase().includes(query))continue;
      const key=byPerson?r.person:doc;
      people.add(r.person);documents.add(doc);assignments++;
      if(!groups.has(key))groups.set(key,{label:byPerson?who:what,rows:[]});
      groups.get(key).rows.push({label:byPerson?what:who,at:r.at});
    }
    output.replaceChildren();
    const summary=document.createElement('p');
    summary.textContent='결재자 '+people.size+'명 · 문서 '+documents.size+'건 · 대기 서명 '+assignments+'건';
    output.append(summary);
    if(!groups.size){summary.textContent=query?'검색 결과가 없습니다.':'현재 결재 대기 중인 문서가 없습니다.';return}
    for(const group of groups.values()){
      const line=document.createElement('details');
      line.open=groups.size<=5||!!query;
      line.innerHTML='<summary><strong>'+safe(group.label)+'</strong><b>'+group.rows.length+(byPerson?'건':'명')+'</b></summary>'+
       group.rows.map(r=>'<div><span>'+safe(r.label)+'</span><time>요청 '+safe(inboxTime(r.at))+'</time></div>').join('');
      output.append(line);
    }
  }
  function approvalWorkspace(){
   let panel=host.querySelector('[data-list-workspace=approvals]');
   if(!panel){
    panel=document.createElement('section');panel.className='hub-tool-panel';panel.dataset.listWorkspace='approvals';
    panel.innerHTML='<div class="section-head"><h2>통합결재 대기</h2><div class="inbox-tools"><button type="button" data-inbox-refresh>새로고침</button></div></div>'+
     (admin?'<nav class="hub-category-tabs inbox-view" aria-label="결재 조회 기준">'+[['person','결재자별'],['document','건별'],['mine','내 결재 목록'],['work','내 검토 업무']].map(([k,v])=>'<button type="button" data-view="'+k+'">'+v+'</button>').join('')+'</nav><section class="inbox-all"><input data-inbox-search type="search" placeholder="이름, 사업장, 문서 검색" aria-label="결재 대기 검색"><div class="inbox-groups" aria-live="polite"></div></section><div data-approval-standard hidden><div data-approval-list></div></div>':'')+
      '<section class="inbox-personal" hidden></section>';
    host.append(panel);addNoticeButton(panel.querySelector('.inbox-tools'));
    let rows=null;
    const box=panel.querySelector('.inbox-groups');
    panel.choose=async(mode,reload=false)=>{
     if(mode==='mine')return showInbox();
     if(!admin)return;
     const seq=++inboxSequence;
     inboxVerification={};returnModule='';panel.displayMode(mode);
     if(mode==='work'){
      paintApprovals();
      if(reload)await Promise.allSettled([window.enlIncidentPullNow?.(false),risk?.refresh?.(),policy?.syncEdition?.()]);
      if(sameUser())paintApprovals();
      return;
     }
     if(!rows||reload){
      rows=null;box.textContent='대기 목록을 불러오는 중입니다.';
      try{
       const r=await api({action:'inbox_overview'});
       if(!sameUser()||!panel.isConnected||seq!==inboxSequence)return;
       rows=r.rows;setInboxCount(rows.length);
      }catch{if(seq===inboxSequence)box.textContent='전체 목록을 불러오지 못했습니다. 새로고침해 주세요.';return}
     }
     adminGroups(panel,rows);
    };
    panel.displayMode=mode=>{
      panel.dataset.mode=mode;
      panel.querySelector('.inbox-personal').hidden=mode!=='mine';
      if(!admin)return;
      for(const btn of panel.querySelectorAll('.inbox-view button'))btn.setAttribute('aria-pressed',String(btn.dataset.view===mode));
      panel.querySelector('.inbox-all').hidden=!['person','document'].includes(mode);
      panel.querySelector('[data-approval-standard]').hidden=mode!=='work';
    };
    for(const btn of panel.querySelectorAll('.inbox-view button'))btn.onclick=()=>panel.choose(btn.dataset.view);
    if(admin)panel.querySelector('[data-inbox-search]').oninput=()=>{if(rows)adminGroups(panel,rows)};
    const refresh=panel.querySelector('[data-inbox-refresh]');
    refresh.onclick=async()=>{refresh.disabled=true;try{await panel.choose(panel.dataset.mode,true)}finally{refresh.disabled=false}};
   }
   panel.hidden=false;
   if(!openingInbox)void panel.choose(panel.dataset.mode||(admin?'person':'mine'),true);
  }
  let openingInbox=false;
  async function showInbox(link,message='',requested){
   if(!sameUser())return;
   if(active!=='approvals'){
    openingInbox=true;
    try{if(!await selectTab('approvals',false,'all',false,undefined,true))return}finally{openingInbox=false}
   }
   if(!sameUser()||active!=='approvals')return;
   const panel=host.querySelector('[data-list-workspace=approvals]'),box=panel?.querySelector('.inbox-personal');
   if(!box)return;
   const seq=++inboxSequence;
   const live=()=>seq===inboxSequence&&sameUser()&&active==='approvals'&&box.isConnected&&!box.hidden;
   returnModule='';panel.displayMode('mine');
   const heading=document.createElement('h3'),result=document.createElement('p');
   heading.textContent=u.name+'님의 결재 대기 목록';heading.tabIndex=-1;
   result.setAttribute('role','status');result.textContent='현재 결재할 문서를 확인하고 있습니다.';
   box.replaceChildren(heading,result);
   try{
    const {items}=await api({action:'inbox_list',...(link?{link}:{})});
    if(!live())return;
    if(!admin)setInboxCount(items.length);else countInbox();
    heading.textContent+=' · '+items.length+'건';
    result.textContent=[message,items.length?'요청이 오래된 순서입니다. 문서별로 내용을 확인하고 결재해 주세요.':'현재 결재할 문서가 없습니다.'].filter(Boolean).join(' ');
    if(!items.length)inboxVerification={};
    // Revalidate the exact document after entering the inbox. Never open by row position.
    let selected;
    for(const item of items){
     const t=item.target,b=document.createElement('button');
     b.type='button';b.className='inbox-doc';
     b.innerHTML='<span>'+safe(inboxModule[item.module])+'</span><strong>'+safe(item.title)+'</strong><small>'+safe([t.day&&'발생 '+t.day,'요청 '+inboxTime(item.at)].filter(Boolean).join(' · '))+'</small><b>결재하기 ›</b>';
     b.onclick=async()=>{
      if(!live()||b.disabled)return;
      b.disabled=true;
      try{
       if(!await allowed(item.module)||!live())return;
       if(item.module==='incident'){
        const r=await window.enlPasswordSign(t.incident,{inbox:inboxVerification,multiple:items.filter(x=>x.module==='incident').length>1});
        if(!live())return;
        if(r.changed){window.enlDeviceAuth?.clear();location.reload();return}
        if(r.signed){
         void window.enlIncidentPullNow?.(false)?.catch(()=>{});
         await showInbox(null,'서명을 저장했습니다.');
        }else await showInbox();
       }else{
        returnModule=item.module;
        const resume=item.module==='risk'?{site:t.site,riskEntry:t}:{policyEntry:true,link:t.edition,kind:t.kind};
        if(!await selectTab(item.module,false,'all',true,resume))returnModule='';
       }
      }catch{if(live())result.textContent='문서를 열지 못했습니다. 목록을 새로고침해 주세요.'}
      finally{b.disabled=false}
     };
     box.append(b);
     if(requested&&requested.module===item.module&&requested.at===item.at&&
        JSON.stringify(requested.target)===JSON.stringify(t))selected=b;
    }
    if(requested){
     if(selected)await selected.onclick();
     else result.textContent='선택한 문서의 결재 상태가 변경되었습니다. 최신 목록을 확인해 주세요.';
    }
    if(message){heading.focus();heading.scrollIntoView({block:'start'})}
   }catch(e){
    if(live())result.textContent=(message?message+' ':'')+(e.message==='inbox_forbidden'?'링크가 만료되었거나 수신 계정과 다릅니다. 로그인한 계정과 사업장을 확인하세요.':'최신 목록을 불러오지 못했습니다. 새로고침해 주세요.');
   }
  }
  host.finishInbox=key=>{
   if(!sameUser()||returnModule!==key||active!==key)return false;
   returnModule='';
   setTimeout(()=>{if(sameUser()&&active===key)void showInbox(null,'결재 처리를 완료했습니다.')},0);
   return true;
  };
  function paintRecent(){const box=host.querySelector('[data-list=recent]');box.replaceChildren();for(const r of recent.slice(0,homeFeedLimit))rowButton(box,r.sentence||r.incident_title,relative(r.happened_at),()=>openActivity(r));if(!recent.length)box.innerHTML='<p class="hub-empty">'+safe(recentError||'최근 업무 기록이 없습니다.')+'</p>'}
  function openActivity(r){const d=dialog(host,'작업 기록'),box=d.querySelector('.hub-dialog-body');box.innerHTML='<p>'+safe(r.sentence)+'</p><p>'+safe(r.actor_name||'')+' / '+safe(date(r.happened_at))+' '+safe(time(r.happened_at))+'</p>';if(r.module_key==='incident'&&scopedIncidents().some(i=>i.id===r.incident_id)){const b=document.createElement('button');b.textContent='사고 내용 보기';b.onclick=()=>openIncident(r.incident_id);box.append(b)}}
  async function loadRecent(){recentLink.closest('section').hidden=recentLink.hidden=!window.enlHistoryAvailable?.(u);if(recentLink.hidden){recentError='조회 가능한 작업 기록이 없습니다.';paintRecent();return}try{const r=await api({action:'activity_list',feed:'all',recentOnly:true});if(!sameUser())return;recent=r.rows||[];recentError=''}catch{recentError='작업 기록을 불러오지 못했습니다.'}if(sameUser())paintRecent()}
  const player=host.querySelector('[data-list=incidentAlerts]');
  let alerts=[],alertIndex=0,alertSeq=0,rotation,expiry,visibleAlert=true,rotationPaused=false;
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches||navigator.connection?.saveData;
  function setAlerts(rows){
   const id=alerts[alertIndex]?.id;
   alerts=rows.filter(x=>!x.expires_at||Date.parse(x.expires_at)>Date.now());
   alertIndex=Math.max(0,alerts.findIndex(x=>x.id===id));
   clearTimeout(expiry);
   const end=Math.min(...alerts.filter(x=>x.expires_at).map(x=>Date.parse(x.expires_at)));
   if(Number.isFinite(end))expiry=setTimeout(()=>{if(sameUser())setAlerts(alerts)},Math.min(2147483646,end-Date.now()+10));
   drawAlert();
  }
  const inView=()=>sameUser()&&active==='home'&&visibleAlert&&!document.hidden;
  function syncPlayback(){
   clearTimeout(rotation);
   const v=player.querySelector('video');
   if(!inView()){v?.pause();return}
   if(v){if(!reduced&&!rotationPaused&&v.muted&&!v.dataset.stopped)v.play().catch(()=>{});return}
   if(alerts.length>1&&!rotationPaused&&!reduced&&!player.matches(':focus-within')&&!player.querySelector('[aria-busy]')){
    rotation=setTimeout(()=>{if(inView())changeAlert(1)},10000);
   }
  }
  function changeAlert(step){alertIndex=(alertIndex+alerts.length+step)%alerts.length;drawAlert()}
  let watch;
  const visibility=()=>{
   if(!sameUser())return;
   syncPlayback();
   if(!document.hidden&&active==='home'&&catalog)refreshInbox();
  };
  if(window.IntersectionObserver){
   watch=new IntersectionObserver(([e])=>{visibleAlert=e.isIntersecting;syncPlayback()},{threshold:0.15});
   watch.observe(player);
   document.addEventListener('visibilitychange',visibility);
  }
  player.onfocusin=()=>clearTimeout(rotation);
  player.onfocusout=()=>setTimeout(syncPlayback,0);
  async function videoElement(id){
   const {url}=await api({action:'platform_alert_play',id});
   const v=document.createElement('video');v.controls=true;v.playsInline=true;v.preload='metadata';v.src=url;
   return v;
  }
  async function drawAlert(){
   const seq=++alertSeq,x=alerts[alertIndex];
   clearTimeout(rotation);player.querySelector('video')?.pause();
   player.innerHTML='<div class="alert-frame"></div>';
   const frame=player.firstChild;
   if(!x){
    frame.innerHTML='<div class="alert-wait">'+svg('incident',icons)+'<strong>'+safe(contentError?'사고알리미를 불러오지 못했습니다.':'등록된 사고알리미가 없습니다.')+'</strong>'+(admin?'<small>세로 영상 또는 PDF를 등록하세요.</small><button type="button">＋ 등록하기</button>':'')+'</div>';
    if(admin)frame.querySelector('button').onclick=()=>editContent({kind:'alert'});
    return;
   }
   const live=()=>seq===alertSeq&&sameUser()&&frame.isConnected;
   const detail=document.createElement('button');detail.className='alert-title';detail.type='button';
   detail.textContent=x.title;detail.title=x.title;detail.onclick=()=>readContent(x);player.append(detail);
   if(alerts.length>1){
    const nav=document.createElement('div');nav.className='alert-controls';
    nav.innerHTML='<button type="button" aria-label="이전 사고알리미">‹</button><span>'+(alertIndex+1)+' / '+alerts.length+'</span><button type="button" aria-label="다음 사고알리미">›</button>';
    nav.firstChild.onclick=()=>changeAlert(-1);nav.lastChild.onclick=()=>changeAlert(1);
    if(!reduced){
     const pause=document.createElement('button');pause.type='button';pause.textContent=rotationPaused?'재개':'정지';
     pause.onclick=()=>{rotationPaused=!rotationPaused;pause.textContent=rotationPaused?'재개':'정지';if(rotationPaused)player.querySelector('video')?.pause();else pause.blur();syncPlayback()};
     nav.append(pause);
    }
    player.append(nav);
   }
   const open=document.createElement('button');open.type='button';open.className='alert-cover';open.setAttribute('aria-label',x.title+' 자세히 보기');open.onclick=detail.onclick;
   frame.setAttribute('aria-busy','true');frame.textContent='미리보기 준비 중';
   const fallback=label=>{open.textContent=label;frame.replaceChildren(open)};
   try{
    if(active!=='home'){fallback(x.title);return}
    if(x.video){
     const v=await videoElement(x.id);if(!live())return;
     v.muted=true;v.defaultMuted=true;v.loop=alerts.length===1&&!reduced;
     v.onpause=()=>{if(inView()&&!rotationPaused&&!v.ended)v.dataset.stopped='1'};
     v.onplay=()=>delete v.dataset.stopped;
     v.onended=()=>{if(live()&&inView()&&alerts.length>1&&!reduced&&!rotationPaused)changeAlert(1)};
     v.onerror=()=>{if(live()){fallback('영상 다시 열기');open.onclick=drawAlert}};
     frame.replaceChildren(v);return;
    }
    const {files}=await api({action:'platform_board_detail',id:x.id});
    if(!live())return;
    const asset=files?.find(f=>/\.pdf$/i.test(f.name))||files?.find(f=>/^image\//.test(f.mime));
    if(!asset){fallback(x.title);return}
    const {file}=await api({action:'platform_board_file',id:x.id,assetId:asset.id},60000);
    if(!live())return;
    if(/\.pdf$/i.test(asset.name)){
     const lib=await window.enlLoadDocumentPdf(),root=new URL('assets/vendor/pdfjs-5.6.205/',document.baseURI).href;
     const task=lib.getDocument({data:Uint8Array.from(atob(file.base64),c=>c.charCodeAt(0)),isEvalSupported:false,cMapUrl:root+'cmaps/',cMapPacked:true,standardFontDataUrl:root+'standard_fonts/',wasmUrl:root+'wasm/'});
     try{
      const pdf=await task.promise,page=await pdf.getPage(1),size=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:Math.min(720/size.width,1280/size.height)});
      const canvas=document.createElement('canvas');canvas.width=viewport.width;canvas.height=viewport.height;
      await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
      open.append(canvas);
     }finally{await task.destroy()}
    }else{
     const img=document.createElement('img');img.alt=x.title;img.src='data:'+asset.mime+';base64,'+file.base64;open.append(img);
    }
    if(live())frame.replaceChildren(open);
   }catch{if(live())fallback('게시글에서 확인하기')}
   finally{if(live()){frame.removeAttribute('aria-busy');syncPlayback()}}
  }
  function clipInput(form,item){
    const field=document.createElement('section');field.className='clip-upload';
    field.innerHTML='<label>사고알리미 영상 (선택)<input name="clip" type="file" accept="video/mp4,.mp4"></label><small>세로 9:16 · MP4 최대 50MB. 영상이 없으면 첨부한 PDF 첫 페이지 또는 사진을 표시합니다.</small>'+
    (item.alert_video?'<label><input type="checkbox" name="dropClip"> 기존 영상 제거</label>':'');
    form.querySelector('[data-file-section]').before(field);
    const input=form.elements.clip;
    let blob='';
    const clean=()=>{if(blob)URL.revokeObjectURL(blob);field.querySelector('video')?.remove();blob='';delete input.dataset.uploaded};
    form.closest('dialog').addEventListener('close',clean,{once:true});
    input.onchange=()=>{
     clean();const file=input.files[0];input.setCustomValidity('');
     if(form.elements.dropClip)form.elements.dropClip.disabled=!!file;
     if(!file)return;
     if(!/\.mp4$/i.test(file.name)||file.size>52428800||file.size<16){input.setCustomValidity('50MB 이하의 MP4 파일을 선택하세요.');input.reportValidity();return}
     const v=document.createElement('video');v.playsInline=true;v.controls=true;v.preload='metadata';
     v.onerror=()=>{if(v.isConnected){input.setCustomValidity('재생할 수 있는 MP4 파일을 선택하세요.');input.reportValidity()}};
     v.src=blob=URL.createObjectURL(file);field.append(v);
    };
  }
  async function sendClip(form,payload,note){
    const input=form.elements.clip,file=input.files[0];
    if(!file){if(form.elements.dropClip?.checked)payload.alertVideo=null;return}
    if(input.dataset.uploaded){payload.alertVideo=input.dataset.uploaded;return}
    if(await file.slice(4,8).text()!=='ftyp')throw Error('invalid_clip');
    note.textContent='영상을 업로드하고 있습니다.';
    const {url,id}=await api({action:'platform_alert_upload',size:file.size},20000);
    if(!sameUser()||!form.isConnected)throw Error('cancelled');
    const response=await fetch(url,{method:'PUT',body:file,headers:{'Content-Type':'video/mp4','x-upsert':'false'},credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok)throw Error('clip_upload');
    input.dataset.uploaded=payload.alertVideo=id;
    note.textContent='게시글을 저장하고 있습니다.';
  }
  const monthly=host.querySelector('[data-list=schedule]');
  // Prefer the following Monday on weekends, keeping the selection inside the displayed month.
  function visibleDay(date){
   const dt=new Date(date+'T00:00:00Z'),dow=dt.getUTCDay();
   if(dow>0&&dow<6)return date;
   dt.setUTCDate(dt.getUTCDate()+(dow===6?2:1));
   const monday=dt.toISOString().slice(0,10);
   if(monday.slice(0,7)===date.slice(0,7))return monday;
   dt.setUTCDate(dt.getUTCDate()-3);
   return dt.toISOString().slice(0,10);
  }
  let selectedDay=visibleDay(day()),calendarSeq=0,calendarTimer,events=[],feedSeq=0,newsType='all';
  const monthKey=()=>selectedDay.slice(0,7);
  const onDay=d=>events.filter(x=>x.from<=d&&x.to>=d);
  function paintMonth(){
   const [year,month]=monthKey().split('-').map(Number);
   const start=new Date(Date.UTC(year,month-1,1)).getUTCDay(),last=new Date(Date.UTC(year,month,0)).getUTCDate();
   let cells=start>=1&&start<=5?start-1:0;
   let grid=[...'월화수목금'].map(w=>'<span>'+w+'</span>').join('')+'<i></i>'.repeat(cells);
   for(let n=1;n<=last;n++){
    const weekday=(start+n-1)%7;
    if(weekday===0||weekday===6)continue;
    cells++;
    const d=monthKey()+'-'+String(n).padStart(2,'0'),items=onDay(d),holiday=window.ENLSchedule?.holidays?.[d];
    const label=holiday||items[0]?.label||'';
    grid+='<button type="button" data-date="'+d+'" aria-label="'+safe(d+' '+(holiday||'')+' 일정 '+items.length+'건')+'" aria-pressed="'+(d===selectedDay)+'"'+(d===day()?' aria-current="date"':'')+(holiday?' class="holiday"':'')+'><b>'+n+'</b>'+
      (items.length?'<i>'+items.length+'</i>':'')+'<small>'+safe(label)+'</small></button>';
   }
   const list=onDay(selectedDay);
   monthly.innerHTML='<div class="month-bar"><button type="button" data-step="-1" aria-label="이전 달">‹</button><strong>'+year+'년 '+month+'월</strong><button type="button" data-step="1" aria-label="다음 달">›</button><button type="button" data-step="0">'+(day()===visibleDay(day())?'오늘':'이번 달')+'</button></div>'+
    '<div class="month-grid">'+grid+'<i></i>'.repeat((5-cells%5)%5)+'</div><div class="month-detail"><b>'+Number(selectedDay.slice(5,7))+'월 '+Number(selectedDay.slice(-2))+'일</b><div></div></div>';
   const detail=monthly.querySelector('.month-detail div');
   for(const item of list){
    const btn=document.createElement('button');btn.type='button';
    btn.innerHTML='<time>'+safe(item.from<selectedDay?'계속':time(item.x.starts_at))+'</time>'+safe(item.label);
    btn.onclick=()=>readContent({...item.x,kind:'event'});detail.append(btn);
   }
   if(!list.length)detail.textContent=window.ENLSchedule?.holidays?.[selectedDay]||'등록된 일정이 없습니다.';
   for(const btn of monthly.querySelectorAll('[data-date]'))btn.onclick=()=>{
    selectedDay=btn.dataset.date;paintMonth();monthly.querySelector('[aria-pressed=true]').focus({preventScroll:true});
   };
   for(const btn of monthly.querySelectorAll('[data-step]'))btn.onclick=()=>{
    const step=Number(btn.dataset.step);
    selectedDay=visibleDay(step?new Date(Date.UTC(year,month-1+step,1)).toISOString().slice(0,10):day());
    loadMonth();
   };
  }
  async function loadMonth(){
   const seq=++calendarSeq,from=monthKey()+'-01',today=day();
   const [y,m]=monthKey().split('-').map(Number),to=new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);
   clearTimeout(calendarTimer);
   calendarTimer=setTimeout(()=>{if(sameUser()){if(selectedDay===visibleDay(today))selectedDay=visibleDay(day());loadMonth()}},Math.max(50,Date.parse(today+'T00:00:00+09:00')+86400050-Date.now()));
   monthly.textContent='일정을 불러오는 중입니다.';
   try{
    const r=await api({action:'platform_schedule_list',from,to});
    if(!sameUser()||seq!==calendarSeq)return;
    events=r.items.map(x=>({x,from:day(new Date(x.starts_at)),to:day(new Date(x.ends_at||x.starts_at)),label:window.ENLSchedule?.leaveOf?.(x)||x.title})).sort((a,b)=>Date.parse(a.x.starts_at)-Date.parse(b.x.starts_at));
    paintMonth();
   }catch{
    if(!sameUser()||seq!==calendarSeq)return;
    monthly.innerHTML='월간 일정을 불러오지 못했습니다. <button type="button">다시 조회</button>';
    monthly.querySelector('button').onclick=loadMonth;
   }
  }
  function paintContent(){
   const box=host.querySelector('[data-list=bulletins]');
   box.innerHTML='<nav aria-label="공지사항 구분">'+[['all','전체'],['notice','공지사항'],['news','안전뉴스']].map(([key,label])=>'<button type="button" aria-pressed="'+(key===newsType)+'" data-news="'+key+'">'+label+'</button>').join('')+'</nav>';
   for(const b of box.querySelectorAll('[data-news]'))b.onclick=()=>{newsType=b.dataset.news;paintContent()};
   const news=content.notices.filter(x=>newsType==='all'||x.kind===newsType)
    .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
   for(const item of news.slice(0,5)){
    const b=document.createElement('button');b.type='button';b.className='home-story';b.title=item.title;
    const tag=item.kind==='news'?'안전뉴스':item.label==='important'?'중요':'공지';
    b.innerHTML='<span class="'+(item.kind==='news'?'news':item.label==='important'?'urgent':'')+'">'+tag+'</span><strong>'+safe(item.title)+'</strong><time>'+safe(date(item.created_at).slice(5))+'</time>';
    b.onclick=()=>readContent(item);box.append(b);
   }
   if(!news.length)box.insertAdjacentHTML('beforeend','<p class="hub-empty">'+safe(contentError||'등록된 게시물이 없습니다.')+'</p>');
   paintFavorites();
  }
  async function loadContent(){await Promise.all([loadHomeFeed(),loadMonth()])}
  async function loadHomeFeed(){
   const seq=++feedSeq;
   try{
    const r=await api({action:'platform_hub',homeFeed:true,includePublicationSites:admin});
    if(!sameUser()||seq!==feedSeq)return;
    const feed=r.feed||[];
    content={publicationSites:r.publicationSites,notices:[...(r.notices||[]),...feed.filter(x=>x.kind==='news')],events:r.events||[],favorites:r.favorites||[]};
    loaded=true;contentError='';
    setAlerts(feed.filter(x=>x.kind==='alert'));
   }catch{contentError='자료를 불러오지 못했습니다. 더보기에서 다시 시도하세요.';if(sameUser()&&seq===feedSeq)setAlerts([])}
   if(sameUser()&&seq===feedSeq)paintContent();
  }
  function renderPostBody(x,body){
    if(x.document){
     const campaign=Object.entries(bannerNotices).find(([,notice])=>notice[0]===x.id);
     if(campaign){body.classList.add('hub-campaign-article');body.dataset.campaign=campaign[0]}
     body.classList.add('hub-rich-body');boardRender(x.document,body);return;
    }
    for(const part of String(x.body||'').split(/(https?:\/\/[^\s<>"']+)/gi)){
      if(/^https?:\/\//i.test(part)){const a=document.createElement('a');a.href=part;a.textContent=part;a.target='_blank';a.rel='noopener noreferrer';body.append(a)}
      else body.append(part);
    }
  }
  function backToBoardList(panel){
    const detail=panel.querySelector('.hub-board-post');
    if(!detail)return;
    detail.remove();panel.querySelector('.hub-board-list').hidden=false;
    const origin=[...panel.querySelectorAll('[data-post-id]')].find(b=>b.dataset.postId===detail.dataset.id);
    (origin||panel.querySelector('input[type=search]'))?.focus({preventScroll:true});
    window.scrollTo(0,Number(detail.dataset.listScroll)||0);
  }
  host.boardHistory=state=>{
    if(!fieldAccount&&state?.enlCard?.owner===userKey&&sameUser()){
      if(active==='safetyCard')safetyCards.restore(state.enlCard.id);
      else{
        const retained=retainedTabs.has('safetyCard');
        selectTab('safetyCard').then(ok=>{if(ok&&retained)safetyCards.restore(state.enlCard.id);});
      }
      return true;
    }
    if(active==='safetyCard'&&state?.enlHub===userKey){
      if(!safetyCards.canLeave()){history.pushState({enlModuleEntry:userKey},'');safetyCards.remember();return true;}
      selectTab('home');return true;
    }
    if(state?.enlHub===userKey&&host.backOne()){
      // The shell stores one browser entry per module, so re-arm it while there are inner pages.
      if(active!=='home')history.pushState({enlModuleEntry:userKey},'');
      return true;
    }
    if(!boards[active]||!sameUser())return false;
    const entry=state?.enlBoardPost;
    if(entry&&entry.owner===userKey&&entry.key===active){
      readContent({id:entry.id,kind:entry.kind},active,false);return true;
    }
    const panel=host.querySelector('[data-list-workspace="'+active+'"]');
    if(state?.enlModuleEntry===userKey&&panel?.querySelector('.hub-board-post')){backToBoardList(panel);return true}
    return false;
  };
  async function readContent(x,originKey,push=true){
    const key=boardKey(x.kind);
    if(!key&&x.kind==='event')return window.ENLSchedule.open(scheduleContext(),x,()=>host.querySelector('[data-list-workspace="schedule"]')?._schedule?.reload());
    if(!key){
      const d=dialog(host,'일정 상세'),box=d.querySelector('.hub-dialog-body');
      box.innerHTML='<h3>'+safe(x.title)+'</h3><p class="hub-detail-meta">'+safe(x.site_name||'전체 사업장')+' / '+safe(date(x.starts_at)+' '+time(x.starts_at)+' ~ '+time(x.ends_at))+'</p><div class="hub-detail-body"></div>';
      renderPostBody(x,box.lastElementChild);
      if(admin){box.insertAdjacentHTML('beforeend',action('edit-content','수정'));box.lastElementChild.onclick=()=>{d.close();editContent(x)}}
      return;
    }
    const view=originKey||key;
    if(active!==view&&!await selectTab(view))return;
    const panel=host.querySelector('[data-list-workspace="'+view+'"]');
    if(!panel||active!==view)return;
    const list=panel.querySelector('.hub-board-list'),old=panel.querySelector('.hub-board-post');
    const post=document.createElement('article');post.className='hub-board-post';post.dataset.id=x.id;
    post.dataset.listScroll=old?.dataset.listScroll||String(window.scrollY);
    if(old)old.replaceWith(post);else list.after(post);
    list.hidden=true;
    post.innerHTML='<div class="hub-post-heading"><header><button type="button" data-board-back aria-label="목록으로 돌아가기">← 목록</button><h3 tabindex="-1">게시글</h3></header></div><p role="status">불러오는 중입니다.</p>';
    const back=post.querySelector('[data-board-back]');back.onclick=()=>{
      if(history.state?.enlBoardPost?.id===x.id&&history.state.enlBoardPost.owner===userKey)history.back();else backToBoardList(panel);
    };
    if(push){
      const state={enlBoardPost:{owner:userKey,key:view,id:x.id,kind:x.kind}};
      if(history.state?.enlBoardPost)history.replaceState(state,'');else history.pushState(state,'');
    }
    const current=()=>post.isConnected&&sameUser();
    window.scrollTo(0,0);
    let files;try{const r=await api({action:'platform_board_detail',id:x.id});if(!current())return;x=r.item;files=r.files||[]}
    catch{if(current())post.querySelector('[role=status]').textContent='게시글을 불러오지 못했습니다. 목록에서 다시 열어 주세요.';return}
    post.querySelector('[role=status]').remove();
    const title=post.querySelector('h3');title.innerHTML=safe(x.title)+boardMediaIcons(x,files);title.focus({preventScroll:true});
    const meta=document.createElement('div');meta.className='hub-post-meta';
    meta.innerHTML='<span class="hub-board-badge">'+safe(boards[key].title)+'</span><span>작성자 '+safe(x.author_name||'미상')+'</span><time>'+safe(date(x.created_at)+' '+time(x.created_at))+'</time><span>'+safe(x.shared_sites?.length>1?(x.site_name||'선택 사업장')+' 외 '+(x.shared_sites.length-1)+'곳':x.site_name||'전체 사업장')+'</span>'+(boardPinned(x)?'<span class="hub-board-pin">상단 고정</span>':'')+(x.label==='important'?'<span class="board-important">중요</span>':'')+(x.expires_at?'<span>만료 '+safe(date(x.expires_at)+' '+time(x.expires_at))+'</span>':'');
    if(canManageBoard(x)){
     meta.insertAdjacentHTML('beforeend',action('edit-content','수정')+action('delete-content','삭제'));
     meta.querySelector('[data-hub=edit-content]').onclick=()=>{post.querySelector('video')?.pause();editContent({...x,_files:files})};
     meta.querySelector('[data-hub=delete-content]').onclick=()=>deleteBoardPost(x);
    }
    post.querySelector('.hub-post-heading').append(meta);
    const bodySection=document.createElement('section');bodySection.className='hub-post-content';bodySection.setAttribute('aria-label','게시글 내용');
    bodySection.innerHTML='<h4 class="hub-post-section-label">본문</h4>';
    const body=document.createElement('div');body.className='hub-detail-body';bodySection.append(body);post.append(bodySection);renderPostBody(x,body);
    if(x.kind==='alert'&&x.alert_video){
     const media=document.createElement('div');media.className='alert-full';bodySection.prepend(media);
     const play=()=>{media.textContent='영상 준비 중';videoElement(x.id).then(v=>{
       if(!current())return;
       v.onerror=()=>{media.innerHTML='<button type="button">영상 다시 불러오기</button>';media.firstChild.onclick=play};
       media.replaceChildren(v);
     }).catch(()=>{if(current()){media.innerHTML='<button type="button">영상 다시 불러오기</button>';media.firstChild.onclick=play}})};
     play();
    }
    const attachments=document.createElement('section');attachments.className='hub-post-files';
    for(const file of [...files,...(x.file_name?[{name:x.file_name}]:[])]){
      const get=async()=>{const r=await api({action:'platform_board_file',id:x.id,assetId:file.id},60000);return current()?r.file:null};
      const imgs=file.id?[...body.querySelectorAll('img[data-asset-id]')].filter(img=>img.dataset.assetId===file.id):[];
      if(imgs.length){
        get().then(f=>{if(!f)return;for(const img of imgs){const url=boardBlob(f);img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url}})
        .catch(()=>{for(const img of imgs)img.alt='이미지를 불러오지 못했습니다.'});
        continue;
      }
      if(!attachments.isConnected){attachments.innerHTML='<h4 class="hub-post-section-label">첨부파일</h4><ul class="hub-post-file-list"></ul>';post.append(attachments)}
      const row=document.createElement('li'),b=document.createElement('button');b.type='button';b.className='hub-file-link';b.dataset.hub='download';b.textContent=file.name;b.setAttribute('aria-label','첨부 다운로드 '+file.name);row.append(b);attachments.querySelector('ul').append(row);
      b.onclick=async()=>{b.disabled=true;try{const f=await get();if(!f)return;const url=boardBlob(f);const a=document.createElement('a');a.href=url;a.download=f.name;post.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}catch{b.textContent='다시 다운로드: '+file.name}finally{b.disabled=false}};
    }
  }
  async function editContent(item){if(item.kind==='event')return window.ENLSchedule.edit(scheduleContext(),item);const kind=item.kind,requestBoard=kind==='request',board=boards[boardKey(kind)],d=dialog(host,(board?.title||'일정')+(item.id?' 수정':' 등록')),box=d.querySelector('.hub-dialog-body');
   if(board)d.classList.add('hub-board-edit');
   if(board&&!loaded)await loadContent();
   if(!sameUser()||!d.open)return;
   const sourceSites=((board&&content.publicationSites)||data.sites||[]).filter(s=>s.id||s.site_id);
   const siteOptions=(admin&&window.ENLContracts?.includeEnded?.(sourceSites))||sourceSites;
   const addSiteOption=(el,s)=>window.ENLContracts?.addOption?window.ENLContracts.addOption(el,s.id||s.site_id,s.name||s.site_name):el.add(new Option(s.name||s.site_name,s.id||s.site_id));
   const formats='<label>내용<textarea name="body" rows="5" maxlength="10000"></textarea></label>';
   const checks='<div class="board-publish-flags"><label><input name="pinned" type="checkbox"> 상단 고정 공지</label><label><input name="important" type="checkbox"> 중요 공지</label></div>';
   const noticeType=kind==='notice'?'<label>공지 분류<select name="noticeType"><option value="info">안내</option><option value="general">일반</option></select></label>':'';
   const settings=requestBoard?'<label>사업장<select name="requestSite" required></select></label><p class="hub-request-scope">소속 사업장의 안전 관련 의견이나 개선 요청을 작성해 주세요. 사진과 자료도 첨부할 수 있습니다.</p><section data-file-section><span class="board-field-caption">첨부파일</span></section>':checks+noticeType+'<label>만료일시 (선택, 한국시간)<input name="expires" type="datetime-local"></label><fieldset class="board-sharing"><legend>공유 설정 (미선택 시 전체 사업장)</legend><details><summary>공유 대상 선택</summary><div data-sites></div></details><small data-scope></small></fieldset><section data-file-section><span class="board-field-caption">첨부파일</span></section>';
   const legacyFile=kind==='resource'&&item.file_name?'<label>기존 첨부 교체 (선택, 최대 5MB)<input name="file" type="file"></label><small>현재 파일 '+safe(item.file_name)+'</small>':'';
   box.innerHTML='<form class="hub-form">'+(board?'<label>게시판<input name="boardTitle" readonly></label>':'')+'<label>제목<input name="title" required maxlength="150"></label>'+(board?formats+settings+legacyFile:'<label>대상 사업장<select name="site"><option value="">전체 사업장</option></select></label><label>시작<input name="start" type="datetime-local" required></label><label>종료<input name="end" type="datetime-local" required></label>'+formats)+'<p role="status"></p><div class="hub-form-actions">'+(item.id?(board?'<button type="button" data-delete-post>삭제</button>':'<button type="button" data-archive>보관 처리</button>'):'')+(board?'<button type="button" data-cancel>취소</button>':'')+'<button type="submit">'+(item.id?'수정 저장':'저장')+'</button></div></form>';
   const f=box.querySelector('form'),note=f.querySelector('[role=status]');
   f.elements.title.value=item.title||'';f.elements.body.value=item.body||'';
   if(board){
    f.elements.boardTitle.value=board.title;if(kind==='alert')clipInput(f,item);
    if(requestBoard){
     const select=f.elements.requestSite;
     if(admin){select.add(new Option('사업장을 선택하세요',''));for(const site of siteOptions)addSiteOption(select,site);select.value=item.site_id||'';}
     else{select.add(new Option(siteOptions.find(s=>(s.id||s.site_id)===u.siteId)?.name||siteOptions.find(s=>(s.id||s.site_id)===u.siteId)?.site_name||item.site_name||'소속 사업장',u.siteId));select.value=u.siteId;select.disabled=true;}
    }else{
    f.elements.pinned.checked=boardPinned(item);f.elements.important.checked=item.label==='important';
    if(item.expires_at)f.elements.expires.value=new Date(Date.parse(item.expires_at)+9*3600000).toISOString().slice(0,16);
    if(f.elements.noticeType){
     const syncType=()=>{f.elements.noticeType.closest('label').hidden=f.elements.important.checked};
     f.elements.noticeType.value=item.label==='general'?'general':'info';f.elements.important.onchange=syncType;syncType();
    }
    const selected=item.shared_sites??(item.site_id?[item.site_id]:[]);
    const names=new Map(siteOptions.map(s=>[s.id||s.site_id,s.name||s.site_name]));
    for(const id of selected)if(!names.has(id))names.set(id,id===item.site_id&&item.site_name?item.site_name:id);
    const choices=f.querySelector('[data-sites]');
    const [current,past]=window.ENLContracts?.sections?.(names,entry=>entry[0])||[[...names],[]];
    for(const [id,name] of [...current,...past]){
      if(id===past[0]?.[0])choices.append(window.ENLContracts.divider(past.length));
      const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.name='shareSite';check.value=id;check.checked=selected.includes(id);
      if(window.ENLContracts?.lock?.(check,id))label.classList.add('enl-ended-site');
      label.append(check,' '+(window.ENLContracts?.label?.(id,name)||name));choices.append(label)}
    const scope=()=>{const picked=[...choices.querySelectorAll(':checked')];f.querySelector('[data-scope]').textContent=picked.length?picked.map(el=>names.get(el.value)).join(', '):'전체 사업장'};
    choices.onchange=scope;scope();
    }
    f.querySelector('[data-cancel]').onclick=()=>d.close();
   }else{
    for(const s of siteOptions)addSiteOption(f.elements.site,s);
    f.elements.site.value=item.site_id||'';
   }
   const assets=[],urls={};let editor=null;
   d.addEventListener('close',()=>Object.values(urls).forEach(URL.revokeObjectURL),{once:true});
   if(board){f.inert=true;try{for(const meta of item._files||[]){const {file}=await api({action:'platform_board_file',id:item.id,assetId:meta.id},60000);if(!sameUser()||!d.open)return;const a={...meta,base64:file.base64.replace(/\s/g,'')};assets.push(a);urls[a.id]=boardBlob(a)}editor=boardEditor(f,item,assets,urls)}catch{note.textContent='첨부파일을 불러오지 못했습니다. 닫은 뒤 다시 시도하세요.';return}finally{if(editor)f.inert=false}}
   if(kind==='event'){const local=v=>v?day(new Date(v))+'T'+time(v):day()+'T09:00';f.elements.start.value=local(item.starts_at);f.elements.end.value=item.ends_at?local(item.ends_at):day()+'T10:00'}
   f.onsubmit=async ev=>{ev.preventDefault();if(busy||f.dataset.filesPending)return;const b={action:'platform_hub_save',id:item.id||null,revision:item.revision,kind,title:f.elements.title.value,body:f.elements.body.value,siteId:f.elements.site?.value||'',label:board&&f.elements.important?.checked?'important':f.elements.noticeType?.value||'info',startsAt:kind==='event'?new Date(f.elements.start.value+':00+09:00').toISOString():null,endsAt:kind==='event'?new Date(f.elements.end.value+':00+09:00').toISOString():null};if(editor){editor.applySource();b.document=boardNodes(editor.editor);b.body=editor.editor.innerText;b.attachments=editor.filesForSave();
    if(b.attachments.length>5||b.attachments.reduce((n,f)=>n+f.size,0)>10485760){note.textContent='본문 사진과 첨부파일은 합계 5개, 10MB까지 저장할 수 있습니다.';return}
    const sites=requestBoard?[f.elements.requestSite.value]:[...f.querySelectorAll('[name=shareSite]:checked')].map(el=>el.value);
    if(sites.some(id=>window.ENLContracts?.ended?.(id))){note.textContent='종료된 사업장이 포함된 기존 게시물입니다. 배포 대상을 확인해 새로 작성해 주세요.';return}
    b.siteId=sites[0]||'';b.publication={sites,pinned:requestBoard?false:f.elements.pinned.checked,expiresAt:!requestBoard&&f.elements.expires.value?new Date(f.elements.expires.value+':00+09:00').toISOString():null};if(b.body.length>10000){note.textContent='본문은 10,000자 이하로 작성하세요.';return}}if(kind==='event'&&b.endsAt<b.startsAt){note.textContent='종료 시각은 시작 시각 이후여야 합니다.';return}busy=true;f.inert=true;f.setAttribute('aria-busy','true');try{
    if(kind==='alert'){await sendClip(f,b,note);if(!sameUser()||!d.open)return}
    const file=f.elements.file?.files[0];
    if(file){
     if(file.size>5242880||!file.size||file.name.length>180||!/[.](pdf|xlsx?|docx?|pptx?|hwpx?|zip|jpe?g|png)$/i.test(file.name)){note.textContent='지원 형식의 5MB 이하 파일을 선택하세요.';return}
     const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)});
     b.file={name:file.name,size:file.size,base64};
    }
    await api(b,b.file||b.attachments?.length?60000:undefined);if(!sameUser())return;d.close();await refreshContentList(kind);status.textContent='저장했습니다.'}catch(err){note.textContent=['clip_upload','invalid_clip'].includes(err.message)?'영상 저장에 실패했습니다. MP4 형식과 연결을 확인하세요.':err.message==='content_changed'?'다른 변경이 있습니다. 닫은 뒤 다시 조회해 주세요.':'저장하지 못했습니다. 입력과 연결 상태를 확인하세요.'}finally{busy=false;f.inert=false;f.removeAttribute('aria-busy')}};
   f.querySelector('[data-delete-post]')?.addEventListener('click',()=>deleteBoardPost(item,d));
   f.querySelector('[data-archive]')?.addEventListener('click',async()=>{if(busy||!confirm('이 항목을 보관 처리할까요? 원본은 서버에 남습니다.'))return;busy=true;f.inert=true;try{await api({action:'platform_hub_archive',id:item.id,revision:item.revision});d.close();await refreshContentList(kind)}catch{note.textContent='처리하지 못했습니다. 다시 조회해 주세요.'}finally{busy=false;f.inert=false}});
  }
  async function deleteBoardPost(item,dialog){
   if(busy||!sameUser()||!confirm('「'+item.title+'」 게시물을 삭제할까요? 본문과 첨부파일은 삭제 후 복구할 수 없습니다.'))return;
   busy=true;
   try{
    await api({action:'platform_board_delete',id:item.id,revision:item.revision});
    if(!sameUser())return;
    dialog?.close();
    await refreshContentList(item.kind);
    status.textContent='게시물을 삭제했습니다.';
   }catch(err){
    if(sameUser())alert(err.message==='content_changed'?'다른 변경이 있습니다. 목록을 새로고침한 뒤 다시 확인하세요.':'삭제 결과를 확인하지 못했습니다. 목록을 새로고침해 주세요.');
   }finally{busy=false}
  }
  async function refreshContentList(kind){
    if(['notice','news','alert'].includes(kind))await loadHomeFeed();else if(kind==='event')await loadMonth();
    if(!sameUser())return;
    if(boards[active]?.kind===kind)await listBoard(active);
    if(active==='schedule'&&kind==='event')await listSchedule();
  }
  const boardPages=new Map();
  async function listBoard(key){
    const board=boards[key],size=20;
    if(!boardPages.has(key))boardPages.set(key,{offset:0,query:'',from:'',to:''});
    const state=boardPages.get(key);
    let panel=host.querySelector('[data-list-workspace="'+key+'"]');
    if(!panel){panel=document.createElement('section');panel.className='hub-tool-panel hub-board';panel.dataset.listWorkspace=key;host.append(panel)}
    panel.hidden=false;
    panel.innerHTML='<header class="hub-board-title">'+sidebarIcon('bulletins')+'<div><h2>게시판</h2><span>'+safe(board.title)+'</span></div></header><div class="hub-board-layout"><aside class="hub-board-rail"><h3>게시판 목록</h3><nav class="hub-board-categories" aria-label="게시판 분류"></nav></aside><div class="hub-board-main"><section class="hub-board-list"><form class="hub-board-filter"><label>시작일<input name="from" type="date"></label><label>종료일<input name="to" type="date"></label><input name="query" type="search" maxlength="100" placeholder="제목, 내용 검색" aria-label="게시글 검색"><button type="submit">검색</button><button type="reset">초기화</button></form><div class="hub-board-heading"><h3>'+safe(board.title)+'</h3><div class="hub-list-tools">'+action('reload','새로고침')+(canWriteBoard(board.kind)?action('new','＋ 글쓰기'):'')+'</div></div><table class="hub-board-table"><thead><tr><th>번호</th><th>게시판</th><th>제목</th><th>작성자</th><th>작성일</th></tr></thead><tbody data-content-list></tbody></table><p role="status"></p><footer><span data-total></span><div><button type="button" data-prev aria-label="이전 페이지">‹</button><span data-page></span><button type="button" data-next aria-label="다음 페이지">›</button></div></footer></section></div></div>';
    const nav=panel.querySelector('nav'),list=panel.querySelector('tbody'),note=panel.querySelector('[role=status]'),form=panel.querySelector('form');
    if(key==='resources'){
      panel.querySelector('.hub-board-rail').remove();
      panel.querySelector('.hub-board-layout').style.gridTemplateColumns='minmax(0,1fr)';
      panel.querySelector('.hub-board-title').innerHTML=sidebarIcon('documents')+'<h2>자료실</h2>';
    }
    for(const [category,b] of Object.entries(boards)){
      if(category==='resources'||key==='resources')continue;
      const btn=document.createElement('button');btn.type='button';btn.textContent=b.title;
      if(category===key)btn.setAttribute('aria-current','page');
      btn.onclick=()=>category===active?listBoard(active):selectTab(category);nav.append(btn);
    }
    panel.querySelector('[data-hub=new]')?.addEventListener('click',()=>editContent({kind:board.kind}));
    for(const name of ['query','from','to'])form.elements[name].value=state[name];
    form.onsubmit=e=>{e.preventDefault();if(form.elements.from.value&&form.elements.to.value&&form.elements.from.value>form.elements.to.value){note.textContent='종료일을 시작일 이후로 선택해 주세요.';return}
      for(const name of ['query','from','to'])state[name]=form.elements[name].value;
      state.offset=0;load()};
    form.onreset=e=>{e.preventDefault();for(const name of ['query','from','to'])state[name]=form.elements[name].value='';state.offset=0;load()};
    const prev=panel.querySelector('[data-prev]'),next=panel.querySelector('[data-next]');
    prev.onclick=()=>{state.offset=Math.max(0,state.offset-size);load()};next.onclick=()=>{state.offset+=size;load()};
    panel.querySelector('[data-hub=reload]').onclick=()=>load();
    let sequence=0;
    async function load(){
      const token=++sequence;prev.disabled=next.disabled=true;note.textContent='불러오는 중입니다.';
      try{
        const r=await api({action:'platform_board_list',kind:board.kind,pageSize:size,...state});
        if(!list.isConnected||!sameUser()||token!==sequence)return;
        if(state.offset&&!r.items.length){state.offset=0;return load()}
        const total=r.total??state.offset+r.items.length;
        list.replaceChildren();
        for(const [index,x] of r.items.entries()){
          const row=list.insertRow(),pinned=boardPinned(x);
          row.innerHTML='<td>'+(pinned?'<span class="hub-board-pin">고정</span>':String(total-state.offset-index))+'</td><td><span class="hub-board-badge">'+safe(boards[boardKey(x.kind)]?.title||board.title)+'</span></td><td><button type="button" data-post-id="'+safe(x.id)+'">'+(x.label==='important'?'<span class="board-important">중요</span> ':'')+safe(x.title)+'</button>'+boardMediaIcons(x)+'</td><td>'+safe(x.author_name||'미상')+'</td><td>'+safe(date(x.created_at))+'</td>';
          const open=()=>readContent(x,key);row.querySelector('button').onclick=open;row.onclick=e=>{if(!e.target.closest('button'))open()};
        }
        note.textContent=total?'':'등록된 게시글이 없습니다.';
        panel.querySelector('[data-total]').textContent='총 '+total+'건';
        panel.querySelector('[data-page]').textContent=(Math.floor(state.offset/size)+1)+' / '+Math.max(1,Math.ceil(total/size));
        prev.disabled=state.offset===0;next.disabled=!r.more;
      }catch{if(list.isConnected&&token===sequence){list.replaceChildren();note.textContent='게시글을 불러오지 못했습니다. 새로고침을 눌러 주세요.';panel.querySelector('[data-total]').textContent='';panel.querySelector('[data-page]').textContent=''}}
    }
    await load();
  }
  function scheduleContext(){return {host,admin,api,sameUser,changed:loadContent,sites:async()=>{if(admin&&!content.publicationSites)await loadContent();return content.publicationSites||data.sites||[];}};}
  function listSchedule(restore){
    let panel=host.querySelector('[data-list-workspace="schedule"]');
    if(!panel){panel=document.createElement('section');panel.className='hub-tool-panel';panel.dataset.listWorkspace='schedule';host.append(panel);}
    panel.hidden=false;
    return window.ENLSchedule.mount(panel,{...scheduleContext(),restore});
  }
  function search(){const d=dialog(host,'통합검색'),box=d.querySelector('.hub-dialog-body');box.innerHTML='<label class="hub-search-label">검색어<input type="search" placeholder="메뉴, 사고, 공지사항, 일정 검색" maxlength="100"></label><p>조회 권한이 있는 현재 자료에서 검색합니다.</p><div data-results></div>';const input=box.querySelector('input'),out=box.querySelector('[data-results]');const paint=()=>{out.replaceChildren();const q=input.value.trim().toLocaleLowerCase();if(!q)return;let count=0;for(const m of items().filter(m=>m.state!=='hidden'&&featureName(m).toLocaleLowerCase().includes(q))){rowButton(out,featureName(m),'업무 메뉴',()=>{d.close();clickFeature(m.key)});count++}if(entry('incident')?.state==='live'&&entry('incident')?.enabled!==false&&entry('incident')?.canEnter!==false)for(const i of scopedIncidents().filter(i=>[i.eventType,i.summary,siteById(i.siteId)?.name].join(' ').toLocaleLowerCase().includes(q)).slice(0,30)){rowButton(out,i.eventType||'사고보고',siteById(i.siteId)?.name||'',()=>openIncident(i.id));count++}for(const x of [...content.notices,...content.events].filter(x=>[x.title,x.body].join(' ').toLocaleLowerCase().includes(q))){rowButton(out,x.title,boards[boardKey(x.kind)]?.title||'일정',()=>{d.close();readContent(x)});count++}if(!count)out.innerHTML='<p class="hub-empty">검색 결과가 없습니다.</p>'};input.oninput=paint;input.focus()}
  function guide(){const d=dialog(host,'모듈 안내');d.querySelector('.hub-dialog-body').innerHTML='<p>운영 중인 업무는 카드를 눌러 바로 이용할 수 있습니다. 구현 중인 업무는 관리자가 허용한 시험 사용자만 진입합니다.</p><p>공지사항과 일정은 안전관리자가 등록하고 대상 사업장의 사용자에게 공유합니다.</p>'+(admin?'<p>편집을 누르면 이름 수정, 접근 설정, 순서 이동 도구가 나타납니다. 손잡이를 끌거나 접근 설정의 앞으로/뒤로 버튼으로 순서를 변경하세요.</p>':'')}
  function dispatch(key){if(key.startsWith('feature:'))return clickFeature(key.slice(8));if(key==='boards')return selectTab('bulletins');if(key==='safetyCard')return selectTab(key);if(key==='home'){if(host.classList.contains('hub-incident-workspace'))return window.enlReturnToPlatform(u);host.classList.remove('hub-menu-open');window.scrollTo({top:0,behavior:'smooth'})}else if(key==='menu'||key==='close-menu')host.classList.toggle('hub-menu-open',key==='menu');else if(key==='support')support();else if(key==='search')search();else if(key==='notifications')clickFeature('notices');else if(key==='manage-cards'&&admin)manageCards();else if(key==='edit'){host.classList.toggle('hub-editing');host.querySelector('.hub-edit-toggle').textContent=host.classList.contains('hub-editing')?'편집 완료':'편집'}else if(key==='guide')guide();else if(key==='favorites')favorites();else if(key==='bulletins')selectMenu(newsType==='news'?'safetyNews':'bulletins');else if(key==='incidentAlerts')selectMenu(key);else if(key==='schedule')selectTab('schedule',false,'all',true,{schedule:{view:'month',date:selectedDay}});else if(key==='recent')selectMenu('recent');}
  host.querySelectorAll('[data-hub]').forEach(b=>{if(!b.closest('.hub-sidebar nav'))b.onclick=()=>dispatch(b.dataset.hub)});
   let inspectionLinkHandled=false;
  async function briefWork(key,dialog){
    if(!sameUser()||!['risk','policy','organization'].includes(key)||!moduleAvailable(entry(key)))return false;
    return selectTab(key,false,'all',true,u.role==='field'?{site:u.siteId}:undefined,false,dialog);
  }
  function afterCards(c){catalog=c;historyShortcuts();navigation();paintTabs();paintApprovals();refreshInbox();renderArtwork(host);org?.catalog(entry('organization'));policy?.catalog(entry('policy'));risk?.catalog(entry('risk'));
     if(sameUser()){
       if(window.enlSafetyBriefs?.resume(u,briefWork))return;
       let token=location.hash.match(/^#inbox=([a-f0-9-]{36})$/)?.[1];
       if(token)history.replaceState(history.state,'',location.pathname+location.search);
       try{token=token||sessionStorage.getItem('enl.inbox.request');sessionStorage.removeItem('enl.inbox.request')}catch{}
       if(/^[a-f0-9-]{36}$/.test(token||'')){
        if(['field','executive','safety'].includes(u.role))void showInbox(token);
        else status.textContent='알림톡을 받으신 결재 계정으로 로그인해 주세요.';
        return;
       }
     }
     if(u.role==='executive'&&sameUser()&&policy){
       let link='';
       try{link=sessionStorage.getItem('enl.policy.request');sessionStorage.removeItem('enl.policy.request')}catch{}
       if(/^[a-f0-9-]{36}$/.test(link||'')){
         void selectTab('policy',false,'all',true,{policyEntry:true,link});return;
       }
     }
     if(u.role==='field'&&sameUser()&&risk){
       let link='';
       try{link=sessionStorage.getItem('enl.rule.request');sessionStorage.removeItem('enl.rule.request')}catch{}
       if(/^[a-f0-9-]{36}$/.test(link||'')){
         void selectTab('risk',false,'all',true,{site:u.siteId,riskEntry:{kind:'rules',site:u.siteId,link}});
         return;
       }
     }
     const direct=!inspectionLinkHandled&&u.role==='safety'&&sameUser()?inspectionLink(location.href):null;
     if(direct){
       inspectionLinkHandled=true;
       const entryUrl=location.href;
       // Reuse module checks, unsaved-work guard and the server-scoped organization site list.
       void selectTab(direct.key,false,'all',true,direct).then(opened=>{
         if(!opened||!sameUser()||location.href!==entryUrl)return;
         const url=new URL(entryUrl);
         for(const key of ['enlRoute','site','doc'])url.searchParams.delete(key);
         history.replaceState(history.state,'',url.pathname+url.search+url.hash);
       }).catch(()=>{if(sameUser())status.textContent='조직서류 바로가기를 열지 못했습니다. 메뉴에서 사업장을 선택해 주세요.'});
       return;
     }
    const resume=window.enlTakeUpdateLocation?.(u,'platform');
    if(typeof resume?.key==='string'&&resume.key!=='home'&&active==='home'&&currentView==='platform'&&sameUser()){
      selectTab(resume.key,false,'all',false,resume);
    }
  }
  function historyShortcuts(){
    let nav=host.querySelector('.hub-history-shortcuts');if(!nav){nav=document.createElement('nav');nav.className='hub-history-shortcuts hub-category-tabs';nav.setAttribute('aria-label','업무 기록 바로가기');host.querySelector('.hub-support>h2').after(nav)}
    const m=entry('history');nav.hidden=!window.enlHistoryAvailable?.(u)||!m||m.canEnter===false||m.enabled===false||m.state!=='live';nav.replaceChildren();
    for(const [key,label] of Object.entries({all:'통합기록',incident:'사고보고기록',organization:'안전보건조직기록',tbm:'TBM기록',risk:'위험성평가기록',training:'교육기록',common:'공통업무기록',...(u.role==='safety'?{login:'사용자 로그인 기록'}:{})})){
      const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=async()=>{const already=active==='history';if(!await selectTab('history',false,key))return;if(already){window.enlRequestHistory?.(key);window.enlRenderHistory?.(host.closest('.app-shell').querySelector('#view'),key)}};nav.append(b);
    }
  }
  const workEvents=['enl-incidents-pulled','enl-incident-saved','enl-report-view-saved'];
  const refresh=event=>{
    if(!sameUser()){for(const name of workEvents)window.removeEventListener(name,refresh);return;}
    paintApprovals();if(event.type==='enl-incident-saved')refreshInbox();
    const panel=host.querySelector('[data-list-workspace="document:incident"]');
    if(panel&&event.type!=='enl-report-view-saved'&&moduleAvailable(entry('incident'))){
      incidentDocuments(panel.dataset.selected);
      host.querySelector('[data-list-workspace="document:incident"]').hidden=active!=='document:incident';
    }
  };
  for(const event of workEvents)window.addEventListener(event,refresh);
  if(!window.enlHistoryAvailable)window.addEventListener('enl-history-ready',()=>{if(sameUser()){historyShortcuts();if(active==='support')loadRecent()}},{once:true});
  const recentRefresh=()=>{if(!sameUser())window.removeEventListener('enl-activity-changed',recentRefresh);else if(active==='support')loadRecent()};
  window.addEventListener('enl-activity-changed',recentRefresh);
  host.disposeWorkTabs=()=>{
    // Invalidate pending home responses before releasing the signed-in workspace.
    calendarSeq++;feedSeq++;alertSeq++;resetHomeInbox();
    clearTimeout(calendarTimer);clearTimeout(rotation);clearTimeout(expiry);
    inboxResize?.disconnect();window.removeEventListener('resize',resizeInbox);
    watch?.disconnect();document.removeEventListener('visibilitychange',visibility);
    player.querySelector('video')?.pause();
    for(const event of workEvents)window.removeEventListener(event,refresh);
    window.removeEventListener('enl-activity-changed',recentRefresh);
    document.removeEventListener('scroll',trackScroll,true);
    scrolled.clear();restoringTab=null;retainedTabs.clear();
    org?.leave();policy?.leave();risk?.leave();safetyCards?.leave();
  };
  navigation();loadContent();
  if(!fieldAccount&&history.state?.enlCard?.owner===userKey)queueMicrotask(()=>{if(sameUser())selectTab('safetyCard');});
  return {area,services,status,addShortcut,afterCards,selectTab};
 }
 document.addEventListener('input',ev=>{
  const el=ev.target;
  if(el.closest?.('#view form:not(.activity-filters)')&&!el.closest('.platform-hub')&&el.type!=='search')el.dataset.worktabEdited='1';
 },true);
 document.addEventListener('keydown',ev=>{if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='k'&&document.querySelector('.hub-search')){ev.preventDefault();document.querySelector('.hub-search').click()}});
 function cleanup(){stopArtwork();document.querySelectorAll('.topbar .hub-search,.topbar .hub-bell,.topbar .hub-mobile-menu').forEach(n=>n.remove());}
 window.ENLHub={mount,decorateCard,cleanup,dialog,safetyIcons,inspectionLink};
})();
