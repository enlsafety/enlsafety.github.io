const fs=require('fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const template=fs.readFileSync('schedule-export.html','utf8');assert.ok(template.includes('"__SCHEDULE_DATA__"'));assert.ok(!/010-\d{4}-\d{4}/.test(template),'blank public template has no contact records');
const data={events:[{id:'a',date:'2027-01-01',time:'10:00',site:'가상A',address:'가상 주소',manager:'가상 담당',note:''},{id:'b',date:'2027-01-05',time:'14:00',site:'가상B',note:''}],settings:{fontPt:11}};
const errors=[];const html=template.replace('"__SCHEDULE_DATA__"',JSON.stringify(data));const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://isolated.test/export',pretendToBeVisual:true,beforeParse(w){w.confirm=()=>true;w.alert=s=>errors.push(s);}});const w=dom.window,d=w.document;
assert.equal(d.querySelector('.grid').firstElementChild.dataset.date,'2026-12-27');
assert.match(d.querySelector('.grid').firstElementChild.textContent,/\(일\)/);assert.equal(d.querySelector('.grid').lastElementChild.dataset.weekday,'6');
assert.equal(d.querySelectorAll('[data-edit]').length,2);assert.ok(d.querySelector('[data-date="2027-01-01"] [data-edit="a"]'));
assert.equal(w.applyDrop('a','2027-01-05','b'),true);assert.ok(d.querySelector('[data-date="2027-01-05"] [data-edit="a"]'));d.getElementById('undoMove').click();assert.ok(d.querySelector('[data-date="2027-01-01"] [data-edit="a"]'));
w.openEditor('a');d.getElementById('ed_date').value='2027-02-01';d.getElementById('saveEdit').click();assert.ok(d.querySelector('[data-date="2027-02-01"] [data-edit="a"]'));w.fitPrintCells();assert.deepEqual(errors,[]);w.close();console.log('PASS editable export: blank template, future dates, move/swap/undo/edit, print sizing');
