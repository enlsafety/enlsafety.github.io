'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),setup=require('./risk-setup.cjs');
(async()=>{
 const f=await setup(),b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 const invoke=async(role,body)=>{const r=await f.call(role,body);if(r.status!==200)throw Error(r.body.message);return r.body};
 const errors=[];
 const p=await b.newPage({viewport:{width:390,height:844}});p.setDefaultTimeout(6000);
 let cancelRelease=false;
 p.on('dialog',d=>cancelRelease&&d.message().includes('전 사업장에 공개')?d.dismiss():d.accept());p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><div id="app"><main data-workspace="risk"></main></div>'}));
 await p.route('**/risk-rule-2027.svg',r=>r.fulfill({path:'risk-rule-2027.svg',contentType:'image/svg+xml'}));
 await p.goto('http://localhost/');
 await p.exposeFunction('ask',invoke);
 const templates=new Map();
 await p.route('**/functions/v1/enl-incident-sync-v411',r=>{
  const b=r.request().postDataJSON(),id=b.actor.id;
  assert.equal(b.action,'signature_template');
  if(b.op==='save')templates.set(id,{revision:'qa',ink:b.ink});
  if(b.op==='delete')templates.delete(id);
  return r.fulfill({json:{ok:true,template:templates.get(id)||null}});
 });
 for(const path of ['style.css','safety-ui.css','platform-dashboard.css','organization.css','document-photo-viewer.css','risk-assessment.css','signature-choice.css'])await p.addStyleTag({path});
 for(const path of ['document-photo-viewer.js','attachment-drop-v4813.js','risk-flow.js','risk-paper-templates.js','risk-paper.js','risk-editor.js','signature-model.js','signature-choice.js','risk-assessment.js'])await p.addScriptTag({path});
 async function mount(role){
  await p.evaluate(async role=>{
   window.enlCurrentActor=()=>({id:role,name:({field:'QA 현장',executive:'QA 경영',safety:'QA 안전'})[role],role});
   window.enlDeviceAuth={validFor:()=>true,active:()=>({token:'qa'})};
   window.tool?.leave();const main=document.querySelector('main');main.replaceChildren();
   window.tool=enlRiskAssessment(main,{role,name:({field:'QA 현장',executive:'QA 경영',safety:'QA 안전'})[role]},data=>ask(role,data),()=>true);
   tool.catalog({state:'live',enabled:true});await tool.open('qa-site');
  },role);
 }
 const btn=name=>p.getByRole('button',{name,exact:true});
 const tab=n=>p.locator('[data-rf-step="'+n+'"]').click();
 async function fits(){
  for(const width of [320,390,820,1440]){
   await p.setViewportSize({width,height:900});
   const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert.ok(overflow<=2,width+' overflow '+overflow);
  }
 }
 await mount('field');await p.locator('[data-risk-kind=event]').click();await btn('수시평가 새로 작성').click();
 await p.locator('[data-risk-template=course]').click();await p.locator('[data-risk-field=target]').waitFor();
 await fits();if(process.env.SAVE_QA)await p.screenshot({path:'../risk-input.png'});await tab(3);await fits();assert.equal(await p.locator('.risk-paper').count(),0);
 await p.getByText('수시평가 대상 작업 선택').click();
 await p.locator('.rf-scope input').first().check();
 await p.getByLabel('수시평가 범위 외 사유').fill('검수용 사유');await btn('대상 범위 적용').click();
 assert.equal(await p.locator('.risk-excluded').count(),16);
 await p.locator('[data-risk-section]').selectOption({index:1});await btn('작업 추가').click();
 await tab(4);await p.locator('.rf-box summary').first().click();
 await p.locator('input[type=file]').first().setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aMioAAAAASUVORK5CYII=','base64')});
 await p.locator('.risk-photo img').first().waitFor();await btn('임시저장').click();await p.getByText('저장했습니다.',{exact:true}).waitFor();
 assert.equal(await p.locator('.risk-photo img').count(),1);
 const key={siteId:'qa-site',kind:'initial',period:'initial',templateId:'office',folderRevision:1};
 const data=await invoke('field',{...key,action:'platform_risk_open'});
 await invoke('field',{...key,action:'platform_risk_save',revision:0,content:setup.fill(data.document.content),state:'submit'});
 for(const [role,label] of [['safety','안전관리자 승인'],['executive','사장 최종결재'],['manager','최종 평가표 보기']]){
  await mount(role);await p.locator('[data-risk-kind=initial]').click();await p.locator('[data-risk-template=office]').click();
  await btn(label).waitFor();assert.equal(await p.locator('.risk-paper').count(),0);
  await btn(label).click();
  if(role!=='manager')await p.getByText(label+' 처리했습니다.',{exact:true}).waitFor();
 }
 await p.locator('.rf-output .risk-paper').first().waitFor();await fits();
 assert.equal(await p.locator('.rf-output .risk-paper').count(),1);
 assert.equal(await p.locator('.rf-output :is(input,textarea,select)').count(),0);
 await p.evaluate(()=>{window.print=()=>window.printed=true});
 await btn('출력하기').click();await p.waitForFunction(()=>window.printed);
 assert.equal(await p.locator('#risk-print-page .risk-paper').count(),1);
 assert.equal(await p.locator('#risk-print-page .risk-paper [data-cell="D3"]').first().textContent(),'QA 가상 사업장');
 const pdf=await p.pdf({preferCSSPageSize:true,printBackground:true,...(process.env.SAVE_QA?{path:'../risk-qa.pdf'}:{})});
 assert.ok(pdf.length>10000);
 await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
 // Exercise the real six-field handler against the isolated fixture.
 const rules=async role=>{await mount(role);await p.locator('[data-risk-kind=rules]').click();await p.locator('.rf-board').waitFor()};
 await mount('safety');await p.locator('.org-back').click();await p.locator('.rf-rule-common').click();await p.locator('[data-rule-field=scope]').waitFor();await fits();
 const checkHeader=async(container,name)=>{
  const sheets=p.locator(container+' .rf-rule-page');
  assert.equal(await sheets.count(),2);
  const header=await sheets.first().locator('svg > text').allTextContents();
  assert.deepEqual(header.slice(2,5),[name,'2027-01-01','2027-01-01']);
  assert((await sheets.last().locator('.rf-stamp').first().textContent()).startsWith(name+' '));
 };
 await checkHeader('.rf-reg-editor','이앤엘 전 사업장');
 await btn('개정안 인쇄 / PDF').click();
 await p.locator('#risk-print-page .rf-rule-page').nth(1).waitFor({state:'attached'});
 await checkHeader('#risk-print-page','이앤엘 전 사업장');
 if(process.env.SAVE_QA)await p.pdf({path:'../common269.pdf',preferCSSPageSize:true,printBackground:true});
 await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
 const field=k=>p.locator('[data-rule-field="'+k+'"]');
 const pages=p.locator('.rf-reg-editor .rf-rule-page');
 assert.equal(await pages.count(),2);
 assert(await pages.evaluateAll(([one,two])=>two.getBoundingClientRect().top>one.getBoundingClientRect().bottom));
 assert.match(await field('purpose').inputValue(),/수급인의 평가 결과.*개선.*\n.*공동 평가.*양측/);
 assert.match(await field('roles').inputValue(),/사업장별로 실질적인 총괄관리자를 지정/);
 const people=await field('people').inputValue();
 assert.match(people,/순회점검.*경우에만 면담·설문.*기록/);
 await field('people').fill('참여'.repeat(800));
 await btn('개정안 인쇄 / PDF').click();
 assert.match(await p.locator('.rf-page-warning').innerText(),/2쪽 분량/);
 assert.equal(await p.locator('#risk-print-page').count(),0);
 await field('people').fill(people);
 assert.equal(await p.locator('.rf-overflow').count(),0);
 const original=await field('scope').inputValue();
 await field('scope').fill('검수');await btn('2027년 개정안 불러오기').click();
 assert.equal(await field('scope').inputValue(),original);
 await field('scope').fill(original+' 검수');
 const values=await p.locator('[data-rule-field]').evaluateAll(xs=>xs.map(x=>x.value));
 const modal=p.locator('dialog.rf-sign-entry[open]');
 const actual=role=>p.locator('.rf-rule-page [data-mark='+role+']').first();
 const sample=role=>modal.locator('[data-mark='+role+']');
 const inkOf=node=>node.locator('polyline').evaluateAll(lines=>lines.map(line=>line.getAttribute('points')));
 async function sizeCheck(role){
  for(const [width,height] of [[320,540],[390,844],[568,320],[844,390],[820,1024],[1440,900]]){
   await p.setViewportSize({width,height});
   await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const result=await modal.evaluate(d=>{
    const rect=el=>el.getBoundingClientRect();
    return {overflow:d.scrollWidth-d.clientWidth,scroll:d.scrollHeight-d.clientHeight,
     covered:document.elementFromPoint(1,1)===d,backdrop:getComputedStyle(d,'::backdrop').backgroundColor,
     all:[d.querySelector('.rf-sign-preview svg'),...Array.from(d.querySelectorAll('[data-style],.rf-sign-buttons button,.enl-pen-manual button,.enl-pen-canvas')).filter(el=>el.offsetWidth>0)].every(el=>rect(el).top>=0&&rect(el).bottom<=innerHeight+1&&rect(el).width>0)};
   });
   assert.ok(result.overflow<=2&&result.scroll<=2&&result.covered&&result.all,role+' '+width+' '+JSON.stringify(result));
   assert.match(result.backdrop,/rgba\(23, 25, 29, 0\.76\)/);
  }
 }
 async function draw(role){
  await p.locator('.rf-sign-cell').click();
  await modal.waitFor();
  const first=modal.locator('[data-style="1"]');
  if(!templates.has(({author:'safety',chief:'field',approval:'executive'})[role])){
   await first.click();
   const pad=modal.locator('.rf-rule-ink'),r=await pad.boundingBox();
   await p.mouse.move(r.x+10,r.y+10);await p.mouse.down();await p.mouse.move(r.x+112,r.y+68,{steps:10});await p.mouse.up();
   const raw=await inkOf(sample(role));
   await btn('자필서명 저장').click();await first.locator('canvas').waitFor();
   assert.deepEqual(await inkOf(sample(role)),raw);
   await btn('취소').click();
   assert.deepEqual(await inkOf(actual(role)),[]);
   await p.locator('.rf-sign-actions .rf-sign-open').click();
  }
  await first.locator('canvas').waitFor();await first.click();
  await btn('서명 적용').click();
  assert.match(await modal.locator('.rf-sign-error').innerText(),/동의/);
  await modal.locator('.rf-rule-consent input').check();
  let prev=[];
  for(const style of [1,2,3,4]){
   await modal.locator('[data-style="'+style+'"]').click();
   const selected=await inkOf(sample(role));
   assert.ok(selected.length);assert.notDeepEqual(selected,prev);
   assert.deepEqual(await inkOf(actual(role)),[],'selection must not submit or apply yet');
   prev=selected;
  }
  await sizeCheck(role);
  if(role!=='approval'){
   await btn('직접 서명').click();await sizeCheck(role);await p.setViewportSize({width:390,height:844});
   const pad=modal.locator('.rf-rule-ink');const r=await pad.boundingBox();
   await p.mouse.move(r.x+14,r.y+14);await p.mouse.down();await p.mouse.move(r.x+98,r.y+65,{steps:14});
   await p.waitForFunction(()=>document.querySelector('.rf-sign-entry [data-mark] polyline')?.getAttribute('points').length>18);
   await p.mouse.move(r.x+180,r.y+22,{steps:10});await p.mouse.up();
  }
  const checked=await inkOf(sample(role));assert.ok(checked.length);
  await btn('서명 적용').click();await modal.waitFor({state:'detached'});
  assert.deepEqual(await inkOf(actual(role)),checked);
  await p.locator('.rf-sign-actions .rf-sign-open').click();await btn('서명 선택 4종').click();
  await modal.locator('[data-style="2"]').click();await p.keyboard.press('Escape');
  assert.deepEqual(await inkOf(actual(role)),checked,'cancel preserves applied ink');
 }
 await draw('author');
 await field('people').fill(people+' 검수 수정');
 await field('people').fill(people);
 assert.deepEqual(await inkOf(actual('author')),[]);
 await field('scope').fill(original+' 검수');
 await draw('author');
 const request=btn('사장님께 전자서명 요청'),save=btn('실시규정 저장');
 assert.ok(await request.isDisabled());
 const signature=await inkOf(actual('author'));
 await save.click();await p.getByText(/저장 완료 · 작성자 서명 포함/).waitFor();
 await rules('executive');assert.equal(await p.locator('.rf-rule-copy').count(),0);
 await rules('safety');await field('scope').waitFor();
 assert.equal(await field('scope').inputValue(),original+' 검수');
 assert.deepEqual(await inkOf(actual('author')),signature);
 assert.ok(await request.isEnabled());await fits();
 await request.click();await p.locator('summary').filter({hasText:/제1판 · 사장 승인 대기/}).waitFor();
 await rules('field');assert.equal(await p.locator('.rf-box').count(),0);
 await rules('executive');assert.match(await p.locator('.rf-box:not(.rf-rule-status)').innerText(),/검수/);
 await checkHeader('.rf-rule-copy','QA 가상 사업장');
 await p.locator('[data-mark=author] polyline').first().waitFor({state:'attached'});
 await draw('approval');await btn('공통규정 승인').click();
 await p.locator('summary').filter({hasText:/제1판 · 현장 배포 대기/}).waitFor();
 const release=btn('현장 배포 및 현장소장 서명 요청');
 assert.equal(await release.count(),0);
 await rules('field');assert.equal(await p.locator('.rf-box').count(),0);
 await rules('safety');await release.waitFor();await fits();
 assert.equal(await p.locator('.rf-rule-copy [data-mark]:has(polyline)').count(),2);
 cancelRelease=true;await release.click();assert.ok(await release.isVisible());
 assert.equal((await f.db.query('select decision from private.enl_risk_rules')).rows[0].decision,'awaiting_release');
 cancelRelease=false;await release.click();await p.locator('summary').filter({hasText:/제1판 · 시행 중/}).waitFor();
 assert.equal(await release.count(),0);
 await rules('field');await checkHeader('.rf-rule-copy','QA 가상 사업장');await p.locator('.rf-box textarea').fill('검수');await draw('chief');
 await btn('현장소장 전자서명 제출').click();
 await p.getByText(/현장 확인 ·/).waitFor();
 await mount('field');
 assert.equal(await p.locator('[data-risk-kind][aria-current=step]').getAttribute('data-risk-kind'),'event');
 await rules('safety');await p.locator('[data-mark=chief] polyline').first().waitFor({state:'attached'});
 assert.equal(await p.locator('.rf-rule-copy [data-mark]:has(polyline)').count(),3);
 await btn('실시규정 인쇄 / PDF').click();
 await p.locator('#risk-print-page [data-mark=chief] polyline').first().waitFor({state:'attached'});
 assert.equal(await p.locator('#risk-print-page [data-mark]:has(polyline)').count(),3);
 assert.equal(await p.locator('#risk-print-page .rf-rule-page').count(),2);
 assert.match(await p.locator('#risk-print-page [data-rule-text=people]').textContent(),/참여 예외/);
 await checkHeader('#risk-print-page','QA 가상 사업장');
 if(process.env.SAVE_QA)await p.pdf({path:'../signed269.pdf',preferCSSPageSize:true,printBackground:true});
 await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
 await p.locator('.rf-rule-revise>summary').click();
 assert.deepEqual(await p.locator('[data-rule-field]').evaluateAll(xs=>xs.map(x=>x.value)),values);
 console.log('PASS 2027 regulation edit, submit, visibility, approval, acknowledgment and revision');
 assert.deepEqual(errors,[]);console.log('PASS mobile/desktop layout, event creation, upload/reopen, real API review, final-only read-only templates and PDF');
 }finally{await b.close();await f.db.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
