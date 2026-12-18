'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const width of [320,390,820,1440]){
  const page=await b.newPage({viewport:{width,height:930},deviceScaleFactor:width===390?2:1});
  await page.setContent('<html class="safety-ui" lang="ko"><body><div id="app" style="max-width:1040px;margin:auto;padding:0 18px"><div data-executive-record></div></div></body></html>');
  for(const path of ['style.css','safety-ui.css'])await page.addStyleTag({path});
  await page.addScriptTag({path:'approval-sheet-v486.js'});
  await page.evaluate(()=>{
   const at='2026-12-17T17:04:00Z',authentication='passkey';
   const siteSigns=['author','chief','safety'].map((stage,i)=>({stage,id:stage,name:['검수자A','검수자B','검수자C'][i],at,authentication,version:6+i}));
   const roster=['상무','상무','전무','부사장','사장'].map((position,i)=>({position,id:'u'+i,name:'예시'+(i+1)}));
   const executiveApproval={state:'approved',roster,finalApproverId:'u4',signatures:roster.map(u=>({...u,at,authentication,decision:'approve'}))};
   const readers=roster.slice(0,4).map(u=>({...u,position:'차장',first_viewed_at:at}));
   const panel=document.querySelector('[data-executive-record]');
   const render=(item)=>panel.innerHTML=ENLApprovalSheet.render(item,[],readers);
   render({status:'closed',corrective:{status:'approved',submittedAt:at,reviewedAt:at},executiveApproval:{...executiveApproval,signatures:executiveApproval.signatures.map(({authentication,...s})=>s)}});
   if(panel.querySelector('[data-passkey-mark]'))throw Error('legacy record tagged');
   render({status:'approved',_syncVersion:7,corrective:{status:'submitted'},officialRecord:{signRequest:{version:5},siteSigns:[siteSigns[0]]}});
   if(panel.querySelector('[data-passkey-mark]'))throw Error('stale sign visible');
   const ink={};
   [...siteSigns,...executiveApproval.signatures].forEach((s,n)=>{
    s.inkRef=(n+1).toString().repeat(64);
    ink[s.inkRef]=[[90,300,225,70+n*14,344,342,469,50,587,300,780,90+n*20],[70,365,840,314]];
   });
   const incident={id:'qa-ink',status:'closed',_syncVersion:19,corrective:{status:'approved'},officialRecord:{siteSigns},executiveApproval};
   window.data={incidents:[incident]};
   window.currentUser=()=>({role:'manager',id:'qa-viewer'});
   window.enlIncidentReaderList=async()=>readers;
   window.enlIncidentApi=async b=>{
    if(b.incidentId!==incident.id||!['incident_ink','final_document'].includes(b.action))throw Error('unexpected call');
    return {incident,ink:window.failInk?{}:ink,archived:true,documentNumber:'QA'};
   };
   window.enlCumulativeReportHtml=()=>'<p>가상 출력 검수</p>';
   panel.parentElement.innerHTML='<div id="modalRoot"><div class="modal" data-incident-view="qa-ink"></div></div>';

  });
  page.setDefaultTimeout(6000);
  await page.addScriptTag({path:'management-approval-v448.js'});
  await page.waitForFunction(()=>document.querySelectorAll('[data-ink-ref] img').length===8);
  assert.equal(await page.evaluate(()=>new Set([...document.images].map(x=>x.src)).size),8);
  const prep=page.locator('[data-approval-group=origin] td').last();
  assert.equal(await page.locator('[data-passkey-mark]').count(),8);
  assert.equal(await page.locator('[data-reader-person][data-passkey-mark]').count(),0);
  assert.ok((await prep.boundingBox()).height>=96);
  assert.match(await prep.textContent(),/검수자C.*전자서명 완료.*2026.12.18 02:04/);
  const fits=()=>page.evaluate(()=>[...document.querySelectorAll('.enl-approval486,.enl-approval486-line,table,td,th,time,.enl-approval486-status,.enl-approval486-name')].every(x=>x.scrollWidth<=x.clientWidth+1));
  assert.ok(await fits(),'screen overflow '+width);
  if(process.env.SAVE_QA)await page.screenshot({path:'sheet-'+width+'.png',fullPage:true});
  if(width===1440){
   const openPrint=async()=>{
    const popup=page.waitForEvent('popup');
    await page.locator('[data-final-pdf]').click();
    const win=await popup;win.setDefaultTimeout(4500);return win;
   };
   const win=await openPrint();
   await win.waitForSelector('#print:enabled');
   assert.equal(await win.locator('[data-ink-ref] img').count(),8);
   assert.equal(await win.locator('[data-reader-person] img').count(),0);
   await win.emulateMedia({media:'print'});
   assert.ok(await win.evaluate(()=>[...document.querySelectorAll('td,th,time')].every(x=>x.scrollWidth<=x.clientWidth+1)),'print overflow');
   const bytes=await win.pdf({format:'A4',...(process.env.SAVE_QA?{path:'proof.pdf'}:{})});
   assert.ok(bytes.toString('latin1').match(/\/Subtype\s*\/Image/g)?.length>=8);
   await win.close();
   await page.evaluate(()=>window.failInk=true);
   const missing=await openPrint();
   await missing.getByText(/인쇄를 보류/).waitFor();
   assert.equal(await missing.locator('#print').count(),0);
   await missing.close();
  }
  await page.close();console.log('PASS',width);
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
