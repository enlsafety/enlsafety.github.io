const {JSDOM}=require('jsdom'),fs=require('fs'),assert=require('node:assert/strict');
const wait=async f=>{for(let i=0;i<150;i++){if(f())return;await new Promise(r=>setTimeout(r,10));}throw Error('timeout');};
(async()=>{const dom=new JSDOM('<main><section></section></main>',{runScripts:'dangerously',pretendToBeVisual:true,url:'https://isolated.test'}),w=dom.window,d=w.document;w.structuredClone=structuredClone;w.confirm=()=>true;w.scrollBy=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};w.eval(fs.readFileSync('schedule.js','utf8'));
const clock=new Date(Date.now()+9*3600000);clock.setUTCDate(clock.getUTCDate()-(clock.getUTCDay()+6)%7);
const today=clock.toISOString().slice(0,10),mk=(id,title,time)=>({id,kind:'event',title,body:'가상 메모',starts_at:today+'T'+time+':00Z',ends_at:today+'T'+time+':00Z',revision:1,event_details:{site:title,manager:'가상 담당',address:'가상 주소'}});let rows=[mk('a','첫째 방문','01:00'),mk('b','둘째 방문','05:00')],calls=[];
const ctx={host:d.querySelector('main'),admin:true,sameUser:()=>true,sites:async()=>[{id:'qa',name:'가상 사업장'}],changed:async()=>{},api:async b=>{calls.push(b);if(b.action==='platform_schedule_list')return {items:structuredClone(rows).reverse()};if(b.action==='platform_schedule_move'){assert.ok(b.changes.every(c=>rows.find(x=>x.id===c.id).revision===c.revision));return {items:b.changes.map(c=>{const r=rows.find(x=>x.id===c.id);r.starts_at=c.startsAt;r.ends_at=c.startsAt;r.revision++;return structuredClone(r);})};}if(b.action==='platform_hub_save'){const old=rows.find(x=>x.id===b.id);if(old)Object.assign(old,{title:b.title,body:b.body,event_details:b.eventDetails,starts_at:b.startsAt,ends_at:b.endsAt,revision:old.revision+1});return {ok:true};}return {ok:true};}};
const panel=d.querySelector('section'),app=w.ENLSchedule.mount(panel,ctx);await wait(()=>d.querySelector('[data-more]'));
assert.equal(panel.querySelectorAll('.sc-event').length,1);
assert.equal(panel.querySelector('.sc-event').dataset.id,'a');
assert.equal(panel.querySelector('[data-more]').textContent,'외 1건');
const header=panel.querySelector('[data-more]').closest('header');
assert.equal(header.querySelector('[data-add] + .sc-day-count').textContent,'2건');
assert.equal(header.closest('.sc-day').querySelectorAll('.sc-event').length,1);
panel.querySelector('[data-more]').click();
assert.deepEqual([...d.querySelectorAll('.sc-full-day strong')].map(x=>x.textContent),['첫째 방문','둘째 방문']);
d.querySelector('.sc-dialog [data-close]').click();await wait(()=>!d.querySelector('dialog'));
assert.equal(d.querySelectorAll('.sc-day').length,15);
await app.move('a',today,'b');assert.match(rows[0].starts_at,/T05:00/);assert.equal(d.querySelector('[data-undo]').disabled,false);d.querySelector('[data-undo]').click();await wait(()=>!d.querySelector('[data-undo]').disabled===false&&rows[0].starts_at.includes('T01:00'));await wait(()=>panel.getAttribute('aria-busy')==='false');
d.querySelector('[data-id="a"]').click();await wait(()=>d.querySelector('form'));const form=d.querySelector('form');assert.equal(form.elements.completion.value,'pending');form.elements.completion.value='done';form.elements.title.value='수정 방문';form.elements.manager.value='수정 담당';form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await wait(()=>!d.querySelector('dialog'));assert.equal(rows[0].event_details.manager,'수정 담당');assert.equal(rows[0].event_details.completed,true);
const month=d.querySelector('[data-view]');month.value='month';month.dispatchEvent(new w.Event('change'));await wait(()=>panel.getAttribute('aria-busy')==='false');assert.ok(d.querySelectorAll('.sc-day').length>=20&&d.querySelectorAll('.sc-day').length<=23);
// Calendar, API range and print share weekday alignment at year and month boundaries.
const change=async(el,value)=>{el.value=value;el.dispatchEvent(new w.Event('change'));await wait(()=>panel.getAttribute('aria-busy')==='false');};
const dateInput=panel.querySelector('input[data-date]');
for(const [date,lead] of [['2026-11-01',1],['2026-12-01',2],['2027-01-01',5],['2027-05-01',1]]){
 await change(dateInput,date);
 assert.equal(panel.querySelector('.sc-grid .sc-day').dataset.weekday,String(lead));
 assert.equal([...panel.querySelector('.sc-grid').children].indexOf(panel.querySelector('.sc-day')),lead-1);
 for(const grid of panel.querySelectorAll('.sc-grid'))assert.equal(grid.children.length,5);
}
await change(month,'weeks');await change(dateInput,'2027-01-03');
const request=calls.filter(x=>x.action==='platform_schedule_list').at(-1);
assert.deepEqual([request.from,request.to],['2026-12-21','2027-01-08']);
for(const grid of panel.querySelectorAll('.sc-grid')){
 assert.equal(grid.firstElementChild.dataset.weekday,'1');assert.equal(grid.lastElementChild.dataset.weekday,'5');
}
const printed=new w.DOMParser().parseFromString(w.ENLSchedule.printDocument([],['2027-05-01','2027-05-31'],9),'text/html');
assert.equal(printed.querySelector('.sc-grid').lastElementChild.dataset.date,'2027-05-07');
assert.equal(printed.querySelector('.sc-grid').lastElementChild.dataset.weekday,'5');
assert.match(printed.querySelector('.sc-day').textContent,/노동절 대체공휴일/);
assert.equal(printed.querySelectorAll('.sc-day[data-weekday="6"],.sc-day[data-weekday="0"]').length,0);
assert.equal(panel.querySelectorAll('.sc-holiday').length,2);
await change(month,'list');assert.match(panel.querySelector('.sc-calendar').textContent,/성탄절/);
panel.querySelector('[data-leave]').click();
const leave=d.querySelector('.sc-leave-dialog form');leave.elements.leave.value='오후 반차';
leave.requestSubmit();assert.match(leave.querySelector('[role=status]').textContent,/월요일/);
leave.elements.date.value='2027-01-04';leave.requestSubmit();await wait(()=>!d.querySelector('dialog'));
const saved=calls.filter(c=>c.action==='platform_hub_save').at(-1);
assert.equal(saved.leaveType,'오후 반차');assert.equal(saved.title,'부재');assert.equal(saved.startsAt,'2027-01-03T15:00:00.000Z');
assert.equal(saved.siteId,'');assert.equal(saved.eventDetails,undefined);
const absence={...rows[0],title:'부재',event_details:{trip:'absence'},own_leave:'오후 반차'};
const shared=w.ENLSchedule.printDocument([absence],[today,today],9);assert.ok(shared.includes('부재'));assert.ok(!shared.includes('반차'));
const html=w.ENLSchedule.printDocument(rows,[today,today],11);assert.ok(html.includes('수정 담당'));assert.ok(!html.includes('<script'));
const reader=d.createElement('section');ctx.host.append(reader);w.ENLSchedule.mount(reader,{...ctx,admin:false});await wait(()=>reader.querySelector('.sc-event'));assert.equal(reader.querySelector('[data-new]'),null);assert.equal(reader.querySelector('[data-leave]'),null);assert.equal(reader.querySelector('.sc-grip'),null);assert.equal(reader.querySelector('[data-undo]'),null);
reader.querySelector('.sc-event').click();assert.equal(d.querySelector('dialog form'),null);assert.ok(d.querySelector('dialog').textContent.includes('수정 담당'));
dom.window.close();console.log('PASS schedule DOM: calendar, swap/undo, editor/details, month, print, read-only roles');
})().catch(e=>{console.error(e);process.exit(1)});
