// Local app, standalone and shared worker/risk pad. No real login, data or dispatch.
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
require('../signature-model.js');
const origin='https://safety.enlife.co.kr';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const [width,person,app,style] of [
  [390,'박태영',false,1],[320,'박상훈',false,2],[375,'이실연',false,3],[820,'정하윤',true,3],[1440,'김선우',true,4]
 ]){
  const p=await b.newPage({viewport:{width,height:780},deviceScaleFactor:width<450?2:1,hasTouch:width<900,serviceWorkers:'block'});
  p.setDefaultTimeout(4500);
  const errors=[],posts=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{
   const path=new URL(r.request().url()).pathname.slice(1);
   if(path==='mock')return r.fulfill({contentType:'text/html',body:fs.readFileSync('incident-sign.html','utf8').replace('id="enl-sign"','id="mock"')});
   if(/^(incident-sign\.(html|js|css)|signature-model\.js|signature-choice\.(js|css)|approval-sheet-v486\.js)$/.test(path))return r.fulfill({path});
   if(path!=='functions/v1/enl-incident-sync-v411')return r.abort();
   const req=r.request().postDataJSON();
   if(req.action==='signature_submit'){posts.push(req);return r.fulfill({json:{ok:true,finished:true}})}
   return r.fulfill({json:{ok:true,grant:'qa',stage:'executive',site:'검수용',person,termsId:'mock',document:{fields:[['사고 경위','모의 서명']],files:[]}}});
  });
  try{
   await p.goto(origin+(app?'/mock':'/incident-sign.html#12345678-1234-1234-1234-123456789012'));
   if(app)await p.evaluate(()=>{void window.enlPasswordSign('mock',{})});
   await p.fill('[name=pw]','qa');await p.click('.sig-go');
   const options=p.locator('.enl-pen-options'),pick=p.locator('.enl-pen-tabs button:nth-child(2)');
   await pick.click();
   assert.equal(await options.locator('button').count(),4);
   assert.deepEqual(await options.locator('button').allTextContents(),['01  정자체','02  바닷바람','03  울산중구','04  대구동성로']);
   assert.ok(await p.isDisabled('.sig-submit'));
   for(let s=1;s<=4;s++){
    const button=p.locator('[data-style="'+s+'"]');
    if(width<900)await button.tap();else{await button.hover();await button.click()}
    assert.equal(await options.locator('button[aria-pressed=true]').count(),1);
    assert.ok(await button.evaluate((btn,ink)=>{
     const c=btn.querySelector('canvas'),ref=document.createElement('canvas');
     ref.width=1000;ref.height=460;
     return c.width===1000&&c.height===460&&ENLApprovalSheet.paintInk(ref,ink)&&c.toDataURL()===ref.toDataURL()
       &&ENLApprovalSheet.inkImage(ink).length>512&&btn.scrollWidth<=btn.clientWidth+1;
    },ENLSignature.generate(person,s)));
   }
   if(process.env.SAVE_QA)await p.locator('.enl-pen').screenshot({path:'/tmp/hand-'+width+'.png'});
   await p.selectOption('select','reject');assert.ok(await p.isDisabled('.sig-submit'));
   await p.selectOption('select','approve');await pick.click();await p.click('[data-style="'+style+'"]');
   await p.check('[type=checkbox]');await p.click('.sig-submit');await p.getByText(/창을 닫으셔도/).waitFor();
   assert.equal(posts.length,1);assert.equal(posts[0].signatureStyle,style);
   assert.ok(ENLSignature.matches(person,style,posts[0].ink));
   await p.goto(origin+'/mock');
   const strokes=await p.evaluate(name=>{
    const host=document.querySelector('#mock'),ink=[];
    const pad=enlPen.pad(host,name,ink,()=>{}),result=[];
    host.querySelector('.enl-pen-tabs button:nth-child(2)').click();
    for(const button of host.querySelectorAll('[data-style]')){
     button.click();result.push([pad.style,structuredClone(ink)]);
    }
    pad.reset();return {result,cleared:ink.length===0&&pad.style===0};
   },person);
   assert.ok(strokes.cleared);assert.equal(strokes.result.length,4);
   for(const [s,a] of strokes.result)assert.ok(ENLSignature.matches(person,s,a));
   assert.deepEqual(errors,[]);console.log('PASS',width,style,app?'app':'link','and worker/risk pad');
  }catch(e){console.error(errors,(await p.locator('body').innerText()).slice(0,300));throw e}finally{await p.close()}
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
