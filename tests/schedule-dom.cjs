const {JSDOM}=require('jsdom'),fs=require('fs'),assert=require('node:assert/strict');
const wait=async f=>{for(let i=0;i<150;i++){if(f())return;await new Promise(r=>setTimeout(r,10));}throw Error('timeout');};
(async()=>{const dom=new JSDOM('<main><section></section></main>',{runScripts:'dangerously',pretendToBeVisual:true,url:'https://isolated.test'}),w=dom.window,d=w.document;w.structuredClone=structuredClone;w.confirm=()=>true;w.scrollBy=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};w.eval(fs.readFileSync('schedule.js','utf8'));
const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10),mk=(id,title,time)=>({id,kind:'event',title,body:'가상 메모',starts_at:today+'T'+time+':00Z',ends_at:today+'T'+time+':00Z',revision:1,event_details:{site:title,manager:'가상 담당',address:'가상 주소'}});let rows=[mk('a','첫째 방문','01:00'),mk('b','둘째 방문','05:00')],calls=[];
const ctx={host:d.querySelector('main'),admin:true,sameUser:()=>true,sites:async()=>[{id:'qa',name:'가상 사업장'}],changed:async()=>{},api:async b=>{calls.push(b);if(b.action==='platform_schedule_list')return {items:structuredClone(rows)};if(b.action==='platform_schedule_move'){assert.ok(b.changes.every(c=>rows.find(x=>x.id===c.id).revision===c.revision));return {items:b.changes.map(c=>{const r=rows.find(x=>x.id===c.id);r.starts_at=c.startsAt;r.ends_at=c.startsAt;r.revision++;return structuredClone(r);})};}if(b.action==='platform_hub_save'){const old=rows.find(x=>x.id===b.id);if(old)Object.assign(old,{title:b.title,body:b.body,event_details:b.eventDetails,starts_at:b.startsAt,ends_at:b.endsAt,revision:old.revision+1});return {ok:true};}return {ok:true};}};
const panel=d.querySelector('section'),app=w.ENLSchedule.mount(panel,ctx);await wait(()=>d.querySelectorAll('.sc-event').length===2);assert.equal(d.querySelectorAll('.sc-day').length,21);
await app.move('a',today,'b');assert.match(rows[0].starts_at,/T05:00/);assert.equal(d.querySelector('[data-undo]').disabled,false);d.querySelector('[data-undo]').click();await wait(()=>!d.querySelector('[data-undo]').disabled===false&&rows[0].starts_at.includes('T01:00'));await wait(()=>panel.getAttribute('aria-busy')==='false');
d.querySelector('[data-id="a"]').click();await wait(()=>d.querySelector('form'));const form=d.querySelector('form');assert.equal(form.elements.completion.value,'pending');form.elements.completion.value='done';form.elements.title.value='수정 방문';form.elements.manager.value='수정 담당';form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await wait(()=>!d.querySelector('dialog'));assert.equal(rows[0].event_details.manager,'수정 담당');assert.equal(rows[0].event_details.completed,true);
const month=d.querySelector('[data-view]');month.value='month';month.dispatchEvent(new w.Event('change'));await wait(()=>panel.getAttribute('aria-busy')==='false');assert.ok(d.querySelectorAll('.sc-day').length>=28);
// Calendar, API range and print share Sunday-first alignment at year and month boundaries.
const change=async(el,value)=>{el.value=value;el.dispatchEvent(new w.Event('change'));await wait(()=>panel.getAttribute('aria-busy')==='false');};
const dateInput=panel.querySelector('input[data-date]');
for(const [date,lead] of [['2026-11-01',0],['2026-12-01',2],['2027-01-01',5],['2027-05-01',6]]){
 await change(dateInput,date);
 assert.equal(panel.querySelector('.sc-grid .sc-day').dataset.weekday,String(lead));
 assert.equal([...panel.querySelector('.sc-grid').children].indexOf(panel.querySelector('.sc-day')),lead);
 for(const grid of panel.querySelectorAll('.sc-grid'))assert.equal(grid.children.length,7);
}
await change(month,'weeks');await change(dateInput,'2027-01-03');
const request=calls.filter(x=>x.action==='platform_schedule_list').at(-1);
assert.deepEqual([request.from,request.to],['2026-12-27','2027-01-16']);
for(const grid of panel.querySelectorAll('.sc-grid')){
 assert.equal(grid.firstElementChild.dataset.weekday,'0');assert.equal(grid.lastElementChild.dataset.weekday,'6');
}
const printed=new w.DOMParser().parseFromString(w.ENLSchedule.printDocument([],['2027-05-01','2027-05-31'],9),'text/html');
assert.equal(printed.querySelector('.sc-grid').lastElementChild.dataset.date,'2027-05-01');
assert.equal(printed.querySelector('.sc-grid').lastElementChild.dataset.weekday,'6');
const html=w.ENLSchedule.printDocument(rows,[today,today],11);assert.ok(html.includes('수정 담당'));assert.ok(!html.includes('<script'));
const reader=d.createElement('section');ctx.host.append(reader);w.ENLSchedule.mount(reader,{...ctx,admin:false});await wait(()=>reader.querySelector('.sc-event'));assert.equal(reader.querySelector('[data-new]'),null);assert.equal(reader.querySelector('.sc-grip'),null);assert.equal(reader.querySelector('[data-undo]'),null);
reader.querySelector('.sc-event').click();assert.equal(d.querySelector('dialog form'),null);assert.ok(d.querySelector('dialog').textContent.includes('수정 담당'));
dom.window.close();console.log('PASS schedule DOM: calendar, swap/undo, editor/details, month, print, read-only roles');
})().catch(e=>{console.error(e);process.exit(1)});
