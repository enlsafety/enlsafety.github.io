'use strict';
// No live requests, messages, accounts or incident data.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const origin='https://safety.enlife.co.kr';
const storage='https://wjelumpbjklfrdjxbesj.supabase.co/storage/v1/object/sign/enl-incident-files/';
const workbook=execFileSync('python3',['-c',`
import io,zipfile,sys
b=io.BytesIO()
with zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED) as z:
 z.writestr('xl/workbook.xml','<workbook xmlns:r="urn:r"><sheets><sheet name="공개" r:id="id1"/><sheet name="숨김" state="hidden" r:id="id2"/></sheets></workbook>')
 z.writestr('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="id1" Target="worksheets/sheet1.xml"/></Relationships>')
 z.writestr('xl/worksheets/sheet1.xml','<worksheet><sheetData><row><c t="inlineStr"><is><t>모의 사고내역</t></is></c></row></sheetData></worksheet>')
sys.stdout.buffer.write(b.getvalue())`]);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
  const c=await browser.newContext({viewport:{width:360,height:740},hasTouch:true,isMobile:true,deviceScaleFactor:2,serviceWorkers:'block'});
  const p=await c.newPage(),errors=[],calls=[];
  p.setDefaultTimeout(6500);
  p.on('pageerror',e=>errors.push(e.message));
  await p.setContent('<p>One</p><p style="break-before:page">Two</p>');
  const pdf=await p.pdf(),image=await p.screenshot({clip:{x:0,y:0,width:60,height:60}});
  const fields=[['발생 일시','2026-12-17T16:30:00Z'],['장소','연습장 진입로'],['사고 구분','대물'],['사고 유형','접촉'],
   ['사고 경위','장비가 후진 중 주차된 차량에 닿았습니다. '+ '긴내용'.repeat(70)],['피해 내용','차량 뒷문 파손'],
   ['사고 개요','원문전용 '+ 'ABCDEFG'.repeat(66)],['조치 내용','유도선 및 반사경 설치'],['사고원인 분석','후방 시야 미확보']];
  const files=['png','pdf','xlsx'].map(format=>({name:'첨부자료'.repeat(15)+'.'+format,format,kind:'사고',url:storage+'mock.'+format}));
  await c.route('**/*',r=>{
   const u=new URL(r.request().url()),path=u.pathname.slice(1)||'index.html';
   if(u.origin===origin&&/^(index.html|incident-sign\.(html|js|css)|incident-media.js|incident-pdf-worker.js|approval-sheet-v486.js|assets\/vendor\/pdfjs-[\d.]+\/pdf(\.worker)?.mjs)$/.test(path))
    return r.fulfill({path,...(path.endsWith('.mjs')?{contentType:'application/javascript'}:{})});
   if(u.href.startsWith(storage)){
    const ext=path.split('.').at(-1);
    return r.fulfill({body:{png:image,pdf,xlsx:workbook}[ext],contentType:{png:'image/png',pdf:'application/pdf',xlsx:'application/octet-stream'}[ext],headers:{'Access-Control-Allow-Origin':'*'}});
   }
   if(u.pathname!=='/functions/v1/enl-incident-sync-v411')return r.abort();
   const req=r.request().postDataJSON();calls.push(req);
   return r.fulfill({json:req.action==='signature_submit'?{ok:true,finished:true}:{ok:true,stage:'safety',person:'모의담당',position:'과장',site:'검수 사업장',termsId:'terms',grant:'mock',document:{fields,files}}});
  });
  const fit=async()=>assert.deepEqual(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('.sig-main,dialog,.sig-panel,.sig-file-body,dd')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)),[]);
  const close=async()=>p.locator('dialog[open] .sig-toolbar button').last().click();
  await p.goto(origin+'/?sign=inc_12345678-1234-1234-1234-123456789012');
  await p.fill('[name=pw]','dummy');await p.tap('.sig-go');
  await p.getByText('2026.12.18 01:30').waitFor();
  await p.tap('.sig-brief summary');await fit();await p.tap('.sig-brief summary');
  await p.locator('.sig-file').first().tap();await p.waitForSelector('.sig-preview img');await fit();await close();
  await p.locator('.sig-thumb canvas').waitFor();
  await p.locator('.sig-file').nth(1).tap();await p.waitForSelector('.sig-file-body canvas');
  await p.getByText('다음',{exact:true}).tap();await p.getByText('2 / 2').waitFor();await fit();await close();
  await p.locator('.sig-file').last().tap();await p.getByText('모의 사고내역').waitFor();
  assert.equal(await p.locator('.sig-file-body option').count(),1);await fit();await close();
  await p.check('[type=checkbox]');await p.tap('[data-enlarge]');
  const pad=p.locator('.sig-canvas');
  assert.ok((await pad.boundingBox()).height>550);
  const stroke=cancel=>pad.evaluate((el,cancel)=>{
   const r=el.getBoundingClientRect();
   for(const [i,type] of ['pointerdown','pointermove','pointermove',cancel?'pointercancel':'pointerup'].entries())
    el.dispatchEvent(new PointerEvent(type,{pointerId:12,isPrimary:true,button:0,pointerType:'touch',clientX:r.left+20+i*65,clientY:r.top+45+i*25}));
  },cancel);
  await stroke(true);
  for(const [width,height] of [[740,360],[360,740],[740,360],[360,740]]){
   await p.setViewportSize({width,height});await p.waitForTimeout(90);await fit();
  }
  await stroke(false);await p.tap('[data-undo]');await stroke(false);await close();
  await p.tap('.sig-submit');await p.waitForSelector('[data-finish]');
  assert.equal(calls.length,2);assert.equal(calls[1].ink.length,2);
  await p.tap('[data-original]');await p.getByText(/원문전용/).waitFor();await fit();
  assert.equal(await p.locator('dialog :is(textarea,input,.sig-submit,[contenteditable])').count(),0);
  await p.locator('dialog .sig-file').first().tap();await close();await close();
  await p.evaluate(()=>{window.close=()=>{}});await p.tap('[data-finish]');
  assert.equal(await p.locator('dialog,[data-original],.sig-main').count(),0);
  assert.equal(calls.length,2);assert.deepEqual(errors,[]);
  console.log('PASS mobile summary, photo, PDF paging, XLSX, rotation, interrupted ink, undo, read-only original and exit');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
