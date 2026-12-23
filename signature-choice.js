(function(){
 'use strict';
 const model=window.ENLSignature;
 const labels=['직접 서명','내가 만든 자필서명','바닷바람','정자체','대구동성로'];
 function button(title,action){
  const b=document.createElement('button');b.type='button';b.textContent=title;b.onclick=action;
  b.setAttribute('aria-pressed','false');return b;
 }
 function preview(ink){
  const pad=document.createElement('canvas');pad.width=1000;pad.height=460;pad.setAttribute('aria-hidden','true');
  if(window.ENLApprovalSheet?.paintInk)window.ENLApprovalSheet.paintInk(pad,ink);
  else paint(pad,ink);
  return pad;
 }
 function paint(pad,ink){
  const ctx=pad.getContext('2d');ctx.clearRect(0,0,1000,460);
  if(model.paintOutlines?.(ctx,ink))return;
  ctx.strokeStyle='#10365b';ctx.lineWidth=10;ctx.lineCap=ctx.lineJoin='round';
  for(const line of ink){
   ctx.beginPath();ctx.moveTo(line[0],line[1]);
   for(let i=2;i<line.length;i+=2)ctx.lineTo(line[i],line[i+1]);
   ctx.stroke();
  }
 }
 // These are display positions. Evidence keeps the original model IDs, including
 // historical style 3. A saved handwritten sample is a copy of ordinary ink.
 const styles=[0,0,2,1,4];
 const copy=lines=>lines.map(line=>line.slice());
 function accountStore(name){
  const actor=window.enlCurrentActor?.(),auth=window.enlDeviceAuth;
  if(!actor||(actor.role==='worker'&&String(actor.id).startsWith('hq:'))||actor.name!==name||!auth?.validFor(actor))return null;
  const token=auth.active().token;
  const current=()=>auth.validFor(actor)&&auth.active()?.token===token&&window.enlCurrentActor()?.id===actor.id;
  return async params=>{
   if(!current())throw Error('session');
   const res=await fetch('https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-incident-sync-v411',{
    method:'POST',headers:{'Content-Type':'application/json','X-ENL-App':'incident-report-v2'},
    redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
    body:JSON.stringify({action:'signature_template',actor,...params})
   });
   const data=await res.json();
   if(!current()||!res.ok||!data.ok)throw Error(data.message||'session');
   return data;
  };
 }
 function picker(manual,name,change,read,store=accountStore(name)){
  const root=document.createElement('div'),tabs=document.createElement('div'),options=document.createElement('div');
  root.className='enl-pen';options.className='enl-pen-options';tabs.className='enl-pen-tabs';
  manual.classList.add('enl-pen-manual');manual.before(root);
  const draw=button('직접 서명',()=>switchTo(false)),auto=button('서명 선택 4종',()=>switchTo(true));
  tabs.append(draw,auto);root.append(tabs,options);
  const status=document.createElement('div');
  status.className='enl-pen-status';status.setAttribute('role','status');root.append(status);
  let slot=0,saved=null,loaded=false,pending=null,busy=false,first;
  const save=button('자필서명 저장',()=>manage('save')),remove=button('저장본 삭제',()=>manage('delete'));
  save.className='enl-pen-save';remove.className='enl-pen-delete';
  for(const b of [save,remove])b.removeAttribute('aria-pressed');
  const tools=manual.querySelector('.enl-pen-tools,.sig-edit');
  if(store&&tools)tools.append(save,remove);
  function refresh(){
   save.textContent=busy?'처리 중…':saved?'저장본 교체':'자필서명 저장';
   save.disabled=remove.disabled=busy;
   remove.hidden=!saved;
   if(!first)return;
   first.disabled=busy||!!pending;
   first.replaceChildren();
   if(saved)first.append(preview(saved.ink));
   else{
    const add=document.createElement('span');add.className='enl-pen-new';
    add.textContent=pending?'불러오는 중…':store&&!loaded?'다시 불러오기':'＋ 직접 쓰기';
    first.append(add);
   }
   first.append('01  '+labels[1]);
  }
  function load(){
   if(!store)return Promise.resolve(true);
   if(pending)return pending;
   pending=store({op:'load'}).then(data=>{
    const row=data.template;
    if(row&&(!row.revision||!model.validInk(row.ink)))throw Error('invalid');
    saved=row||null;loaded=true;return true;
   }).catch(()=>{
    saved=null;loaded=false;status.textContent='저장본을 불러오지 못했어요. 다시 시도하세요.';return false;
   }).finally(()=>{pending=null;refresh()});
   refresh();return pending;
  }
  async function manage(op){
   if(!store||busy)return;
   const deleting=op==='delete',ink=deleting?null:copy(read());
   if(!deleting&&!model.validInk(ink)){status.textContent='서명을 조금 더 크게 그려 주세요.';return}
   busy=true;refresh();status.textContent='';
   try{
    if(!loaded&&!await load())return;
    if(!manual.isConnected||manual.hidden)return;
    const question=deleting?'저장한 자필서명을 삭제할까요? 이미 제출한 문서의 서명은 유지됩니다.':
     saved?'1번에 저장된 자필서명을 지금 그린 서명으로 교체할까요?':
     '지금 그린 서명을 내 계정에 저장할까요? 다음부터 1번에서 선택할 수 있습니다.';
    if(!store.practice&&!confirm(question+'\n겸임으로 연결된 사업장에서는 같은 저장본을 사용합니다.'))return;
    const result=await store({op,confirm:true,revision:saved?.revision||null,...(ink?{ink}:{})});
    if(!deleting&&(!result.template?.revision||!model.validInk(result.template.ink)))throw Error('save');
    saved=result.template||null;loaded=true;
    if(!deleting&&manual.isConnected&&!manual.closest('.sig-large')&&!manual.hidden&&JSON.stringify(ink)===JSON.stringify(read())){
     switchTo(true,false,true);choose(1);
    }
    status.textContent=deleting?'저장본을 삭제했어요.':store.practice?'연습용으로만 등록했어요.':'1번에 저장했어요.';
   }catch(e){
    loaded=false;saved=null;
    status.textContent=e.message==='signature_template_conflict'?'저장본이 변경됐어요. 다시 확인해 주세요.':'저장본을 변경하지 못했어요. 다시 시도하세요.';
    await load();
   }finally{busy=false;refresh()}
  }
  function choose(id){
   if(id===1&&!saved){
    if(store&&!loaded){status.textContent='';load();return}
    switchTo(false);
    status.textContent=store?'직접 그린 뒤 자필서명 저장을 누르세요.':'직접 서명해 주세요.';
    return;
   }
   status.textContent='';slot=id;
   for(const btn of options.querySelectorAll('button'))btn.setAttribute('aria-pressed',String(+btn.dataset.style===id));
   change(id===1?copy(saved.ink):id?model.generate(name,styles[id]):[]);
  }
  function switchTo(generated,force=false,keep=false){
   if(!force&&manual.hidden===generated)return;
   manual.hidden=generated;options.hidden=!generated;
   draw.setAttribute('aria-pressed',String(!generated));auto.setAttribute('aria-pressed',String(generated));
   if(generated&&!first){
    const hint=document.createElement('p');hint.textContent=(name||'')+' 님의 서명을 선택하세요.';options.append(hint);
    first=button('',()=>choose(1));first.dataset.style=1;options.append(first);refresh();
    for(let id=2;id<=4;id++){
     const ink=model.generate(name,styles[id]);
     const b=button('0'+id+'  '+labels[id],()=>choose(id));
     b.dataset.style=id;
     if(ink.length)b.prepend(preview(ink));
     else{b.disabled=true;b.title='이 이름은 직접 서명해 주세요.'}
     options.append(b);
    }
   }
   choose(0);
   if(generated&&!keep)load();
  }
  draw.setAttribute('aria-pressed','true');options.hidden=true;refresh();

  return {reset:()=>switchTo(false,true),get style(){return styles[slot]},get choosing(){return manual.hidden},
    selectStyle:id=>{const n=styles.indexOf(id);if(n>1)options.querySelector('[data-style="'+n+'"]')?.click()}};
 }
 function pad(host,name,ink,onChange=()=>{},label='본인',store){
  const manual=document.createElement('div'),canvas=preview(ink);
  canvas.className='enl-pen-canvas rf-rule-ink';canvas.removeAttribute('aria-hidden');canvas.setAttribute('aria-label',label+' 자필서명 입력');
  let pointer=null,count=0;
  function replace(lines){
   pointer=null;count=0;ink.splice(0,ink.length,...lines);paint(canvas,ink);onChange();
  }
  const erase=button('서명 지우기',()=>replace([]));erase.removeAttribute('aria-pressed');
  const tools=document.createElement('div');tools.className='enl-pen-tools';tools.append(erase);
  manual.append(canvas,tools);host.append(manual);
  const choice=picker(manual,name,replace,()=>ink,store);
  function point(e){
   if(pointer!==e.pointerId||count>=3500)return;
   const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;
   const x=Math.round((e.clientX-r.left)*1000/r.width),y=Math.round((e.clientY-r.top)*460/r.height);
   ink.at(-1).push(Math.max(0,Math.min(1000,x)),Math.max(0,Math.min(460,y)));count++;paint(canvas,ink);
  }
  canvas.onpointerdown=e=>{
   if(pointer!==null||e.button!==0||ink.length>=64||count>=3500||choice.choosing)return;
   canvas.setPointerCapture(e.pointerId);pointer=e.pointerId;ink.push([]);point(e);onChange();
  };
  canvas.onpointermove=point;
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(pointer===e.pointerId)pointer=null};
  return choice;
 }
 window.enlPen={picker,pad,preview};
})();
