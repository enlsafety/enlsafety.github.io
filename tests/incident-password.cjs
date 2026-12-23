'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const origin='https://safety.enlife.co.kr';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const width of [320,390,820,1440]){
  const p=await b.newPage({viewport:{width,height:width===320?540:840},hasTouch:width<1000,deviceScaleFactor:width===390?2:1,serviceWorkers:'block',userAgent:'KAKAOTALK TEST'});
  p.setDefaultTimeout(4000);
  const errors=[],calls=[],exec=width>=820;
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{
   const u=new URL(r.request().url()),file=u.pathname.slice(1)||'index.html';
   if(u.origin===origin&&['index.html','incident-sign.html','incident-sign.css','incident-sign.js','signature-model.js','signature-choice.js','signature-choice.css','approval-sheet-v486.js'].includes(file))return r.fulfill({path:file});
   if(u.pathname!=='/functions/v1/enl-incident-sync-v411')return r.abort();
   const req=r.request().postDataJSON();
   if(req.hintOnly){assert.ok(req.token&&!req.proof);return r.fulfill({json:{ok:true,phoneInitial:width===320}})}
   calls.push(req);
   if(req.action==='signature_access'&&width===320)return r.fulfill({json:{ok:true,change:true,grant:'temp'}});
   if(req.action==='signature_submit')return r.fulfill({json:{ok:true,finished:true}});
   return r.fulfill({json:{ok:true,grant:'grant',termsId:'terms',terms:width===320?'모의 전자서명 이용 동의':'',site:'검수 사업장',person:'김테스트',position:exec?'부사장':'현장소장',stage:exec?'executive':'chief',document:{fields:[['사고 개요','작업 중 카트 접촉'],['조치 내용','통로 분리 및 표지 설치']],files:[{name:'확인 사진',url:'https://example.invalid/photo',kind:'조치'}]}}});
  });
  try{
   await p.goto(origin+'/?sign=inc_12345678-1234-1234-1234-123456789012');
   await p.waitForSelector('[name=pw]');
   if(width===320)assert.match(await p.innerText('.sig-initial'),/휴대폰 번호 뒤 4자리/);
   else{await p.waitForLoadState('networkidle');assert.equal(await p.locator('.sig-initial').count(),0)}
   assert.equal(p.url(),origin+'/incident-sign.html');
   assert.equal(await p.locator('#userChip,.modal-bg,canvas').count(),0);
   assert.equal(calls.length,0);
   if(process.env.SAVE_QA)await p.screenshot({path:'/tmp/e251/start'+width+'.png'});
   await p.fill('[name=pw]','mock-credential');
   await p.click('.sig-go');
   if(width===320){
    await p.fill('[name=next]','12345');await p.fill('[name=again]','12345');await p.click('.sig-go');
    assert.equal(calls.length,1);
    await p.fill('[name=next]','abcdef');await p.fill('[name=again]','abcdef');
    await p.click('.sig-go');
   }
   await p.waitForSelector('canvas');
   const a=calls[0];
   assert.match(a.proof,/^[0-9a-f]{64}$/);
   assert.ok(a.token&&!a.deviceSession&&!a.actor&&!JSON.stringify(calls).includes('mock-'));
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(process.env.SAVE_QA)await p.screenshot({path:'/tmp/e251/report'+width+'.png',fullPage:true});
   if(width===820){await p.selectOption('select','reject');await p.fill('textarea','모의 반려')}
   await p.check('[type=checkbox]');
   await p.locator('canvas').scrollIntoViewIfNeeded();
   const rect=await p.locator('canvas').boundingBox();
   await p.mouse.move(rect.x+12,rect.y+15);await p.mouse.down();
   await p.mouse.move(rect.x+104,rect.y+72,{steps:10});await p.mouse.up();
   await p.locator('.sig-go:enabled').waitFor();
   if(width<1000)await p.tap('.sig-go');else await p.click('.sig-go');
   await p.getByText(/창을 닫으셔도/).waitFor();
   const submits=calls.filter(x=>x.action==='signature_submit');
   assert.equal(submits.length,1);assert.equal(submits[0].decision,exec?(width===820?'reject':'approve'):'sign');
   assert.equal(submits[0].grant,'grant');assert.ok(submits[0].ink[0].length>4);
   assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
   assert.deepEqual(errors,[]);console.log('PASS',width,'direct access and signed');
  }catch(e){console.log(errors,(await p.locator('body').innerText()).slice(0,250));throw e}finally{await p.close()}
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
