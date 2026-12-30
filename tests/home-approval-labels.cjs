// Read-only rendering checks with synthetic documents. No production requests.
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const roles=['경영관리부','CFO','외주사업부','영업부'];
const roster=['상무','상무','전무','부사장','사장'].map((position,n)=>({id:'test-'+n,name:'검수'+n,position,department:roles[n]}));
roster[0].name='이영균';
Object.assign(roster[1],{name:'이재민',department:'임원'});
const waiting={status:'approved',_syncVersion:2,corrective:{status:'submitted'},officialRecord:{signRequest:{version:2,roster,author:'test',chief:'test',names:{author:'검수자',chief:'검수자',safety:'검토자'}}}};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:1080,height:880}});
  await p.route('**/*',r=>r.abort());
  await p.setContent('<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body class="safety-ui"><main id="app"></main></body></html>');
  for(const path of ['style.css','v3.css','safety-ui.css','responsive-v432.css'])await p.addStyleTag({content:fs.readFileSync(path,'utf8')});
  await p.addScriptTag({path:'approval-sheet-v486.js'});
  const paint=record=>p.evaluate(i=>{
   const before=JSON.stringify(i);
   document.querySelector('#app').innerHTML=ENLApprovalSheet.render(i);
   if(JSON.stringify(i)!==before)throw Error('render modified the record');
  },record);
  const sheet=p.locator('[data-approval-sheet]'),duties=sheet.locator('.enl-approval486-duty');
  await paint({status:'approved'});
  assert.deepEqual(await duties.allTextContents(),['서무 / 관리감독자','관리감독자','안전관리자',...roles,'안전보건관리책임자']);
  assert.deepEqual(await sheet.locator('th').allTextContents(),['작성','확인','검토','상무','상무','전무','부사장','사장']);
  assert.equal(await sheet.locator('time').count(),0);
  if(process.env.QA_INBOX)await sheet.screenshot({path:'/tmp/approval311.png'});
  await paint(waiting);
  assert.equal(await duties.nth(4).innerText(),'CFO');
  const positions=await p.evaluate(u=>[u,{...u,department:undefined},{...u,name:'다른임원'},{...u,department:'기존 부서'}]
   .map(person=>ENLApprovalSheet.displayPosition({...person,stage:'executive'})),roster[1]);
  assert.deepEqual(positions,['CFO 상무','CFO 상무','임원 상무','기존 부서 상무']);
  assert.equal(await duties.first().innerText(),'관리감독자 대행');
  for(const width of [1080,840,705,602,480,390,320]){
   await p.setViewportSize({width,height:1200});
   assert.ok(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&[...el.querySelectorAll('td,.enl-approval486-person,.enl-approval486-duty')].every(x=>x.scrollWidth<=x.clientWidth+1&&x.getBoundingClientRect().bottom<=x.closest('td').getBoundingClientRect().bottom+1)),'layout '+width);
  }
  const archived={status:'closed',corrective:{status:'approved'},executiveApproval:{roster:[{...roster[0],department:'기존 부서'},roster[4]],state:'approved',signatures:[{id:roster[0].id,decision:'approve',at:'2026-12-02T01:00:00Z'}]}};
  await paint(archived);
  assert.deepEqual(await duties.allTextContents(),['기존 부서','안전보건관리책임자']);
  assert.equal(await sheet.locator('time').count(),1);
  assert.equal(await sheet.locator('[data-approval-person]').count(),4);
  await paint(waiting);await p.setViewportSize({width:685,height:960});await p.emulateMedia({media:'print'});
  assert.deepEqual(await duties.allTextContents(),['관리감독자 대행','관리감독자','안전관리자',...roles,'안전보건관리책임자']);
  assert.ok(await sheet.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  if(process.env.QA_INBOX)await p.pdf({path:'/tmp/approval311.pdf',format:'A4',margin:{left:'14mm',right:'14mm',top:'14mm',bottom:'14mm'}});
  console.log('PASS duty labels, order, archived roster, responsive layout and print');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
