'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const origin='https://safety.enlife.co.kr';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const width of [320,390,820,1440]){
  const role='safety',position='안전관리자';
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
   await p.addInitScript(()=>{
    const init=setInterval(()=>{
    if(!window.enlIncidentApi||!document.querySelector('#userChip'))return;clearInterval(init);
    const substitute=false,n=0;
    const i={id:'local-proof',status:'approved',approvedAt:'2026-12-17',siteId:'qa-site',category:'property',occurredAt:'2026-10-10',reportDetails:{incidentHow:'격리 검수'},_syncVersion:5+n,
      corrective:{status:'submitted',planDetail:'구역 분리',planAt:'2026-12-11',actionDetail:'조치 완료',actionDate:'2026-12-12',actionCompletedDate:'2026-12-13',submittedAt:'2026-12-13',actionOwner:'담당',afterPhotos:[]},
      officialRecord:{signRequest:{version:5,author:substitute?'c':'a',chief:'c'},siteSigns:[{stage:'author',name:'검수 서무',version:6,at:'2026-12-14'},{stage:'chief',name:'검수 소장',version:7,at:'2026-12-15'}].slice(0,n)}};

    delete i.officialRecord.signRequest;
    data.incidents.unshift(i);
    const orig=window.enlIncidentApi;window.__calls=[];window.enlIncidentPullNow=async()=>true;
    let saved=false;
    window.enlIncidentApi=async body=>{
     if(body.action==='talk_open'){
      if(!data.incidents.some(x=>x.id===i.id))data.incidents.unshift(i);
      if(body.token!=='12345678-1234-1234-1234-123456789012')throw Error('token');
      window.__open=true;return {id:i.id};
     }
     if(body.action==='closing_status')return {route:{stage:'start',ready:true,hasChief:true,waiting:true}};
     if(body.action==='talk_preview')return {stamp:'qa',clerks:[],targets:['author','chief','safety','executive','executive','executive','executive','president'].map((stage,n)=>({stage,key:'hq:'+n,valid:saved||n!==4,suffix:'0001',name:'검수용'+n,position:'검수자'}))};
     if(body.action==='talk_contact'){saved=body.key==='hq:4'&&body.confirm;return {ok:true}}
     if(body.action==='talk_start'){__calls.push(body);throw Error('no live action')}
     return orig(body);
    };
    },20);
   });
   await p.goto(origin+'/index.html?sign=inc_12345678-1234-1234-1234-123456789012');
   await p.waitForURL('**/stable412.html?*');
   await p.waitForSelector('#userChip');
   await p.locator('[data-talk-preview]').click();
   assert.equal(await p.evaluate(()=>window.__open),true);
   assert.equal(await p.locator('[data-talk-start]').count(),0);
   await p.fill('.talk-panel input','010-0000-0001');
   await p.click('[data-contact]');
   await p.waitForSelector('[data-talk-start]');
   assert.equal(await p.locator('.talk-person').count(),8);
   assert.equal(await p.evaluate(()=>__calls.length),0);
   assert.ok(await p.locator('.talk-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await p.fill('#prev429Review','검수용');
   await p.click('[data-talk-start]');
   const req=await p.evaluate(()=>__calls[0]);
   assert.ok(req.confirmPaid&&req.confirmApproval&&req.note==='검수용'&&req.count===8);
   assert.deepEqual(errors,[]);console.log('PASS',width,position);
  }catch(e){console.log(p.url(),await p.evaluate(()=>[window.__open,data.incidents.map(i=>i.id),sessionStorage.getItem('enl.incident.sign'),document.querySelector('#modalRoot')?.innerText?.slice(0,80)]));console.error(errors,(await p.locator('body').innerText()).slice(-390));throw e}finally{await p.close()}
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
