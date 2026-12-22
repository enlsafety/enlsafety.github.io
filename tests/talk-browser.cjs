'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const origin='https://safety.enlife.co.kr';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const width of [320,390,820,1440]){
  const role='safety',position='안전관리자';
  const p=await b.newPage({viewport:{width,height:width===320?540:850},deviceScaleFactor:width===390?2:1,hasTouch:width<820,serviceWorkers:'block'}),errors=[];
  p.setDefaultTimeout(5000);p.on('pageerror',e=>errors.push(e.message));
  p.on('dialog',d=>d.accept());
  await p.route('**/*',r=>{
   const u=new URL(r.request().url()),file=u.pathname.slice(1);
   if(u.origin!==origin||!file||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.abort();
   if(file==='stable412.html')return r.fulfill({contentType:'text/html',body:fs.readFileSync(file,'utf8').replace('<head>','<head><script src="tests/integrated-home-fixture.js"></script>')});
   return r.fulfill({path:file});
  });
  try{
   await p.addInitScript(()=>{
    const init=setInterval(()=>{
    if(!window.enlIncidentApi||!document.querySelector('#userChip'))return;clearInterval(init);
    const substitute=false,n=0;
    const i={id:'local-proof',status:'approved',approvedAt:'2026-12-17',siteId:'qa-site',category:'property',occurredAt:'2026-10-10',reportDetails:{incidentHow:'격리 검수'},_syncVersion:5+n,
      corrective:{status:'submitted',planDetail:'구역 분리',planAt:'2026-12-11',actionDetail:'조치 완료',actionDate:'2026-12-12',actionCompletedDate:'2026-12-13',submittedAt:'2026-12-13',actionOwner:'담당',afterPhotos:[]},
      officialRecord:{signRequest:{version:5,author:substitute?'c':'a',chief:'c'},siteSigns:[{stage:'author',name:'검수 서무',version:6,at:'2026-12-14'},{stage:'chief',name:'검수 소장',version:7,at:'2026-12-15'}].slice(0,n)}};

    delete i.officialRecord.signRequest;
    window.__qaIncident=i;data.incidents.unshift(i);
    const orig=window.enlIncidentApi;window.__calls=[];window.enlIncidentPullNow=async()=>true;
    let saved=false;
    if(!siteById(i.siteId))data.sites.push({id:i.siteId,name:'검수 골프장'});
    window.enlIncidentApi=async body=>{
     if(body.action==='closing_status')return {route:{stage:'start',ready:true,hasChief:true,waiting:!window.__accepted}};
     if(body.action==='talk_preview'){
      const clerks=window.__multi?[{key:'site:1',name:'검수서무'},{key:'site:2',name:'신규서무'}]:[];
      const stages=[...(window.__both?['both']:['author','chief']),'safety','executive','executive','executive','executive','president'];
      const names={author:body.clerk==='site:2'?'신규서무':'검수서무',chief:'검수소장',both:'검수소장',safety:'검수담당',executive:'검수임원',president:'검수사장'};
      const positions={author:'서무',chief:'현장소장',both:'현장소장',safety:'과장',executive:'상무',president:'사장'};
      return {stamp:'qa',clerks,duplicate:!!window.__duplicate,targets:stages.map((stage,n)=>({stage,key:stage==='author'?body.clerk||'site:1':'hq:'+n,valid:saved||n!==4,suffix:'0001',name:names[stage],position:positions[stage]}))};
     }
     if(body.action==='talk_contact'){saved=body.key==='hq:4'&&body.confirm;return {ok:true}}
     if(body.action==='talk_start'){
      __calls.push(body);
      if(!window.__success)throw Error('mock request failed');
      return {incident:{...i,_syncVersion:6,officialRecord:{siteSigns:[],signRequest:{version:6,cycle:'mock-only',author:'site:1',chief:'site:2'}}}};
     }
     if(body.action==='talk_log')return {jobs:[
      {id:'qa-one',stage:'executive',recipient:'검수임원',state:'accepted',receipt_code:'4000',pending:true,viewed_at:'2026-12-20',canRemind:!window.__reminder,reminder:window.__reminder?'accepted':null},
      {stage:'president',recipient:'검수사장',state:'waiting'}]};
     if(body.action==='talk_remind'){window.__reminder=body;window.__count=(window.__count||0)+1;return {ok:true,queued:true}}
     return orig(body);
    };
    },20);
   });
   await p.goto(origin+'/index.html');
   await p.waitForURL('**/stable412.html?*');
   await p.waitForSelector('#userChip');
   const open=p.locator('#prev429Approve:enabled'),dialog=p.locator('.enl-talk-confirm[open]');
   const cancel=async()=>{await dialog.locator('[data-talk-cancel]').click();await dialog.waitFor({state:'hidden'})};
   await p.waitForFunction(()=>window.__calls&&currentUser()?.role==='safety');
   await p.waitForTimeout(450);
   await p.evaluate(()=>{if(!data.incidents.some(i=>i.id==='local-proof'))data.incidents.unshift(__qaIncident);window.openUnifiedCorrectiveModal('local-proof',currentUser())});
   await open.waitFor();
   assert.equal(await p.locator('[data-talk-preview], [data-executive-record] .talk-panel').count(),0);
   assert.equal(await open.textContent(),'조치 승인 및 서명 요청');
   await p.fill('#prev429Review','검수용');
   await open.scrollIntoViewIfNeeded();
   assert.ok(await open.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=14&&el.scrollWidth<=el.clientWidth+1));
   if(process.env.SAVE_TALK)await p.locator('#prev429ReviewForm').screenshot({path:'/tmp/enl250/review-'+width+'.png'});
   await open.click();
   await dialog.locator('[data-contact]').waitFor();
   assert.equal(await p.locator('[data-talk-start]').count(),0);
   await dialog.locator('input').fill('010-0000-0001');
   await dialog.locator('[data-contact]').click();
   await dialog.locator('[data-talk-start]').waitFor();
   assert.equal(await dialog.locator('.talk-person').count(),8);
   assert.equal(await dialog.locator('.talk-person:visible').count(),3);
   assert.doesNotMatch(await dialog.textContent(),/끝자리|0001|010-/);
   assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.querySelector('.talk-body').scrollWidth<=el.querySelector('.talk-body').clientWidth+1));
   if(process.env.SAVE_TALK)await dialog.screenshot({path:'/tmp/enl250/dialog-'+width+'.png'});
   assert.match(await dialog.textContent(),/경영진 4명 전원 승인 후 사장 최종결재/);
   await dialog.locator('summary').click();
   assert.equal(await dialog.locator('.talk-person:visible').count(),8);
   await cancel();
   assert.equal(await p.inputValue('#prev429Review'),'검수용');
   await p.evaluate(()=>window.__duplicate=true);
   await open.click();
   await dialog.getByText(/중복된/).waitFor();
   assert.equal(await p.locator('[data-talk-start]').count(),0);
   await cancel();
   await p.evaluate(()=>{window.__duplicate=false;window.__both=true});
   await open.click();
   await dialog.getByText('작성·확인',{exact:true}).waitFor();
   assert.equal(await dialog.locator('.talk-person:visible').count(),2);
   await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
   await p.evaluate(()=>{window.__both=false;window.__multi=true});
   await open.click();
   await dialog.locator('select').selectOption('site:2');
   await dialog.getByText('신규서무 서무',{exact:true}).waitFor();
   assert.equal(await p.evaluate(()=>__calls.length),0);
   await dialog.locator('[data-talk-start]').evaluate(el=>{el.click();el.click()});
   await dialog.getByText(/발송 결과를 확인하지/).waitFor();
   assert.equal(await p.evaluate(()=>__calls.length),1);
   const req=await p.evaluate(()=>__calls[0]);
   assert.ok(req.confirmPaid&&req.confirmApproval&&req.note==='검수용'&&req.count===8&&req.clerk==='site:2');
   await cancel();
   await p.evaluate(()=>{
    window.__success=true;
    window.enlAcceptSavedIncident=value=>{window.__accepted=value.id;Object.assign(data.incidents.find(i=>i.id===value.id),value)};
   });
   await open.click();
   await dialog.locator('[data-talk-start]').click();
   await p.locator('[data-executive-record] .talk-panel summary').waitFor();
   const panel=p.locator('[data-executive-record] .talk-panel');
   await panel.locator('summary').click();
   const remind=panel.getByText('서명 재안내',{exact:true});
   await remind.waitFor();
   assert.equal(await remind.count(),1);
   assert.match(await panel.textContent(),/발송 완료 · 서명 대기.*보고서 최초 조회.*순서 대기/);
   assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await remind.evaluate(el=>{el.click();el.click()});
   await panel.getByText(/재안내 · 솔라피 접수/).waitFor();
   assert.equal(await remind.count(),0);
   assert.deepEqual(await p.evaluate(()=>[__count,__reminder.job,__reminder.recipient,__reminder.confirmPaid,__reminder.count]),[1,'qa-one','검수임원',true,1]);
   assert.equal(await p.locator('#prev429Approve:visible').count(),0);
   assert.equal(await p.evaluate(()=>window.__accepted),'local-proof');
   assert.equal(await p.evaluate(()=>__calls.length),2);
   assert.equal(await p.locator('.enl-talk-confirm[open]').count(),0);
   assert.deepEqual(errors,[]);console.log('PASS',width,position);
  }catch(e){console.log(p.url(),await p.evaluate(()=>[window.__open,data.incidents.map(i=>i.id),sessionStorage.getItem('enl.incident.sign'),document.querySelector('#modalRoot')?.innerText?.slice(0,80)]));console.error(errors,(await p.locator('body').innerText()).slice(-390));throw e}finally{await p.close()}
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
