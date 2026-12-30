'use strict';
// Browser-only regression. No production login, contacts or network requests.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const origin='https://safety.enlife.co.kr',token='12345678-1234-4234-8234-123456789012';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const width of [320,390,820,1440])for(const role of ['safety','executive','field']){
  const p=await browser.newPage({viewport:{width,height:844},hasTouch:width<800,serviceWorkers:'block'}),errors=[];
  p.setDefaultTimeout(5300);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
  await p.route('**/*',r=>{
   const u=new URL(r.request().url()),path=u.pathname.slice(1)||'index.html';
   if(u.origin!==origin||!fs.existsSync(path)||!fs.statSync(path).isFile())return r.abort();
   if(path==='stable412.html')return r.fulfill({contentType:'text/html',body:fs.readFileSync(path,'utf8').replace('<head>','<head><script src="tests/integrated-home-fixture.js"></script>')});
   if(path==='tests/integrated-home-fixture.js'){
    const src=fs.readFileSync(path,'utf8').replace("new URLSearchParams(location.search).get('role')",JSON.stringify(role)).replace('sessionStorage.clear();',"localStorage.setItem('enl_safety_view_refresh_v412','platform');").replaceAll("['incident','history'","['approvals','incident','history'").replace('let status=200;',`let status=200;
      if(!records.length)records=Array.from({length:16},(_,i)=>({
       kind:i<8?'notice':'news',title:'게시글 '+(i+1),id:String(i),pinned:i===0,
       created_at:new Date(Date.UTC(2026,11,i+1)).toISOString()
      }));
      const items=window.__pending??=[1,2].map(i=>({title:'검수 사업장 '+i+' · 사고보고서',at:'2026-12-22',module:'incident',target:{incident:'item-'+i}}));
      if(b.action==='inbox_count')out={ok:true,count:role==='safety'?Math.max(9,items.length):items.length}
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
      if(b.action==='inbox_list'&&window.__failList){status=503;out={ok:false,message:'unavailable'}}
      else if(b.action==='inbox_list'){if(b.link)window.__link=b.link;out={ok:true,items}}
    `).replace("if(b.action==='platform_hub')out={ok:true,","if(b.action==='platform_hub')out={ok:true,feed:records.filter(x=>x.kind==='news'),");
    return r.fulfill({contentType:'application/javascript',body:src});
   }
   return r.fulfill({path});
  });
  try{
   await p.goto(origin+(role==='executive'?'/?sign=inbox_'+token:'/index.html'));
   await p.locator('#userChip').waitFor();
   const home=p.locator('.home-inbox'),rows=home.locator('.home-inbox-list button');
   if(role!=='executive'){
    await rows.first().waitFor();
    assert.equal(await rows.count(),2);
    assert.match(await home.locator('h2').innerText(),/2건/);
    assert.ok(await home.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().top<document.querySelector('.home-agenda').getBoundingClientRect().top));
    const grid=p.locator('.month-grid');
    assert.deepEqual(await grid.locator('span').allTextContents(),[...'월화수목금']);
    assert.ok(await grid.evaluate(e=>[...e.children].every((b,i)=>!b.dataset.date||new Date(b.dataset.date).getUTCDay()===i%5+1)));
    for(const [tab,max] of [['all',16],['notice',8],['news',16]]){
     await p.locator('[data-news='+tab+']').click();
     assert.deepEqual(await p.locator('.home-story strong').allTextContents(),Array.from({length:5},(_,i)=>'게시글 '+(max-i)));
    }
   }
   if(role==='safety'){
    assert.equal(await p.locator('.hub-home-content [data-hub=recent],.hub-hero,.hub-support [data-service=approvals]').count(),0);
    await p.locator('.month-grid [data-date]').first().waitFor();
    if(process.env.QA_INBOX)await p.screenshot({path:'/tmp/r287/home'+width+'.png',fullPage:true});
    const all=home.locator('[data-all-approvals]');
    await all.locator('b').getByText('9건',{exact:true}).waitFor();
    await p.evaluate(()=>{window.__pending=[];document.dispatchEvent(new Event('visibilitychange'))});
    await home.getByText('현재 결재할 문서가 없습니다.').waitFor();
    assert.equal(await home.locator('h2 span').innerText(),'0건');
    const layout=await p.locator('.hub-home-content').evaluate(root=>{
     const cards=[...root.querySelectorAll('.hub-panel')];
     const style=el=>{const c=getComputedStyle(el);return [c.backgroundColor,c.borderRadius,c.padding,c.borderColor,getComputedStyle(el.querySelector('h2')).fontSize]};
     return {styles:cards.map(style),bottoms:cards.slice(1).map(el=>el.getBoundingClientRect().bottom),
       gaps:[root,root.querySelector('.home-agenda')].map(el=>getComputedStyle(el).gap)};
    });
    assert.equal(layout.styles.length,4);
    for(const style of layout.styles)assert.deepEqual(style,layout.styles[0]);
    assert.equal(layout.gaps[0],layout.gaps[1]);
    if(width>1150)assert.ok(Math.max(...layout.bottoms)-Math.min(...layout.bottoms)<1);
    assert.equal(await rows.count(),0);
    assert.match(await all.innerText(),/9건/);
    assert.ok(await home.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    if(process.env.QA_INBOX)await p.screenshot({path:'/tmp/r287/empty'+width+'.png',fullPage:true});
    // Inbox length must not move the calendar. Check all pages, including the partial last page.
    const top=()=>p.locator('.home-agenda').evaluate(el=>el.getBoundingClientRect().top+scrollY);
    const baseline=await top(),prev=home.locator('[data-inbox-page="-1"]'),next=home.locator('[data-inbox-page="1"]');
    for(const n of [1,10,13]){
     await p.evaluate(n=>{
      window.__pending=Array.from({length:n},(_,i)=>({module:['incident','risk','policy'][i%3],title:'검수 사업장 '+(i+1)+' · 안전보건관리 문서 결재 요청',at:'2026-12-28',target:{incident:'item-'+i}}));
      document.dispatchEvent(new Event('visibilitychange'));
     },n);
     await home.locator('h2 span').getByText(n+'건',{exact:true}).waitFor();
     assert.ok(Math.abs(await top()-baseline)<1,'stable agenda position at '+n);
     if(n===1){assert.ok(await next.isHidden());continue}
     if(process.env.QA_INBOX&&n===13)await p.screenshot({path:'/tmp/r287/many'+width+'.png',fullPage:true});
     const size=width>=1151?3:width>=760?2:1;
     const seen=await home.evaluate(el=>{
      const cards=[...el.querySelectorAll('.home-inbox-list button')],seen=[],next=el.querySelector('[data-inbox-page="1"]');
      for(let i=0;i<cards.length;i++){
       const visible=cards.filter(b=>b.getBoundingClientRect().width>0);
       seen.push(visible.map(b=>cards.indexOf(b)));
       if(next.disabled)break;
       next.click();
      }
      return seen;
     });
     assert.equal(seen[0].length,size);
     assert.deepEqual(seen.flat(),Array.from({length:n},(_,i)=>i));
     assert.ok(await next.isDisabled());
     await prev.click();assert.ok(await next.isEnabled());
     assert.ok(Math.abs(await top()-baseline)<1);
    }
    await p.evaluate(()=>{window.__failList=true;document.dispatchEvent(new Event('visibilitychange'))});
    await home.getByText('내 결재 목록을 불러오지 못했습니다.').waitFor();
    assert.ok(await home.locator('h2 span').isHidden());
    await p.evaluate(()=>{window.__failList=false;delete window.__pending});
    await home.getByText('다시 조회').click();
    await rows.first().waitFor();
    await all.click();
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
    if(role==='field'){
     // Another session processed the first document. Do not sign the new first row.
     await p.evaluate(()=>window.__pending.shift());
     await rows.first().click();
     await box.getByText(/결재 상태가 변경/).waitFor();
     assert.equal(await p.locator('dialog.enl-sign-box[open]').count(),0);
     await p.locator('[data-worktab=home]').click();
     await rows.first().waitFor();assert.equal(await rows.count(),1);
     await rows.first().click();
     await p.locator('dialog.enl-sign-box[open] [name=pw]').waitFor();
     assert.deepEqual(errors,[]);console.log('PASS',width,role);continue;
    }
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
    await p.evaluate(()=>window.__fixtureCalls.length=0);
    await p.locator('[data-worktab=home]').click();
    await p.waitForFunction(()=>window.__fixtureCalls.includes('inbox_list'));
    await home.getByText('현재 결재할 문서가 없습니다.').waitFor();
    assert.equal(await home.locator('h2 span').innerText(),'0건');
    assert.equal(await home.locator('[data-all-approvals]').count(),0);
    await home.locator('[data-mine]').click();
    await box.getByText(/현재 결재할 문서가 없습니다/).waitFor();
   }
   assert.deepEqual(errors,[]);console.log('PASS',width,role);
  }catch(e){console.error(errors,(await p.locator('body').innerText()).slice(-355));throw e}finally{await p.close()}
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
