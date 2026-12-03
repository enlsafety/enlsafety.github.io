'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium,webkit}=require('playwright'),{fixture}=require('./final-lifecycle.cjs');
const html=fs.readFileSync('stable412.html','utf8'),styles=[...html.matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map(x=>x[1]);
const roster=[{id:'president',name:'이실연',position:'사장'},{id:'director',name:'김동석',position:'전무'},{id:'lee2',name:'이재민',position:'상무'},{id:'vice',name:'박종태',position:'부사장'},{id:'lee1',name:'이영균',position:'상무'}];
const picture=name=>`<svg xmlns="http://www.w3.org/2000/svg" width="${name==='portrait'?240:640}" height="${name==='portrait'?640:240}"><rect width="100%" height="100%" fill="#e9f3f8"/><rect x="4" y="4" width="${name==='portrait'?232:632}" height="${name==='portrait'?632:232}" fill="none" stroke="#d94c39" stroke-width="8"/><text x="16" y="40" font-size="23">FULL ${name}</text></svg>`;
async function assertApprovalFits(page,people=7){
 const sheet=page.locator('[data-approval-sheet]');
 assert.equal(await sheet.locator('[data-approval-person]').count(),people);
 const errors=await sheet.evaluate(el=>{
  const bounds=el.getBoundingClientRect(),outside=(r,box)=>r.left<box.left-1||r.right>box.right+1;
  const problems=[];
  if(outside(bounds,{left:0,right:document.documentElement.clientWidth}))problems.push('sheet outside viewport');
  for(const node of el.querySelectorAll('div,table,th,td')){
   if(outside(node.getBoundingClientRect(),bounds)||node.scrollWidth>node.clientWidth+1)problems.push(node.className||node.tagName);
  }
  for(const text of el.querySelectorAll('th,.enl-approval486-name,.enl-approval486-status,time')){
   const range=document.createRange();range.selectNodeContents(text);
   const cell=text.closest('th,td').getBoundingClientRect(),rects=Array.from(range.getClientRects());
   if(!rects.length||rects.some(r=>outside(r,cell)||r.bottom>cell.bottom+1))problems.push(text.textContent);
  }
  return problems;
 });
 assert.deepEqual(errors,[],'all approval cells and text fit without scrolling or clipping');
}
async function run(engine,width){
 let opts={headless:true};if(process.env.ENL_QA_CHROMIUM==='sparticuz'){const {default:c}=await import('@sparticuz/chromium');opts={...opts,executablePath:await c.executablePath(),args:c.args.filter(x=>!/(single-process|disable-web-security|allow-running-insecure-content)/.test(x))};}
 const browser=await engine.launch(opts),f=await fixture(),errors=[],alerts=[],calls=[],heldImages=[];let holdPrintImages=false;
 try{
  await f.db.exec(fs.readFileSync('supabase/migrations/20261030004902_executive_closure.sql','utf8'));
  const i={id:'qa-layout',siteId:'qa-site',status:'approved',category:'property',eventType:'접촉',summary:'QA 가상 사고',occurredAt:'2026-10-01T00:00:00Z',createdAt:'2026-10-01T00:10:00Z',approvedAt:'2026-10-02T01:00:00Z',photos:[],reportDetails:{environmentCause:'가상 환경 원인',behaviorCause:'가상 행동 원인',causeAnalysisStatus:'analyzed'},corrective:{status:'planned',rootCause:'확인된 원인',planDetail:'1. 표지 설치 후 확인\n2. 안전거리 확보\n\n3. 작업 전 교육',ownerName:'QA 현장',dueDate:'2026-10-30',planBy:'QA 안전',planAt:'2026-10-02T02:00:00Z'},_syncVersion:1};
  await f.db.query('insert into enl_incident_shared(incident_id,site_id,payload) values($1,$2,$3)',[i.id,i.siteId,JSON.stringify(i)]);
  const context=await browser.newContext({viewport:{width,height:930},hasTouch:width<1000,isMobile:width<1000,timezoneId:'Asia/Seoul',serviceWorkers:'block'}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{alerts.push(d.message());await d.accept()});
  await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.pathname.startsWith('/images/')){if(holdPrintImages){heldImages.push(route);return;}return route.fulfill({contentType:'image/svg+xml',body:picture(u.pathname.split('/').pop())});}if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ko"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"><main id="view"></main></div><div id="modalRoot"></div><input id="incidentPhotoInput" type="file" hidden><input id="actionPhotoInput" type="file" hidden></body></html>'});return route.abort();});
  await page.goto('https://qa-layout.test/');await page.exposeFunction('qaApi',async(who,body)=>{calls.push(body);const r=await f.call(who,body);if(r.status!==200)throw Error(r.body.message);return r.body});
  await page.evaluate(i=>{localStorage.setItem('enl_safety_v3',JSON.stringify({version:3,users:[{id:'qa-field',name:'QA 현장',role:'field',position:'현장소장',siteId:'qa-site',active:true}],sites:[{id:'qa-site',name:'QA 가상 사업장'}],incidents:[i]}));localStorage.setItem('enl_safety_session_v3',JSON.stringify({userId:'qa-field'}));},i);
  for(const file of styles)await page.addStyleTag({content:fs.readFileSync(file,'utf8')});await page.addScriptTag({content:fs.readFileSync('core.js','utf8')});
  const font=process.env.QA_FONT_FILE?'@font-face{font-family:QA;src:url(data:font/woff2;base64,'+fs.readFileSync(process.env.QA_FONT_FILE).toString('base64')+')}body{font-family:QA,sans-serif!important}':'';if(font)await page.addStyleTag({content:font});
  await page.evaluate(roster=>{
   window.qaUser={id:'qa-field',name:'QA 현장',role:'field',position:'현장소장',siteId:'qa-site'};window.currentUser=()=>qaUser;data.users.push(...roster.map(u=>({...u,role:'executive'})));window.qaNativeValidity=0;window.qaInvalidEvents=0;
   const native=HTMLFormElement.prototype.reportValidity;HTMLFormElement.prototype.reportValidity=function(){qaNativeValidity++;return native.call(this)};document.addEventListener('invalid',()=>qaInvalidEvents++,true);
   window.renderShell=()=>document.getElementById('view').innerHTML='<p>사고목록</p>';window.openModal=html=>{modalRoot.innerHTML='<div class="modal-bg"><div class="modal">'+html+'</div></div>';document.querySelectorAll('[data-close]').forEach(b=>b.onclick=closeModal)};window.closeModal=()=>modalRoot.innerHTML='';window.siteName=()=> 'QA 가상 사업장';window.saveData=()=>{};
   window.signAttachments=async paths=>Object.fromEntries(paths.map(p=>[p,'https://qa-layout.test/images/'+p.split('/').pop()]));window.enlAcceptSavedIncident=i=>data.incidents=[i];window.enlIncidentApi=b=>qaApi(currentUser().role,b);window.enlCommitOrNotify=async i=>{try{const r=await qaApi(currentUser().role,{action:'push',incidents:[{...i,_syncBaseVersion:i._syncVersion||0,_syncMutationId:crypto.randomUUID()}]});if(!r.incidents?.length)throw Error('not_saved');data.incidents=r.incidents;return true}catch(e){alert(e.message);return false}};
  },roster);
  for(const file of ['incident-cause-model.js','incidents-v410.js','form-drafts.js','report-v410.js','workflow-prevention-v429.js','workflow-enhancements-v432.js','incident-flow-v440.js','required-fields-v453.js','executive-approval-v482.js','approval-sheet-v486.js','management-approval-v448.js'])await page.addScriptTag({content:fs.readFileSync(file,'utf8')});
  await page.evaluate(()=>openUnifiedCorrectiveModal('qa-layout',qaUser));await page.locator('#prev429FieldForm').waitFor();
  const planCell=page.locator('[data-prev429-plan-text]');
  assert.equal(await planCell.textContent(),i.corrective.planDetail,'stored plan retains original line breaks');
  assert.equal(await planCell.evaluate(el=>getComputedStyle(el).whiteSpace),'pre-wrap','plan display preserves line breaks');
  assert.ok(await page.locator('.prev429-field-plan').evaluate(el=>{const modal=el.closest('.modal'),head=modal.querySelector('.modal-head'),form=modal.querySelector('#prev429FieldForm');return modal.scrollTop<=2&&el.getBoundingClientRect().top>=head.getBoundingClientRect().bottom-1&&!!(el.compareDocumentPosition(form)&Node.DOCUMENT_POSITION_FOLLOWING)}),'plan is the first visible step, before the field form');
  assert.equal(await page.locator('.prev429-field-context').evaluate(el=>el.open),false,'incident background is collapsed by default');
  await page.locator('.prev429-field-context>summary').click();assert.ok(await page.locator('.prev429-field-context [data-report-stage="A"]').isVisible(),'original accident remains available');await page.locator('.prev429-field-context>summary').click();
  await page.locator('#prev429GoAction').click();assert.ok(await page.locator('#prev429FieldForm h3').evaluate(el=>{const m=el.closest('.modal'),r=el.getBoundingClientRect();return r.top>=m.querySelector('.modal-head').getBoundingClientRect().bottom-2&&r.top<m.getBoundingClientRect().bottom}),'continue button reveals action heading below sticky header');
  await page.locator('#prev429BackPlan').click();assert.ok(await page.locator('.prev429-field-plan').evaluate(el=>el.closest('.modal').scrollTop<=2),'return to plan scrolls to top');
  await page.locator('#prev429GoAction').click();
  const fit=await page.locator('#prev429FieldForm input[type=date]').evaluateAll(els=>els.every(el=>{const a=el.getBoundingClientRect(),b=el.closest('label').getBoundingClientRect(),f=el.closest('form').getBoundingClientRect();return a.left>=b.left-1&&a.right<=b.right+1&&a.right<=f.right-8}));assert.ok(fit,'both date controls remain inside labels/form');
  await page.locator('#prev429ActionDetail').fill('1. QA 조치 완료\n2. QA 확인 완료');await page.locator('#prev429ActionDate').fill('2099-01-01');await page.locator('#prev432CompletedDate').fill('2099-01-02');await page.locator('#prev429FieldForm button[type=submit]').click();assert.match(alerts.at(-1),/실제 시행일.*오늘 이후/);assert.equal(calls.length,0,'future date not sent to server');
  await page.locator('#prev429ActionDate').fill('2026-10-29');await page.locator('#prev429FieldForm button[type=submit]').click();assert.match(alerts.at(-1),/실제 조치 완료일.*오늘 이후/);
  await page.locator('#prev432CompletedDate').fill('2026-10-28');await page.locator('#prev429FieldForm button[type=submit]').click();assert.match(alerts.at(-1),/완료일은 시행일보다/);
  await page.locator('#prev432CompletedDate').fill('2026-10-30');assert.deepEqual(await page.evaluate(()=>[qaNativeValidity,qaInvalidEvents]),[0,0],'no native sticky validation bubble');
  const n=alerts.length;await page.evaluate(()=>{closeModal();renderShell(qaUser)});await page.waitForTimeout(100);assert.equal(alerts.length,n,'no alert remains on next screen');await page.evaluate(()=>openUnifiedCorrectiveModal('qa-layout',qaUser));await page.locator('.draft-resume-dialog [data-draft-yes]').click();
  await page.evaluate(()=>{actionPhotos=[{path:'action/site-qa-site/portrait',name:'세로사진.svg',kind:'image',mime:'image/svg+xml'},{path:'action/site-qa-site/landscape',name:'가로사진.svg',kind:'image',mime:'image/svg+xml'}];renderPhotoThumbs('action')});
  await page.locator('#prev429FieldForm').screenshot({path:'qa-output/action-dates-'+engine.name()+'-'+width+'.png'});
  await page.locator('#prev429FieldForm button[type=submit]').click();await page.locator('#prev429FieldForm').waitFor({state:'detached'});assert.equal((await f.call('safety',{action:'pull'})).body.incidents[0].corrective.status,'submitted','corrected date submits through real server');
  await page.evaluate(()=>{qaUser={id:'qa-safety',name:'QA 안전',role:'safety'};openUnifiedCorrectiveModal('qa-layout',qaUser)});await page.waitForFunction(()=>[...document.querySelectorAll('[data-report-files="action"] img')].length===2&&[...document.querySelectorAll('[data-report-files="action"] img')].every(x=>x.complete&&x.naturalWidth));
  const actionCell=page.locator('[data-report-stage="D"] td.report410-record-value').first();
  assert.equal(await actionCell.textContent(),'1. QA 조치 완료\n2. QA 확인 완료','stored action retains original line breaks');
  assert.equal(await actionCell.evaluate(el=>getComputedStyle(el).whiteSpace),'pre-wrap','action display preserves line breaks');
  assert.ok(await page.locator('[data-report-files="action"] img').evaluateAll(imgs=>imgs.every(img=>{const st=getComputedStyle(img),a=img.getBoundingClientRect(),b=img.parentElement.getBoundingClientRect();return st.objectFit==='contain'&&a.width<=b.width+1&&a.height<=b.height+1&&a.left>=b.left-1&&a.top>=b.top-1})),'full evidence photo fits approval preview');await page.locator('[data-report-files="action"]').screenshot({path:'qa-output/action-evidence-'+engine.name()+'-'+width+'.png'});
  const documentRecord=await page.evaluate(roster=>{const i=structuredClone(data.incidents[0]);i.corrective.status='approved';i.corrective.submittedBy='QA 현장';i.corrective.submittedAt='2026-10-30T02:12:00Z';i.corrective.reviewedBy='QA 안전';i.corrective.reviewedAt='2026-10-30T03:13:00Z';i.executiveApproval={state:'pending',mode:'parallel_then_president',stage:'parallel',round:1,finalApproverId:'president',requestedAt:i.corrective.reviewedAt,roster,signatures:[{id:'director',name:'김동석',decision:'approve',at:'2026-10-30T04:14:00Z'}]};data.incidents=[i];qaUser={id:'lee1',name:'이영균',role:'executive'};openIncidentModal(i.id);return i},roster);
  await page.locator('[data-approval-sheet]').waitFor();assert.deepEqual(await page.locator('[data-approval-person] .enl-approval486-name').allTextContents(),['QA 현장','QA 안전','이영균','이재민','김동석','박종태','이실연']);assert.equal(await page.locator('[data-report-stage="A"]').count(),0,'executive view replaces the original form');assert.ok(await page.locator('[data-executive-record]').evaluate(el=>!!(el.compareDocumentPosition(document.querySelector('[data-executive-summary] table'))&Node.DOCUMENT_POSITION_FOLLOWING)),'approval sheet precedes the executive summary table');assert.ok(!(await page.locator('#modalRoot').innerText()).includes('병렬'));assert.equal(await page.locator('[data-approval-sheet] time').count(),3);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'no whole page overflow');
  await assertApprovalFits(page);
  if(width===390){
   for(const w of [320,375,600,768,820,1024]){
    await page.setViewportSize({width:w,height:930});await assertApprovalFits(page);
   }
   await page.setViewportSize({width:320,height:760});
   const original=await page.locator('[data-approval-sheet]').evaluate((sheet,record)=>{
    const saved=sheet.outerHTML;
    record.executiveApproval.roster.push({id:'former',name:'이름이긴과거결재자',position:'사업운영총괄본부장'});
    record.executiveApproval.signatures=record.executiveApproval.roster.map(u=>({...u,decision:'approve',at:record.corrective.reviewedAt}));
    sheet.outerHTML=ENLApprovalSheet.render(record);
    return saved;
   },documentRecord);
   await assertApprovalFits(page,8);
   assert.equal(await page.locator('[data-approval-sheet] time').count(),8);
   await page.locator('[data-approval-sheet]').evaluate((el,html)=>el.outerHTML=html,original);
   await page.setViewportSize({width,height:930});
  }
  await page.locator('[data-executive-record]').screenshot({path:'qa-output/approval-sheet-'+engine.name()+'-'+width+'.png'});
  if(engine.name()==='chromium'&&width===1365){
   await page.evaluate(record=>{record.status='closed';record.closedAt='2026-10-30T06:00:00Z';record.executiveApproval.state='approved';record.executiveApproval.signatures=record.executiveApproval.roster.map((u,n)=>({...u,decision:'approve',at:'2026-10-30T0'+(4+n%3)+':20:00Z'}));window.qaPrintRecord=record;window.enlIncidentApi=async b=>({ok:true,incident:qaPrintRecord,archived:true,documentNumber:'ENL-ACC-2026-00999'});},documentRecord);
   holdPrintImages=true;const popupPromise=context.waitForEvent('page');await page.evaluate(()=>{void enlPrintFinalDocument(qaPrintRecord)});const popup=await popupPromise;await popup.bringToFront();await popup.waitForFunction(()=>document.images.length===2);assert.ok(await popup.locator('#print').isDisabled(),'print stays disabled while evidence is loading');await popup.evaluate(urls=>{for(const img of document.images)img.src=urls[img.src.split('/').pop()]},{portrait:'data:image/svg+xml;base64,'+Buffer.from(picture('portrait')).toString('base64'),landscape:'data:image/svg+xml;base64,'+Buffer.from(picture('landscape')).toString('base64')});await popup.getByRole('button',{name:'인쇄 / PDF로 저장',exact:true}).waitFor();await Promise.all(heldImages.map(r=>r.abort().catch(()=>{})));if(font)await popup.addStyleTag({content:font});await popup.evaluate(()=>document.fonts.ready);await popup.setViewportSize({width:320,height:760});await assertApprovalFits(popup);await popup.setViewportSize({width:1365,height:930});await popup.emulateMedia({media:'print'});assert.equal(await popup.locator('img').count(),2,'both D images in PDF');assert.ok(await popup.locator('img').evaluateAll(xs=>xs.every(x=>x.complete&&x.naturalWidth>0)),'PDF evidence loaded');assert.equal(await popup.locator('[data-approval-sheet]').count(),1);assert.ok(await popup.locator('[data-approval-sheet]').evaluate(el=>!!(el.compareDocumentPosition(document.querySelector('h1'))&Node.DOCUMENT_POSITION_FOLLOWING)));await assertApprovalFits(popup);await popup.pdf({path:'qa-output/approval-sheet-report.pdf',format:'A4',printBackground:true});await popup.evaluate(()=>{const img=document.images[0];img.src='data:image/png;base64,invalid';});await popup.waitForFunction(()=>document.getElementById('print').disabled&&document.querySelector('[role=status]').textContent.includes('사진이 누락되지 않도록'));assert.ok(await popup.locator('#print').isDisabled(),'broken evidence never silently prints blank');
  }
  assert.deepEqual(errors,[]);console.log('PASS action dates, dismissible validation, full D previews, top approval sheet and timestamps',engine.name(),width);await context.close();
 }finally{await browser.close();await f.db.close()}
}
(async()=>{fs.mkdirSync('qa-output',{recursive:true});for(const width of (process.env.QA_LAYOUT_DESKTOP_ONLY?[1365]:[1365,390,360]))await run(chromium,width);if(!process.env.ENL_QA_CHROMIUM)await run(webkit,390)})().catch(e=>{console.error(e);process.exitCode=1});
