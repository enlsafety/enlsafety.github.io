'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const total of [7,8])for(const width of [320,390,820,1440]){
  const page=await b.newPage({viewport:{width,height:930},deviceScaleFactor:width===390?2:1});
  await page.setContent('<html class="safety-ui" lang="ko"><body><div id="app" style="max-width:1040px;margin:auto;padding:0 18px"><div data-executive-record></div></div></body></html>');
  for(const path of ['style.css','responsive-v432.css','safety-ui.css'])await page.addStyleTag({path});
  await page.addScriptTag({path:'approval-sheet-v486.js'});
  await page.evaluate(total=>{
   const at='2026-12-17T17:04:00Z',authentication='passkey';
   const siteSigns=['author','chief','safety'].map((stage,i)=>({stage,id:stage,name:['검수자A','검수자B','검수자C'][i],at,authentication,version:6+i}));
   const roster=['상무','상무','전무','부사장','사장'].slice(8-total).map((position,i)=>({position,id:'u'+i,name:'예시'+(i+1)}));
   const executiveApproval={state:'approved',roster,finalApproverId:roster.at(-1).id,signatures:roster.map(u=>({...u,at,authentication,decision:'approve'}))};
   const readers=roster.slice(0,4).map(u=>({...u,position:'차장',first_viewed_at:at}));
   const panel=document.querySelector('[data-executive-record]');
   const render=(item)=>panel.innerHTML=ENLApprovalSheet.render(item,[],readers);
   render({status:'closed',corrective:{status:'approved',submittedAt:at,reviewedAt:at},executiveApproval:{...executiveApproval,signatures:executiveApproval.signatures.map(({authentication,...s})=>s)}});
   if(panel.querySelector('[data-passkey-mark]'))throw Error('legacy record tagged');
   render({status:'approved',_syncVersion:7,corrective:{status:'submitted'},officialRecord:{signRequest:{version:5},siteSigns:[siteSigns[0]]}});
   if(panel.querySelector('[data-passkey-mark]'))throw Error('stale sign visible');
   const ink={};
   [...siteSigns,...executiveApproval.signatures].forEach((s,n)=>{
    if(n%2===0)s.authentication='password';s.inkRef=(n+1).toString().repeat(64);
    ink[s.inkRef]=[[90,300,225,70+n*14,344,342,469,50,587,300,780,90+n*20],[70,365,840,314]];
   });
   const incident={id:'qa-ink',status:'closed',_syncVersion:19,corrective:{status:'approved'},officialRecord:{siteSigns},executiveApproval};
   window.qaInk=ink;window.qaReads=readers;window.data={incidents:[incident]};
   window.currentUser=()=>({role:'manager',id:'qa-viewer'});
   window.enlIncidentReaderList=async()=>readers;
   window.enlIncidentApi=async b=>{
    if(b.incidentId!==incident.id||!['incident_ink','final_document'].includes(b.action))throw Error('unexpected call');
    return {incident,ink:window.failInk?{}:ink,archived:true,documentNumber:'QA'};
   };
   window.enlCumulativeReportHtml=()=>'<p>가상 출력 검수</p>';
   panel.parentElement.innerHTML='<div id="modalRoot"><div class="modal" data-incident-view="qa-ink"></div></div>';

  },total);
  page.setDefaultTimeout(6000);
  await page.addScriptTag({path:'management-approval-v448.js'});
  await page.waitForFunction(n=>document.querySelectorAll('[data-ink-ref] img').length===n,total);
  assert.equal(await page.evaluate(()=>new Set([...document.images].map(x=>x.src)).size),total);
  const toggle=page.locator('.enl-approval486-toggle'),decision=page.locator('.enl-approval486-decisions');
  const mobile=width<700;
  assert.equal(await toggle.isVisible(),mobile);
  assert.equal(await decision.isVisible(),!mobile);
  if(mobile){
   await toggle.click();assert.ok(await decision.isVisible());
   assert.equal(await toggle.getAttribute('aria-expanded'),'true');
   assert.equal(await decision.locator('img:visible').count(),total-3);
   await toggle.click();assert.equal(await decision.isVisible(),false);
  }
  const heights=await page.evaluate(total=>{
   const root=document.querySelector('[data-executive-record]');
   const copy=root.cloneNode(false);root.after(copy);
   const original=data.incidents[0],list=original.officialRecord.siteSigns;
   const ink=window.qaInk;
   const result=[];
   // Only the new seven-person line can be requested now. Check older records from their saved request onward.
   for(let n=total===7?-1:0;n<=total;n++){
    const i=structuredClone(original);
    if(n<total)i.status='approved';
    i._syncVersion=5+Math.max(n,0);
    i.officialRecord.siteSigns.length=Math.max(0,Math.min(n,3));
    if(n>=0)i.officialRecord.signRequest={version:5,author:'site:1',chief:'site:2',names:{author:'검수자A',chief:'검수자B',safety:'검수자C'},roster:i.executiveApproval.roster};
    if(n<3){i.corrective.status='submitted';delete i.executiveApproval}
    else{i.executiveApproval.signatures.length=n-3;if(n<total)i.executiveApproval.state='pending'}
    copy.innerHTML=ENLApprovalSheet.render(i,[],window.qaReads)+'<div id="qa-start">본문</div>';
    const group=copy.querySelector('[data-approval-group=origin]');
    if(n===-1&&group.textContent.includes('검수자'))throw Error('person before request');
    if(n>=0&&!list.every(m=>group.textContent.includes(m.name)))throw Error('missing assigned person');
    if(n===0&&!group.textContent.includes('서명 대기'))throw Error('missing status');
    const panel=copy.querySelector('.enl-approval486-decisions');
    const button=document.querySelector('.enl-approval486-toggle').cloneNode(true);
    panel.before(button);
    const position=()=>Math.round(copy.querySelector('#qa-start').getBoundingClientRect().top-copy.getBoundingClientRect().top);
    const closed=position();
    button.setAttribute('aria-expanded','true');
    const expanded=position();
    ENLApprovalSheet.fillInk(copy,ink);
    if(expanded!==position())throw Error('image reflow');
    result.push([closed,expanded]);
   }
   copy.remove();return result;
  },total);
  assert.ok(heights.every(([a,b])=>a===heights[0][0]&&b===heights[0][1]),JSON.stringify(heights));
  console.log('Stable body position',width,heights[0]);
  const prep=page.locator('[data-approval-group=origin] td').last();
  assert.equal(await page.locator('[data-passkey-mark]').count(),Math.floor(total/2));
  assert.equal(await page.locator('[data-reader-person][data-passkey-mark],[data-reader-person][data-password-mark]').count(),0);
  assert.ok((await prep.boundingBox()).height>=96);
  assert.match(await prep.textContent(),/검수자C.*2026.12.18 02:04/);
  assert.equal(await prep.locator('[aria-label="전자서명 완료"]').count(),1);
  assert.equal(await prep.locator('.enl-approval486-status').count(),0);
  const fits=()=>page.evaluate(()=>[...document.querySelectorAll('.enl-approval486,.enl-approval486-line,table,td,th,time,.enl-approval486-status,.enl-approval486-name')].every(x=>x.scrollWidth<=x.clientWidth+1));
  assert.ok(await fits(),'screen overflow '+width);
  if(process.env.SAVE_QA)await page.screenshot({path:'sheet-'+width+'.png',fullPage:true});
  if(width===1440||width===390){
   const openPrint=async()=>{
    const popup=page.waitForEvent('popup');
    await page.locator('[data-final-pdf]').click();
    const win=await popup;win.setDefaultTimeout(4500);return win;
   };
   assert.equal(await page.locator('[data-password-mark]').count(),4);
   const win=await openPrint();
   await win.waitForSelector('#print:enabled');
   assert.equal(await win.locator('[data-ink-ref] img').count(),total);
   assert.equal(await win.locator('[data-reader-person] img').count(),0);
   await win.emulateMedia({media:'print'});
   assert.equal(await win.locator('.enl-approval486-toggle').count(),0);
   assert.equal(await win.locator('[data-ink-ref] img:visible').count(),total);
   assert.ok(await win.evaluate(()=>[...document.querySelectorAll('td,th,time')].every(x=>x.scrollWidth<=x.clientWidth+1)),'print overflow');
   const bytes=await win.pdf({format:'A4',...(process.env.SAVE_QA?{path:'proof.pdf'}:{})});
   assert.ok(bytes.toString('latin1').match(/\/Subtype\s*\/Image/g)?.length>=total);
   await win.close();
   await page.evaluate(()=>window.failInk=true);
   const missing=await openPrint();
   await missing.getByText(/인쇄를 보류/).waitFor();
   assert.equal(await missing.locator('#print').count(),0);
   await missing.close();
  }
  await page.close();console.log('PASS',width,total);
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
