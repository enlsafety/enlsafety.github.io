(function(){
 'use strict';
 const model=window.ENLSignature;
 const labels=['직접 서명','정자체','바닷바람','울산중구','대구동성로'];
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
 function picker(manual,name,change){
  const root=document.createElement('div'),tabs=document.createElement('div'),options=document.createElement('div');
  root.className='enl-pen';options.className='enl-pen-options';tabs.className='enl-pen-tabs';
  manual.classList.add('enl-pen-manual');manual.before(root);
  const draw=button('직접 서명',()=>switchTo(false)),auto=button('이름 서명 4종',()=>switchTo(true));
  tabs.append(draw,auto);root.append(tabs,options);
  let style=0;
  function choose(id){
   style=id;
   for(const btn of options.querySelectorAll('button'))btn.setAttribute('aria-pressed',String(+btn.dataset.style===id));
   change(id?model.generate(name,id):[]);
  }
  function switchTo(generated,force=false){
   if(!force&&manual.hidden===generated)return;
   manual.hidden=generated;options.hidden=!generated;
   draw.setAttribute('aria-pressed',String(!generated));auto.setAttribute('aria-pressed',String(generated));
   if(generated&&!options.childElementCount){
    const hint=document.createElement('p');hint.textContent=(name||'')+' 님의 서명 중 하나를 선택하세요.';options.append(hint);
    for(let id=1;id<=4;id++){
     const ink=model.generate(name,id);
     if(!ink.length){options.replaceChildren(hint);hint.textContent='이 이름은 자동 서명을 만들 수 없어 직접 서명해 주세요.';break}
     const b=button('0'+id+'  '+labels[id],()=>choose(id));
     b.dataset.style=id;b.prepend(preview(ink));options.append(b);
    }
   }
   choose(0);
  }
  draw.setAttribute('aria-pressed','true');options.hidden=true;
  return {reset:()=>switchTo(false,true),get style(){return style},get choosing(){return manual.hidden}};
 }
 function pad(host,name,ink,onChange=()=>{},label='본인'){
  const manual=document.createElement('div'),canvas=preview(ink);
  canvas.className='enl-pen-canvas rf-rule-ink';canvas.removeAttribute('aria-hidden');canvas.setAttribute('aria-label',label+' 자필서명 입력');
  let pointer=null,count=0;
  function replace(lines){
   pointer=null;count=0;ink.splice(0,ink.length,...lines);paint(canvas,ink);onChange();
  }
  const erase=button('서명 지우기',()=>replace([]));erase.removeAttribute('aria-pressed');
  manual.append(canvas,erase);host.append(manual);
  const choice=picker(manual,name,replace);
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
