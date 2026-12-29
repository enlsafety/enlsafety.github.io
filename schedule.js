/* Shared schedule: private server events, no browser copies of work records. */
(()=>{
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const local=v=>new Date(new Date(v).getTime()+9*3600000).toISOString().slice(0,16);
const today=()=>local(new Date()).slice(0,10);
const addDays=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const iso=v=>new Date(v+':00+09:00').toISOString();
function days(from,to){const out=[];for(let d=from;d<=to;d=addDays(d,1))out.push(d);return out;}
const details=x=>x.event_details||{};
const when=x=>local(x.starts_at).slice(11)+(x.ends_at!==x.starts_at?' ~ '+local(x.ends_at).slice(11):'');
const weekdays=['일','월','화','수','목','금','토'];
const weekday=date=>new Date(date+'T12:00:00Z').getUTCDay();
const monday=date=>addDays(date,-((weekday(date)+6)%7));
const workday=date=>weekday(date)>=1&&weekday(date)<=5;
// Korea AeroSpace Administration, 2026/2027 calendar standards, including Labor and Constitution Days.
// Keep one weekday holiday table for the workspace, print and offline HTML.
const holidays={
 '2026-01-01':'신정','2026-02-16':'설 연휴','2026-02-17':'설날','2026-02-18':'설 연휴',
 '2026-03-02':'삼일절 대체공휴일','2026-05-01':'노동절','2026-05-05':'어린이날','2026-05-25':'부처님오신날 대체공휴일',
 '2026-06-03':'지방선거일','2026-07-17':'제헌절','2026-08-17':'광복절 대체공휴일',
 '2026-09-24':'추석 연휴','2026-09-25':'추석','2026-10-05':'개천절 대체공휴일','2026-10-09':'한글날','2026-12-25':'성탄절',
 '2027-01-01':'신정','2027-02-08':'설 연휴','2027-02-09':'설날 대체공휴일','2027-03-01':'삼일절',
 '2027-05-03':'노동절 대체공휴일','2027-05-05':'어린이날','2027-05-13':'부처님오신날','2027-07-19':'제헌절 대체공휴일',
 '2027-08-16':'광복절 대체공휴일','2027-09-14':'추석 연휴','2027-09-15':'추석','2027-09-16':'추석 연휴',
 '2027-10-04':'개천절 대체공휴일','2027-10-11':'한글날 대체공휴일','2027-12-27':'성탄절 대체공휴일'
};
function daysInWorkweek(start,end){return workday(start)||addDays(monday(start),7)<=end;}
function visibleDates(x,[from,to]){
 const start=local(x.starts_at).slice(0,10),end=local(x.ends_at).slice(0,10);
 return days(start<from?from:start,end>to?to:end).filter(workday);
}
const shortDate=date=>date.slice(5).replace('-','.');
const sheetTitle='사업장 안전지원 현장점검 일정표';
const fontKey='enl.schedule.font';
const leaveTypes=['연차','오전 반차','오후 반차'];
const leaveOf=x=>details(x).trip==='absence'?(leaveTypes.includes(x.own_leave)?x.own_leave:'부재'):'';
function nightCount(item){return Number(item.body?.match(/(\d+)\s*박/)?.[1]||0);}
function summary(items,[from,to]){
 items=items.filter(x=>visibleDates(x,[from,to]).length);
 const dates=items.flatMap(x=>visibleDates(x,[from,to])).sort();
 const visits=items.filter(x=>details(x).site&&!leaveOf(x)),nights=new Map();
 for(const x of visits){
  const date=visibleDates(x,[from,to])[0];
  nights.set(date,Math.max(nights.get(date)||0,nightCount(x)));
 }
 const facts=[],leaves=items.filter(leaveOf).length;
 if(visits.length)facts.push(new Set(visits.map(x=>details(x).site)).size+'개 현장','출장 '+nights.size+'일','숙박 '+[...nights.values()].reduce((a,b)=>a+b,0)+'박');
 if(!items.length||items.length>visits.length+leaves)facts.push('일정 '+(items.length-leaves)+'건');
 if(leaves)facts.push('부재 '+leaves+'건');
 const period=days(from,to).filter(workday);
 const left=dates[0]||period[0]||from,right=dates.at(-1)||period.at(-1)||to;
 return left.replaceAll('-','. ')+'. ~ '+(left.slice(0,4)===right.slice(0,4)?right.slice(5):right).replaceAll('-','. ')+'.　|　'+facts.join(' / ');
}
function card(x,{grip=false,detail=false}={}){
 const v=details(x),site=v.site||'',name=site&&[site,site+' 현장점검'].includes(x.title)?site:x.title;
 const pending=v.alpSelection==='pending'||site==='알펜시아'&&!v.alpSelection;
 const tag=pending?'현장 구분 확인':nightCount(x)?'숙박':x.body?.includes('동탄 복귀')?'동탄 복귀':'';
 const originalAlpAddress='회원제: 강원특별자치도 평창군 대관령면 용산리 425 / 700: 강원특별자치도 평창군 대관령면 수하리 240-72';
 const address=pending&&!detail&&v.address===originalAlpAddress?'평창군 대관령면 (회원제/700)\n용산리 425 / 수하리 240-72':v.address;
 const contacts=['manager','clerk'].map((k,i)=>site||v[k]||v[k+'Phone']
  ?'<div class="sc-contact"><b>'+(i?'서무':'소장')+'</b> '+esc(v[k]||'미등록')+' <span>'+esc(v[k+'Phone'])+'</span></div>':'').join('');
 return '<div class="sc-event-head"><time>'+esc(when(x))+'</time><strong>'+esc(name)+'</strong>'+
  (tag?'<span class="sc-tag'+(pending?' sc-verify':'')+'">'+tag+'</span>':'')+
  (grip?'<button type="button" class="sc-grip" aria-label="'+esc(x.title)+' 이동 손잡이">⠿</button>':'')+'</div>'+
  (site&&site!==name?'<div class="sc-address">'+esc(site)+'</div>':'')+
  (address?'<div class="sc-address">'+esc(address)+'</div>':'')+contacts+
  ((detail||!site)&&x.body?'<p class="sc-note">'+esc(x.body)+'</p>':'');
}
function dayMarkup(date,items,mode,compact=false){
 const index=weekday(date),holiday=holidays[date],todayClass=date===today()?' sc-today':'';
 const controls=mode==='edit';
 const more=compact&&items.length>1;
 const extra=more?'<button type="button" class="sc-more" data-more="'+date+'" aria-haspopup="dialog" aria-label="'+date+' 전체 일정 '+items.length+'건 보기">외 '+(items.length-1)+'건</button>':'';
 const counter='<span class="sc-day-count">'+(items.length?items.length+'건':'')+'</span>';
 const cards=(more?items.slice(0,1):items).map(x=>leaveOf(x)?
  '<article class="sc-event sc-leave"'+(controls&&x.own_leave?' data-id="'+esc(x.id)+'" tabindex="0" role="button" aria-label="'+esc(leaveOf(x))+' 수정"':'')+'>'+esc(mode==='print'?'부재':leaveOf(x))+'</article>':
  '<article class="sc-event'+(nightCount(x)?' sc-overnight':'')+'"'+(mode==='print'?'':' data-id="'+esc(x.id)+'" tabindex="0" role="button" aria-label="'+esc(x.title)+' 상세"')+'>'+card(x,{grip:controls})+'</article>').join('');
 return '<section class="sc-day'+(items.length?' sc-active':'')+(holiday?' sc-holiday':'')+todayClass+'" data-date="'+date+'" data-weekday="'+index+'">'+
  '<header><strong>'+date.slice(5).replace('-','/')+' ('+weekdays[index]+')</strong>'+extra+'<span class="sc-day-tools">'+
  (controls?'<button type="button" data-add="'+date+'" aria-label="'+date+' 일정 등록">＋</button>':'')+counter+'</span></header>'+(holiday?'<div class="sc-holiday-name">'+esc(holiday)+'</div>':'')+'<div class="sc-events">'+cards+'</div></section>';
}
function groupDays(items,[from,to]){
 const byDay=new Map();
 for(const x of [...items].sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at))){
  for(const date of visibleDates(x,[from,to])){
   if(!byDay.has(date))byDay.set(date,[]);
   byDay.get(date).push(x);
  }
 }
 return byDay;
}
function calendarMarkup(items,[from,to],view,mode,byDay=groupDays(items,[from,to])){
 if(view==='list')return days(from,to).filter(d=>workday(d)&&(byDay.has(d)||holidays[d])).map(d=>dayMarkup(d,byDay.get(d)||[],mode)).join('')||'<p class="sc-empty">등록된 일정이 없습니다.</p>';
 const weeks=[];
 for(let start=monday(from);start<=to;start=addDays(start,7)){
  const end=addDays(start,4);
  if(end<from)continue;
  const cells=days(start,end).map(d=>d<from||d>to?'<div class="sc-blank" aria-hidden="true"></div>':dayMarkup(d,byDay.get(d)||[],mode,mode!=='print'));
  weeks.push('<section class="sc-week"><h3>'+shortDate(start)+' ~ '+shortDate(end)+'</h3><div class="sc-grid">'+cells.join('')+'</div></section>');
 }
 return weeks.join('');
}
function sheetHeader(text=''){
 return '<header class="sc-heading"><div><h2>'+sheetTitle+'</h2><p class="sc-summary">'+esc(text)+'</p></div><span class="sc-brand">이앤엘</span></header>';
}
function modal(ctx,title){const d=document.createElement('dialog');d.className='sc-dialog';d.innerHTML='<header><h2>'+esc(title)+'</h2><button type="button" data-close aria-label="닫기">×</button></header><div data-body></div>';ctx.host.append(d);d.querySelector('[data-close]').onclick=()=>d.close();d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();return d;}
function errorText(e){if(e?.message==='duplicate_leave')return '해당 날짜에 이미 휴가가 등록되어 있습니다.';return e?.message==='content_changed'?'다른 변경이 있습니다. 새로고침 후 다시 시도하세요.':'저장하지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.';}
function bindSave(ctx,item,d,f,status,onSaved){
 let pending=false;
 d.addEventListener('cancel',e=>{if(pending)e.preventDefault()});
 async function run(payload){if(pending||!ctx.sameUser())return;pending=true;f.inert=true;d.querySelector('[data-close]').disabled=true;status.textContent='저장 중입니다.';try{await ctx.api(payload);if(!ctx.sameUser()){d.close();return;}d.close();await ctx.changed();await onSaved?.();}catch(e){status.textContent=errorText(e);}finally{pending=false;f.inert=false;d.querySelector('[data-close]').disabled=false;}}
 f.querySelector('[data-archive]')?.addEventListener('click',()=>{if(confirm('일정표에서 삭제할까요? 원본과 변경 이력은 서버에 보관됩니다.'))run({action:'platform_hub_archive',id:item.id,revision:item.revision});});
 return run;
}
function editLeave(ctx,item,onSaved){
 if(!ctx.admin||!ctx.sameUser())return;
 const date=local(item.starts_at).slice(0,10);
 const d=modal(ctx,item.id?'연차·반차 수정':'연차·반차 등록');
 d.classList.add('sc-leave-dialog');
 d.querySelector('[data-body]').innerHTML=`<form class="sc-form">
  <div class="sc-fields"><label>휴가일<input type="date" name="date" required value="${date}"></label>
  <label>휴가 구분<select name="leave">${leaveTypes.map(k=>'<option>'+k+'</option>').join('')}</select></label></div>
  <p class="sc-share-note">휴가 구분은 등록한 계정에서만 확인할 수 있습니다. 다른 사용자와 인쇄물, 저장한 HTML에는 ‘부재’로만 표시됩니다.</p>
  <p role="status" aria-live="polite"></p><footer>${item.id?'<button type="button" data-archive>삭제</button>':''}
  <button type="button" data-cancel>취소</button><button type="submit" class="sc-primary">저장</button></footer></form>`;
 const f=d.querySelector('form'),status=f.querySelector('[role=status]'),a=f.elements;
 a.leave.value=leaveOf(item)||'연차';
 const run=bindSave(ctx,item,d,f,status,onSaved);
 f.querySelector('[data-cancel]').onclick=()=>d.close();
 f.onsubmit=async e=>{
  e.preventDefault();if(!f.reportValidity()||f.inert||!ctx.sameUser())return;
  const day=a.date.value,trip=a.leave.value;
  if(!workday(day)){status.textContent='월요일부터 금요일 중에서 선택해 주세요.';return;}
  f.inert=true;status.textContent='기존 일정을 확인하는 중입니다.';
  try{
   const result=await ctx.api({action:'platform_schedule_list',from:day,to:day});
   if(!ctx.sameUser()||!d.open)return;
   const others=result.items.filter(x=>x.id!==item.id&&visibleDates(x,[day,day]).length);
   if(others.some(x=>x.own_leave)){status.textContent='이미 등록된 휴가가 있습니다. 기존 휴가 카드를 눌러 수정해 주세요.';return;}
   const warning=[holidays[day],others.some(x=>details(x).site)?'현장 방문 일정 있음':''].filter(Boolean).join(' · ');
   if(warning&&!confirm(day+' ('+warning+')에 휴가를 등록할까요?')){status.textContent='저장을 취소했습니다.';return;}
   await run({action:'platform_hub_save',kind:'event',id:item.id||null,revision:item.revision,
    title:'부재',body:'',siteId:'',label:'info',startsAt:iso(day+'T00:00'),endsAt:iso(day+'T23:59'),leaveType:trip});
  }catch{status.textContent='기존 일정을 확인하지 못했습니다. 다시 시도해 주세요.';}
  finally{f.inert=false;}
 };
 a.date.focus();
}
async function edit(ctx,item={kind:'event'},onSaved){
 if(!ctx.admin||!ctx.sameUser())return;
 if(leaveOf(item))return item.own_leave?editLeave(ctx,item,onSaved):undefined;
 const d=modal(ctx,item.id?'일정 수정':'일정 등록'),body=d.querySelector('[data-body]'),v=details(item);
 let sites;try{sites=await ctx.sites();sites=window.ENLContracts?.includeEnded?.(sites)||sites;}catch{body.textContent='사업장 정보를 불러오지 못했습니다. 닫은 뒤 다시 시도하세요.';return;}if(!d.isConnected||!ctx.sameUser())return d.close();
 const start=item.starts_at?local(item.starts_at):today()+'T09:00',end=item.ends_at?local(item.ends_at):start;
 const field=(name,label,type,value,max=150)=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" maxlength="'+max+'"'+(['title','start','end'].includes(name)?' required':'')+'></label>';
 body.innerHTML='<form class="sc-form"><div class="sc-fields">'+field('title','일정 제목','text',item.title||'')+'<label>진행 상태<select name="completion"><option value="pending">미완료</option><option value="done">완료</option></select></label><label>공유 대상<select name="siteId"><option value="">전체 사업장</option>'+sites.map(s=>window.ENLContracts?.option?.(s.id||s.site_id,s.name||s.site_name)??'<option value="'+esc(s.id||s.site_id)+'">'+esc(s.name||s.site_name)+'</option>').join('')+'</select></label>'+field('start','시작일시','datetime-local',start)+field('end','종료일시','datetime-local',end)+field('site','방문 사업장','text',v.site||item.site_name||'')+field('address','현장 주소','text',v.address||'',1000)+field('manager','소장 이름','text',v.manager||'')+field('managerPhone','소장 전화번호','tel',v.managerPhone||'',50)+field('clerk','서무 이름','text',v.clerk||'')+field('clerkPhone','서무 전화번호','tel',v.clerkPhone||'',50)+'<label class="sc-full">이동 및 숙박 메모<textarea name="body" maxlength="10000" rows="3">'+esc(item.body||'')+'</textarea></label></div><p role="status" aria-live="polite"></p><footer>'+(item.id?'<button type="button" data-archive>일정 삭제</button>':'')+'<button type="button" data-cancel>취소</button><button type="submit" class="sc-primary">저장</button></footer></form>';
 const f=body.querySelector('form'),status=f.querySelector('[role=status]');f.elements.siteId.value=item.site_id||'';f.elements.completion.value=v.completed===true?'done':'pending';
 if(item.site_id&&!sites.some(s=>(s.id||s.site_id)===item.site_id)){f.elements.siteId.add(new Option(item.site_name||item.site_id,item.site_id));f.elements.siteId.value=item.site_id;}
 const siteField=f.elements.site,addressField=f.elements.address;
 const alpField=document.createElement('label');alpField.className='sc-full';alpField.innerHTML='알펜시아 방문 현장 구분<select name="alpSelection"><option value="pending">미정 (회원제/700 확인 필요)</option><option value="member">알펜시아 회원제</option><option value="public">알펜시아700</option></select>';
 f.querySelector('.sc-fields').append(alpField);
 const alp=f.elements.alpSelection;
 function updateAlp(){
  alpField.hidden=!siteField.value.trim().startsWith('알펜시아');
  if(!alpField.hidden)alp.value=siteField.value.includes('회원제')?'member':siteField.value.includes('700')?'public':'pending';
 }
 updateAlp();
 if(!alpField.hidden&&v.alpSelection)alp.value=v.alpSelection;
 siteField.addEventListener('input',updateAlp);
 alp.onchange=()=>{
  const name=siteField.value.trim(),address='강원특별자치도 평창군 대관령면 ';
  const choices={pending:['알펜시아','회원제: '+address+'용산리 425 / 700: '+address+'수하리 240-72'],member:['알펜시아 회원제',address+'용산리 425'],public:['알펜시아700',address+'수하리 240-72']};
  const next=choices[alp.value];siteField.value=next[0];addressField.value=next[1];
  if(f.elements.title.value===name+' 현장점검')f.elements.title.value=next[0]+' 현장점검';
 };
 f.elements.siteId.onchange=()=>{if(f.elements.siteId.value)f.elements.site.value=f.elements.siteId.selectedOptions[0].textContent;updateAlp();};
 f.querySelector('[data-cancel]').onclick=()=>d.close();
 const run=bindSave(ctx,item,d,f,status,onSaved);
 f.onsubmit=e=>{e.preventDefault();if(!f.reportValidity())return;const a=f.elements;if(a.end.value<a.start.value){status.textContent='종료일시는 시작일시 이후로 입력하세요.';return;}
 if(!daysInWorkweek(a.start.value.slice(0,10),a.end.value.slice(0,10))){status.textContent='현장점검표에는 월요일부터 금요일까지의 일정만 등록할 수 있습니다.';return;}
 const eventDetails={...v,completed:a.completion.value==='done',alpSelection:alpField.hidden?'':alp.value};for(const k of ['site','address','manager','managerPhone','clerk','clerkPhone'])eventDetails[k]=a[k].value.trim();
 run({action:'platform_hub_save',id:item.id||null,revision:item.revision,kind:'event',title:a.title.value.trim(),body:a.body.value,siteId:a.siteId.value,label:item.label||'info',startsAt:iso(a.start.value),endsAt:iso(a.end.value),eventDetails});};
 if(!item.id){
  const leave=document.createElement('button');leave.type='button';leave.textContent='연차·반차 등록';
  leave.style.marginRight='auto';f.querySelector('footer').prepend(leave);
  leave.onclick=()=>{const day=f.elements.start.value.slice(0,10);if(!day)return f.elements.start.reportValidity();
   if(f.querySelector('[data-worktab-edited]')&&!confirm('작성 중인 방문 내용을 닫고 휴가를 등록할까요?'))return;
   d.close();editLeave(ctx,{starts_at:iso(day+'T09:00')},onSaved);};
 }
 f.elements.title.focus();
}
function open(ctx,item,onSaved){if(ctx.admin&&(!leaveOf(item)||item.own_leave))return edit(ctx,item,onSaved);
 if(leaveOf(item)){const d=modal(ctx,'부재');d.querySelector('[data-body]').textContent=local(item.starts_at).slice(0,10);return;}
 const d=modal(ctx,'일정 상세');d.querySelector('[data-body]').innerHTML='<p>'+esc(local(item.starts_at).replace('T',' '))+' ~ '+esc(local(item.ends_at).replace('T',' '))+'</p><article class="sc-event">'+card(item,{detail:true})+'</article><p>진행 상태: '+(details(item).completed===true?'완료':'미완료')+'</p><p>공유 대상: '+esc(item.site_name||'전체 사업장')+'</p>';}
function showDay(ctx,date,items,source,onSaved){
 const title=date.replaceAll('-','. ')+' ('+weekdays[weekday(date)]+') · 전체 일정 '+items.length+'건';
 const d=modal(ctx,title),list=d.querySelector('[data-body]');
 d.setAttribute('aria-label',title);list.className='sc-full-day';
 d.addEventListener('close',()=>{if(!document.querySelector('dialog[open]')&&source.isConnected)source.focus({preventScroll:true})},{once:true});
 for(const item of items){
  const leave=leaveOf(item),editable=ctx.admin&&(!leave||!!item.own_leave);
  const row=document.createElement('article');row.className='sc-event'+(leave?' sc-leave':'');
  if(leave)row.textContent=leave;
  else row.innerHTML=card(item,{detail:true});
  if(!leave||editable){
   const action=document.createElement('button');action.type='button';
   action.textContent=editable?'수정':'상세 보기';
   action.setAttribute('aria-label',(leave||when(item)+' '+item.title)+' '+action.textContent);
   action.onclick=()=>{d.close();open(ctx,item,onSaved);};
   row.append(action);
  }
  list.append(row);
 }
}
function mount(panel,ctx){
 if(panel._schedule)return panel._schedule.reload();
 const restored=ctx.restore;
 let selected=/^\d{4}-\d{2}-\d{2}$/.test(restored?.date||'')?restored.date:today();
 let view=['weeks','month','list'].includes(restored?.view)?restored.view:'weeks',byDay=new Map(),rows=[],seq=0,pending=false,undo=null,drag=null,suppress=0,font=9,disposed=false;
 try{const stored=Number(localStorage.getItem(fontKey));if(stored>=7&&stored<=16)font=stored;}catch{}
 const abort=new AbortController(),signal=abort.signal;
 panel.classList.add('sc-panel');
 panel.innerHTML=sheetHeader()+
  '<div class="sc-toolbar"><div class="sc-actions">'+(ctx.admin?'<button data-new class="sc-primary">+ 방문 추가</button><button data-leave class="sc-leave-add">+ 연차·반차</button>':'')+
  '<button data-font-toggle aria-expanded="false">글씨 크기 조절</button><button data-print>A4 가로 인쇄 / PDF</button><button data-export>수정한 내용 HTML로 저장</button>'+
  (ctx.admin?'<button data-undo disabled>이동 취소</button>':'')+'</div>'+
  '<div class="sc-period"><button data-prev aria-label="이전 기간">‹</button><input data-date type="date" aria-label="조회 기준일"><button data-next aria-label="다음 기간">›</button><button data-today>오늘</button><select data-view aria-label="보기 방식"><option value="weeks">3주 일정</option><option value="month">월간</option><option value="list">목록</option></select><button data-reload>새로고침</button></div></div>'+
  '<div class="sc-font" hidden><label>일정표 글씨 크기 <input data-font type="range" min="7" max="16" step="0.5"></label><button data-step="-0.5" aria-label="글씨 축소">−</button><output></output><button data-step="0.5" aria-label="글씨 확대">+</button><button data-default>기본 크기</button></div>'+
  (ctx.admin?'<p class="sc-help">사업장 카드를 빈 날짜에 끌어 놓으면 이동하고, 다른 카드에 놓으면 날짜와 시간을 교환합니다.</p>':'')+
  '<p class="sc-status" role="status" aria-live="polite"></p><div class="sc-viewport"><div class="sc-calendar"></div></div>';
 const q=s=>panel.querySelector(s),cal=q('.sc-calendar'),note=q('.sc-status');q('[data-date]').value=selected;q('[data-view]').value=view;
 function range(){
  if(view==='month'){const from=selected.slice(0,7)+'-01';return [from,new Date(Date.UTC(+from.slice(0,4),+from.slice(5,7),0)).toISOString().slice(0,10)];}
  const from=addDays(monday(selected),-7);return [from,addDays(from,18)];
 }
 function filtered(){const [from,to]=range();return rows.filter(x=>visibleDates(x,[from,to]).length);}
 function setBusy(value){pending=value;panel.setAttribute('aria-busy',String(value));for(const b of panel.querySelectorAll('.sc-toolbar button,.sc-toolbar input,.sc-toolbar select,[data-new]'))b.disabled=value;q('[data-undo]')&&(q('[data-undo]').disabled=value||!undo);}
 function paint(){
 const period=range(),items=filtered();
 q('.sc-summary').textContent=summary(items,period);
 cal.classList.toggle('sc-list',view==='list');
 byDay=groupDays(items,period);
 cal.innerHTML=calendarMarkup(items,period,view,ctx.admin?'edit':'read',byDay);
 q('[data-undo]')&&(q('[data-undo]').disabled=pending||!undo);
 }
 async function reload(){const token=++seq,[from,to]=range();setBusy(true);note.textContent='일정을 불러오는 중입니다.';try{const r=await ctx.api({action:'platform_schedule_list',from,to});if(disposed||!ctx.sameUser()||token!==seq)return;rows=r.items||[];paint();note.textContent='';}catch(e){if(token===seq&&!disposed){rows=[];q('.sc-summary').textContent='';cal.replaceChildren();note.textContent=e?.message==='schedule_range_too_large'?'일정이 많습니다. 조회 기간을 줄여 주세요.':'일정을 불러오지 못했습니다. 새로고침을 눌러 주세요.';}}finally{if(token===seq&&!disposed)setBusy(false);}}
 async function changed(){undo=null;await ctx.changed();await reload();}
 q('[data-leave]')?.addEventListener('click',()=>editLeave(ctx,{starts_at:iso(selected+'T09:00')},()=>{undo=null;return reload();}));
 q('[data-new]')?.addEventListener('click',()=>edit(ctx,{kind:'event',starts_at:iso(selected+'T09:00'),ends_at:iso(selected+'T09:00')},reload));
 cal.addEventListener('click',e=>{if(pending||performance.now()<suppress)return;
 const more=e.target.closest('[data-more]');
 if(more){const date=more.dataset.more;return showDay(ctx,date,byDay.get(date)||[],more,()=>{undo=null;return reload();});}
 const a=e.target.closest('[data-add]');if(a)return edit(ctx,{kind:'event',starts_at:iso(a.dataset.add+'T09:00'),ends_at:iso(a.dataset.add+'T09:00')},()=>{undo=null;return reload();});const el=e.target.closest('[data-id]');if(el&&!e.target.closest('.sc-grip'))open(ctx,rows.find(x=>x.id===el.dataset.id),()=>{undo=null;return reload();});});
 cal.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('.sc-event')){e.preventDefault();e.target.click();}});
 q('[data-date]').onchange=e=>{if(!e.target.value)return;selected=e.target.value;reload();};q('[data-view]').onchange=e=>{view=e.target.value;reload();};
 function shift(n){if(view==='month'){const d=new Date(selected.slice(0,7)+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);selected=d.toISOString().slice(0,10);}else selected=addDays(selected,21*n);q('[data-date]').value=selected;reload();}
 q('[data-prev]').onclick=()=>shift(-1);q('[data-next]').onclick=()=>shift(1);q('[data-today]').onclick=()=>{selected=today();q('[data-date]').value=selected;reload();};q('[data-reload]').onclick=reload;
 function applyFont(value,save=true){
  font=Math.min(16,Math.max(7,value));panel.style.setProperty('--sc-font',font+'pt');
  q('[data-font]').value=font;q('output').textContent=font.toFixed(1)+'pt';
  if(save)try{localStorage.setItem(fontKey,String(font));}catch{}
 }
 applyFont(font,false);
 q('[data-font]').oninput=e=>applyFont(+e.target.value);
 q('[data-font-toggle]').onclick=e=>{const box=q('.sc-font');box.hidden=!box.hidden;e.currentTarget.setAttribute('aria-expanded',String(!box.hidden));};
 for(const b of panel.querySelectorAll('[data-step]'))b.onclick=()=>applyFont(font+Number(b.dataset.step));
 q('[data-default]').onclick=()=>applyFont(9);
 async function move(id,date,targetId){if(pending||!ctx.admin)return;const source=rows.find(x=>x.id===id),target=rows.find(x=>x.id===targetId);if(!source||source===target||!workday(date)||leaveOf(source)||(target&&leaveOf(target)))return;const start=target?new Date(target.starts_at).toISOString():iso(date+'T'+local(source.starts_at).slice(11));if(start===new Date(source.starts_at).toISOString()&&!target)return;
 const previous=[source,...(target?[target]:[])].map(x=>({id:x.id,startsAt:new Date(x.starts_at).toISOString(),revision:x.revision}));
 const changes=[{id:source.id,revision:source.revision,startsAt:start}];if(target)changes.push({id:target.id,revision:target.revision,startsAt:new Date(source.starts_at).toISOString()});
 setBusy(true);note.textContent='일정을 저장하는 중입니다.';
 try{const r=await ctx.api({action:'platform_schedule_move',changes});if(!ctx.sameUser()||disposed)return;undo=previous.map(x=>({...x,revision:r.items.find(y=>y.id===x.id).revision}));await ctx.changed();await reload();note.textContent=target?'두 일정의 날짜와 시간을 교환했습니다.':'일정을 이동했습니다.';}catch(e){undo=null;note.textContent=errorText(e);}finally{if(!disposed)setBusy(false);}}
 q('[data-undo]')?.addEventListener('click',async()=>{if(!undo||pending)return;const changes=undo;setBusy(true);try{await ctx.api({action:'platform_schedule_move',changes});if(!ctx.sameUser()||disposed)return;await changed();note.textContent='마지막 이동을 되돌렸습니다.';}catch(e){undo=null;note.textContent=errorText(e);}finally{if(!disposed)setBusy(false);}});
 // Pointer events preserve normal mobile scrolling; touch drag starts only on the grip.
 function clearTargets(){cal.querySelectorAll('.sc-drop,.sc-swap').forEach(x=>x.classList.remove('sc-drop','sc-swap'));}
 function targetAt(x,y){const hit=document.elementFromPoint(x,y),day=hit?.closest('.sc-day');if(!day||!cal.contains(day))return null;const card=hit.closest('[data-id]');if(card?.classList.contains('sc-leave')||card?.dataset.id===drag?.id)return null;return {date:day.dataset.date,id:card?.dataset.id,el:card||day};}
 function position(){if(!drag?.active)return;drag.preview.style.left=drag.x-drag.dx+'px';drag.preview.style.top=drag.y-drag.dy+'px';clearTargets();const t=targetAt(drag.x,drag.y);if(t)t.el.classList.add(t.id?'sc-swap':'sc-drop');}
 function scroll(){if(!drag?.active)return;
  const viewport=cal.parentElement,rect=viewport.getBoundingClientRect();
  if(viewport.scrollWidth>viewport.clientWidth){
   const dx=drag.x<rect.left+32?-9:drag.x>rect.right-32?9:0;
   if(dx){viewport.scrollLeft+=dx;position();}
  }
  let delta=drag.y<65?-12:drag.y>innerHeight-65?12:0;if(delta){const scroller=panel.closest('.main')||document.scrollingElement;scroller.scrollTop+=delta;window.scrollBy(0,delta);position();}drag.frame=requestAnimationFrame(scroll);}
 function finish(e,commit){if(!drag||e.pointerId!==drag.pointerId)return;const current=drag,target=commit&&current.active?targetAt(e.clientX,e.clientY):null;drag=null;cancelAnimationFrame(current.frame);current.preview?.remove();current.el.classList.remove('sc-drag-source');clearTargets();try{current.el.releasePointerCapture(current.pointerId)}catch{}if(current.active){suppress=performance.now()+450;if(target)move(current.id,target.date,target.id);}}
 cal.addEventListener('pointerdown',e=>{const el=e.target.closest('[data-id]');if(!ctx.admin||pending||drag||!el||el.classList.contains('sc-leave')||e.button!==0||e.isPrimary===false||e.pointerType!=='mouse'&&!e.target.closest('.sc-grip'))return;drag={el,id:el.dataset.id,pointerId:e.pointerId,sx:e.clientX,sy:e.clientY,x:e.clientX,y:e.clientY,active:false};});
 window.addEventListener('pointermove',e=>{if(!drag||drag.pointerId!==e.pointerId)return;if(!panel.isConnected||panel.hidden)return finish(e,false);drag.x=e.clientX;drag.y=e.clientY;if(!drag.active&&Math.hypot(drag.x-drag.sx,drag.y-drag.sy)>6){drag.active=true;const r=drag.el.getBoundingClientRect();drag.dx=drag.sx-r.left;drag.dy=drag.sy-r.top;drag.preview=drag.el.cloneNode(true);drag.preview.classList.add('sc-drag-preview');drag.preview.removeAttribute('data-id');drag.preview.style.width=r.width+'px';drag.preview.style.setProperty('--sc-font',font+'pt');document.body.append(drag.preview);drag.el.classList.add('sc-drag-source');try{drag.el.setPointerCapture(e.pointerId)}catch{}scroll();}if(drag.active){e.preventDefault();position();}},{signal,passive:false});
 window.addEventListener('pointerup',e=>finish(e,true),{signal});window.addEventListener('pointercancel',e=>finish(e,false),{signal});window.addEventListener('blur',()=>{if(drag)finish({pointerId:drag.pointerId},false);},{signal});window.addEventListener('keydown',e=>{if(e.key==='Escape'&&drag)finish({pointerId:drag.pointerId},false);},{signal});
 cal.addEventListener('lostpointercapture',e=>{if(drag)finish(e,false);});
 q('[data-print]').onclick=()=>{const doc=printDocument(filtered(),range(),font);const frame=document.createElement('iframe');frame.className='sc-print-frame';frame.title='일정표 인쇄';frame.onload=()=>{frame.contentWindow.focus();frame.contentWindow.print();};frame.srcdoc=doc;document.body.append(frame);setTimeout(()=>frame.remove(),120000);};
 q('[data-export]').onclick=async()=>{setBusy(true);try{const response=await fetch('schedule-export.html?v=4813-r202&weekdays=1');if(!response.ok)throw Error();const template=await response.text();if(!ctx.sameUser()||disposed)return;const data={events:filtered().map(x=>{
   const dates=visibleDates(x,range());
   if(leaveOf(x))return {id:x.id,date:dates[0],absence:true,site:'부재',time:'00:00'};
   return {...details(x),id:x.id,date:dates[0],lastDate:dates.at(-1),isVisit:!!details(x).site,time:local(x.starts_at).slice(11),site:details(x).site||x.title,note:x.body||'',title:x.title,startsAt:x.starts_at,endsAt:x.ends_at};
  }),settings:{fontPt:font,range:range(),holidays},origin:''};const text=template.replace('"__SCHEDULE_DATA__"',()=>JSON.stringify(data).replace(/</g,'\\u003c'));const url=URL.createObjectURL(new Blob([text],{type:'text/html;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='이앤엘_일정표_'+selected+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);note.textContent='현재 조회 기간의 일정을 저장했습니다. 내려받은 파일의 수정은 앱에 반영되지 않습니다.';}catch{note.textContent='파일을 저장하지 못했습니다. 다시 시도하세요.';}finally{setBusy(false);}};
 const observer=new MutationObserver(()=>{if(!panel.isConnected||!ctx.sameUser()){disposed=true;if(drag)finish({pointerId:drag.pointerId},false);abort.abort();observer.disconnect();}});observer.observe(document.body,{childList:true,subtree:true});
 panel._schedule={reload,move,snapshot:()=>({date:selected,view,left:cal.parentElement.scrollLeft})};reload().then(()=>{if(restored?.left)cal.parentElement.scrollLeft=restored.left;});return panel._schedule;
}
function printDocument(items,period,font){
 const url=esc(new URL('schedule.css?v=4813-r202&weekdays=2&compact=4813-r228&count=4813-r229',document.baseURI).href);
 return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>이앤엘 현장점검 일정표</title><link rel="stylesheet" href="'+url+'"></head>'+
  '<body class="sc-print"><main class="sc-panel" style="--sc-font:'+Number(font)+'pt">'+sheetHeader(summary(items,period))+
  '<div class="sc-calendar">'+calendarMarkup(items,period,'weeks','print')+'</div></main></body></html>';
}
window.ENLSchedule={mount,edit,open,printDocument,leaveOf,holidays};
})();
