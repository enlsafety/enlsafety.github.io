'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const origin='https://safety.enlife.co.kr';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const [width,role,position,n,substitute] of [[390,'field','서무',0,false],[320,'field','현장소장',0,true],[820,'field','현장소장',1,false],[1440,'safety','안전관리자',2,false],[390,'safety','안전관리자',0,false],[390,'field','파트장',0,false]]){
  const p=await b.newPage({viewport:{width,height:850},serviceWorkers:'block'}),errors=[];
  p.setDefaultTimeout(5000);p.on('pageerror',e=>errors.push(e.message));
  p.on('dialog',d=>d.accept());
  await p.route('**/*',r=>{
   const u=new URL(r.request().url()),file=u.pathname.slice(1);
   if(u.origin!==origin||!file||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.abort();
   if(file==='stable412.html')return r.fulfill({contentType:'text/html',body:fs.readFileSync(file,'utf8').replace('<head>','<head><script src="tests/integrated-home-fixture.js"></script>')});
   return r.fulfill({path:file});
  });
  try{
   await p.goto(origin+'/stable412.html?'+new URLSearchParams({role,position}));
   await p.waitForSelector('#userChip');await p.waitForTimeout(500);
   await p.evaluate(()=>document.querySelector('.app-shell')?.enlWorkspaceFrame?.activateWorkTab('home'));
   await p.evaluate(({n,substitute,position})=>{
    const i={id:'local-proof',status:'approved',approvedAt:'2026-12-17',siteId:'qa-site',category:'property',occurredAt:'2026-10-10',reportDetails:{incidentHow:'격리 검수'},_syncVersion:5+n,
      corrective:{status:'submitted',planDetail:'구역 분리',planAt:'2026-12-11',actionDetail:'조치 완료',actionDate:'2026-12-12',actionCompletedDate:'2026-12-13',submittedAt:'2026-12-13',actionOwner:'담당',afterPhotos:[]},
      officialRecord:{signRequest:{version:5,author:substitute?'c':'a',chief:'c',names:{author:substitute?'검수 소장':'검수 서무',chief:'검수 소장',safety:'검수 안전'}},siteSigns:[{stage:'author',name:'검수 서무',version:6,at:'2026-12-14'},{stage:'chief',name:'검수 소장',version:7,at:'2026-12-15'}].slice(0,n)}};
    data.incidents.unshift(i);window.__signCalls=[];const stage=['author','chief','safety'][n];
    const route={stage,substitute,canSign:position===[substitute?'현장소장':'서무','현장소장','안전관리자'][n],ready:true,hasChief:true};
    const orig=enlIncidentApi;
    window.enlIncidentApi=async body=>{
     if(body.action==='closing_inbox')return {ids:route.canSign?[i.id]:[]};
     if(body.action==='closing_status')return {route};
     if(body.action!=='closing_sign')return orig(body);
     window.__signCalls.push(body);return {incident:{...i,_syncVersion:i._syncVersion+1}};
    };
    window.enlPasskeys.sign=async (u,doc)=>{window.__doc=doc;return 'fixture-only'};
    window.dispatchEvent(new Event('enl-incidents-pulled'));
    if(!route.canSign)window.openUnifiedCorrectiveModal(i.id,currentUser());
   },{n,substitute,position});
   if(position!=='파트장'&&(role!=='safety'||n===2))await p.locator('[data-list=approvals] button').filter({hasText:'조치결과'}).first().click();
   const panel=p.locator('[data-executive-record]');await panel.waitFor();
   await p.waitForFunction(()=>document.querySelector('.closing-stage')?.innerText.includes('·'));
   const group=panel.locator('[data-approval-group=origin]');
   assert.deepEqual(await group.locator('th').allTextContents(),['작성','확인','검토']);
   assert.equal(await group.locator('.done').count(),n);
   assert.deepEqual(await group.locator('.enl-approval486-name').allTextContents(),[substitute?'검수 소장':'검수 서무','검수 소장','검수 안전']);
   assert.equal(await group.locator('.enl-approval486-duty').first().textContent(),substitute?'소장 대행':'서무');
   assert.ok(await panel.evaluate(v=>v.scrollWidth<=v.clientWidth+2));
   const btn=p.locator('#prev429Approve:enabled,[data-closing-sign]');
   if(process.env.SAVE_QA)await panel.screenshot({path:'../'+position+width+'.png'});
   if(position==='파트장'||role==='safety'&&n!==2)assert.equal(await btn.count(),0);
   else{
    if(role==='safety')await p.fill('#prev429Review','검토 완료');
    await btn.click();await p.waitForFunction(()=>window.__signCalls.length===1);
    const [call,doc]=await p.evaluate(()=>[__signCalls[0],__doc]);assert.equal(doc.stage,['author','chief','safety'][n]);
    assert.equal(call.stage,doc.stage);assert.equal(call.passkeyTicket,'fixture-only');assert.equal(doc.note,role==='safety'?'검토 완료':'');
   }
   assert.deepEqual(errors,[]);console.log('PASS',width,position,n);
  }catch(e){console.error(errors,(await p.locator('body').innerText()).slice(-390));throw e}finally{await p.close()}
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
