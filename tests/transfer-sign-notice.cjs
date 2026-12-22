'use strict';
// Run with local assets, synthetic responses and network requests intercepted.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const origin='https://safety.enlife.co.kr';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const [width,stage,app,transfer] of [
   [320,'author',false,true],[390,'chief',true,true],[820,'safety',false,true],
   [1440,'executive',true,true],[390,'president',false,true],[390,'executive',false,false],
   [1024,'safety',true,undefined],[320,'chief',true,false],[720,'executive',false,true]
 ]){
  const p=await b.newPage({viewport:{width,height:width===720?320:width===320?568:820},hasTouch:width<1000,deviceScaleFactor:width<1000?2:1,serviceWorkers:'block'});
  p.setDefaultTimeout(3500);
  const errors=[],calls=[],exec=['executive','president'].includes(stage);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{
   const u=new URL(r.request().url()),path=u.pathname.slice(1);
   if(path==='app.html')return r.fulfill({contentType:'text/html',body:fs.readFileSync('incident-sign.html','utf8').replace('id="enl-sign"','id="mock"')});
   if(u.origin===origin&&/^(incident-sign\.(html|js|css)|signature-model.js|signature-choice\.(js|css)|approval-sheet-v486.js)$/.test(path))return r.fulfill({path});
   if(u.pathname!=='/functions/v1/enl-incident-sync-v411')return r.abort();
   const req=r.request().postDataJSON();calls.push(req.action);
   if(req.action==='signature_submit')return r.fulfill({json:{ok:true,finished:true}});
   return r.fulfill({json:{ok:true,grant:'test',termsId:'terms',site:'테스트',person:'김테스트',position:'테스트',stage,document:{previouslyApprovedTransfer:transfer,fields:[['발생 일시','2026-06-30T16:35:00Z'],['담당 기안자','담당자'],['담당 안전관리자','검토자'],['재발방지 계획','예방 계획'],['조치 내용','조치 완료']],files:[]}}});
  });
  try{
   await p.goto(origin+(app?'/app.html':'/incident-sign.html#12345678-1234-1234-1234-123456789012'));
   if(app)await p.evaluate(()=>{window.enlPasswordSign('mock',{})});
   const notice=p.locator('dialog.sig-transfer[open]');
   assert.equal(await notice.count(),0);
   await p.fill('[name=pw]','test');await p.click('.sig-go');await p.waitForSelector('.sig-submit');
   assert.equal(await notice.count(),transfer?1:0);
   if(transfer){
    assert.match(await notice.innerText(),/과거에 발생했던 사고내용입니다./);
    assert.match(await notice.innerText(),/2026.07.01 01:35/);
    assert.ok(await notice.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.querySelector('.sig-panel').scrollWidth<=el.clientWidth+1));
    if(process.env.SAVE_QA)await p.screenshot({path:'/tmp/transfer-'+width+'.png'});
    if(stage==='safety')await p.keyboard.press('Escape');
    else await notice.locator('button').click();
    assert.equal(await notice.count(),0);
    assert.deepEqual(calls,['signature_access']);
    assert.equal(await p.isChecked('[type=checkbox]'),false);
    assert.ok(await p.isDisabled('.sig-submit'));
    await p.click('[data-original]');await p.click('.sig-original button');assert.equal(await notice.count(),0);
   }
   if(exec&&width===1440){await p.selectOption('select','reject');await p.fill('textarea','테스트 반려')}
   await p.check('[type=checkbox]');
   const pad=p.locator('.sig-writing canvas.sig-canvas');await pad.scrollIntoViewIfNeeded();
   const rect=await pad.boundingBox();await p.mouse.move(rect.x+12,rect.y+15);await p.mouse.down();await p.mouse.move(rect.x+122,rect.y+65,{steps:10});await p.mouse.up();
   await p.locator('.sig-submit:enabled').click();await p.getByText(/창을 닫으셔도/).waitFor();
   assert.deepEqual(calls,['signature_access','signature_submit']);assert.equal(await notice.count(),0);
   assert.deepEqual(errors,[]);console.log('PASS',width,stage,app?'app':'link',!!transfer);
  }catch(e){console.error(errors,(await p.locator('body').innerText()).slice(0,300));throw e}finally{await p.close()}
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
