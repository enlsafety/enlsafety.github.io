'use strict';
// Browser-only regression. No production login, contacts or network requests.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const origin='https://safety.enlife.co.kr',token='12345678-1234-4234-8234-123456789012';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const width of [320,390,820,1440])for(const role of ['safety','executive']){
  const p=await browser.newPage({viewport:{width,height:844},hasTouch:width<800,serviceWorkers:'block'}),errors=[];
  p.setDefaultTimeout(5300);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
  await p.route('**/*',r=>{
   const u=new URL(r.request().url()),path=u.pathname.slice(1)||'index.html';
   if(u.origin!==origin||!fs.existsSync(path)||!fs.statSync(path).isFile())return r.abort();
   if(path==='stable412.html')return r.fulfill({contentType:'text/html',body:fs.readFileSync(path,'utf8').replace('<head>','<head><script src="tests/integrated-home-fixture.js"></script>')});
   if(path==='tests/integrated-home-fixture.js'){
    const src=fs.readFileSync(path,'utf8').replace("new URLSearchParams(location.search).get('role')",JSON.stringify(role)).replace('sessionStorage.clear();','').replaceAll("['incident','history'","['approvals','incident','history'").replace('let status=200;',`let status=200;
      const items=window.__pending??=[1,2].map(i=>({title:'검수 사업장 '+i+' · 사고보고서',at:'2026-12-22',module:'incident',target:{incident:'item-'+i}}));
      if(b.action==='inbox_count')out={ok:true,count:items.length}
      if(b.action==='inbox_overview')out={ok:true,rows:[{person:'a',name:'김검수',site:'본사',position:'전무',module:'incident',document:'id1',title:'첫째 문서'},{person:'b',name:'강검수',site:'본사',position:'상무',module:'incident',document:'id1',title:'첫째 문서'},{person:'b',name:'강검수',site:'본사',position:'상무',module:'risk',document:'id2',title:'둘째 문서'}]}
      if(b.action==='inbox_preview')out={ok:true,spec:{state:window.__approved?'approved':'inspecting',id:'TPtest286'},people:[{name:'검수자',position:'전무',site:'본사',valid:true,key:'hq:qa',stamp:'stamp',items,recent:!!window.__paid}]};
      if(b.action==='inbox_send'){window.__paid=(window.__paid||0)+1;window.__payload=b;out={ok:true,state:'accepted'}}
      if(b.action==='signature_access'&&b.hintOnly)out={ok:true,phoneInitial:false};
      else if(b.action==='signature_access'){
       if(!b.deviceSession||(!b.proof&&!b.inboxCheck))throw Error('missing authentication');
       if(b.verifyInbox)window.__checks=(window.__checks||0)+1;
       if(b.inboxCheck)window.__reuse=true;
       out={ok:true,stage:'executive',person:'검수자',position:'전무',site:'검수 사업장',document:{fields:[['사고 경위','검수 문서'],['조치 내용','개선 완료']],files:[]},grant:b.incidentId,termsId:'test',inboxCheck:b.verifyInbox?'isolated':undefined};
      }
      if(b.action==='signature_submit'){
       if(!b.confirm||!b.consent||!b.ink?.length)throw Error('missing consent or ink');
       window.__pending=items.filter(x=>x.target.incident!==b.grant);out={ok:true,finished:true};
      }
      if(b.action==='inbox_list'){if(b.link)window.__link=b.link;out={ok:true,items}}
    `);
    return r.fulfill({contentType:'application/javascript',body:src});
   }
   return r.fulfill({path});
  });
  try{
   await p.goto(origin+(role==='safety'?'/index.html':'/?sign=inbox_'+token));
   await p.locator('#userChip').waitFor();
   if(role==='safety'){
    await p.locator('[data-worktab=home]').click();
    assert.equal(await p.locator('.hub-home-content [data-hub=recent],.hub-hero,.hub-support [data-service=approvals]').count(),0);
    await p.locator('.month-grid [data-date]').first().waitFor();
    if(process.env.QA_INBOX)await p.screenshot({path:'/tmp/r287/home'+width+'.png',fullPage:true});
    const nav=p.locator('.hub-sidebar [data-hub="feature:approvals"]');
    if(await p.locator('.hub-mobile-menu').isVisible())await p.locator('.hub-mobile-menu').click();
    await nav.click();
    const groups=p.locator('.inbox-groups');
    await groups.getByText('결재자 2명 · 문서 2건').waitFor();
    assert.equal(await groups.locator('details').count(),2);
    if(process.env.QA_INBOX)await p.screenshot({path:'/tmp/r287/inbox'+width+'.png'});
    await p.locator('.inbox-view [data-view=document]').click();
    assert.match(await groups.locator('summary').first().innerText(),/2명/);
    await p.locator('[data-inbox-search]').fill('강검수');
    await groups.getByText('결재자 1명 · 문서 2건').waitFor();
    await p.locator('[data-inbox-notice]').click();
    const panel=p.locator('.inbox-dialog[open]');
    await panel.getByText(/검수 중/).waitFor();
    assert.ok(await panel.locator('article button').isDisabled());
    await panel.locator('summary').click();assert.equal(await panel.locator('li').count(),2);
    assert.ok(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    if(process.env.QA_INBOX)await p.screenshot({path:'/tmp/r287/admin'+width+'.png'});
    await p.evaluate(()=>window.__approved=true);
    await panel.getByText('새로고침').click();
    await panel.getByText('안내 발송').evaluate(e=>{e.click();e.click()});
    await panel.getByText(/솔라피 접수/).waitFor();
    assert.deepEqual(await p.evaluate(()=>[__paid,__payload.confirmPaid,__payload.documents,__payload.count]),[1,true,2,1]);
    await panel.getByRole('button',{name:'닫기'}).click();

    await p.locator('.inbox-tools [data-inbox-notice]').waitFor();
   }else{
    const box=p.locator('.inbox-personal'),docs=box.locator('.inbox-doc');
    await docs.first().waitFor();
    assert.equal(await p.evaluate(()=>window.__link),token);assert.equal(await docs.count(),2);
    assert.ok(!p.url().includes(token));assert.equal(await p.locator('[data-inbox-notice]').count(),0);
    assert.ok(await box.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    if(process.env.QA_INBOX)await p.screenshot({path:'/tmp/r287/user'+width+'.png'});
    for(let n=2;n>0;n--){
     await docs.first().click();
     const d=p.locator('dialog.enl-sign-box[open]');
     if(n===2){
      await d.locator('[name=pw]').fill('fixture-only');
      await d.locator('[name=keep]').check();
      await d.locator('form .sig-go').click();
     }
     await d.locator('.sig-action .sig-check input').check();
     await d.locator('.sig-canvas').evaluate(el=>{
      const r=el.getBoundingClientRect();
      for(const [i,type] of ['pointerdown','pointermove','pointermove','pointerup'].entries())
       el.dispatchEvent(new PointerEvent(type,{pointerId:12,isPrimary:true,button:0,pointerType:'touch',clientX:r.left+20+i*47,clientY:r.top+25+(i%2)*55}));
     });
     await d.locator('.sig-submit').click();await d.waitFor({state:'detached'});
     await box.getByText('검수 담당님의 결재 대기 목록 · '+(n-1)+'건').waitFor();
     assert.equal(await docs.count(),n-1);
    }
    assert.deepEqual(await p.evaluate(()=>[window.__checks,window.__reuse]),[1,true]);
    await box.getByText(/현재 결재할 문서가 없습니다/).waitFor();
    assert.equal(await docs.count(),0);
   }
   assert.deepEqual(errors,[]);console.log('PASS',width,role);
  }catch(e){console.error(errors,(await p.locator('body').innerText()).slice(-355));throw e}finally{await p.close()}
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
