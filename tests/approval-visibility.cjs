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
   render({status:'closed',corrective:{status:'approved'},officialRecord:{siteSigns},executiveApproval});
  });
  const prep=page.locator('[data-approval-group=origin] td').last();
  assert.equal(await page.locator('[data-passkey-mark]').count(),8);
  assert.equal(await page.locator('[data-reader-person][data-passkey-mark]').count(),0);
  assert.ok((await prep.boundingBox()).height>=96);
  assert.match(await prep.textContent(),/검수자C.*전자서명 완료.*2026.12.18 02:04/);
  const fits=()=>page.evaluate(()=>[...document.querySelectorAll('.enl-approval486,.enl-approval486-line,table,td,th,time,.enl-approval486-status,.enl-approval486-name')].every(x=>x.scrollWidth<=x.clientWidth+1));
  assert.ok(await fits(),'screen overflow '+width);
  if(process.env.SAVE_QA)await page.screenshot({path:'sheet-'+width+'.png',fullPage:true});
  if(width===1440){
   // The standalone PDF window contains just the shared sheet CSS and report base styles.
   await page.evaluate(()=>{const sheet=document.querySelector('.enl-approval486');document.body.replaceChildren(sheet);document.documentElement.className='';document.querySelectorAll('style:not(#enlApprovalSheet486Css)').forEach(s=>s.remove())});
   await page.addStyleTag({content:'@page{size:A4;margin:14mm}*{box-sizing:border-box}body{margin:0;font:14px/1.6 Arial,sans-serif}table{width:100%;border-collapse:collapse}th,td{border:1px solid #b8c8d5;padding:8px;text-align:left}'});
   await page.emulateMedia({media:'print'});
   if(process.env.SAVE_QA)await page.pdf({path:'proof.pdf',format:'A4',margin:{left:'14mm',right:'14mm',top:'14mm',bottom:'14mm'}});
   assert.ok(await fits(),'print overflow');
  }
  await page.close();console.log('PASS',width);
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
