'use strict';
const {tab,cases}=require('./field-entry-table-browser.cjs'),{chromium}=require('playwright'),assert=require('node:assert/strict');
const site={site_id:'s01',site_name:'가람CC',site_type:'코스현장',active:true,manager_name:'검수 소장',manager_phone:'01000000000',clerk_name:'서무1',clerk_phone:'01000000001'};
const list=['현장소장','서무','서무','일반근로자'].map((job_title,n)=>({job_title,active:true,access_role:n<3?'field':'worker',site_id:'s01',name:n?job_title+n:'검수 소장',phone:'0100000000'+n,personnel_id:'qa'+n,duties:n?[]:['supervisor'],employment_type:'상용직'}));
async function check(browser,width,role){
 const {c,p}=await tab(browser,width,role,cases.map(i=>({...i,approvedAt:'2026-11-20T09:00:00Z'})));
 const errors=[],calls=[],dialogs=[],comments=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',async d=>{dialogs.push(d.message());await d.accept()});
 p.setDefaultTimeout(5500);
 let retry=role==='manager';
 await p.route('**/functions/v1/**',async route=>{
  const r=route.request();if(r.method()!=='POST')return route.fallback();
  const b=r.postDataJSON(),action=b.action;
  calls.push(b);
  let json={ok:true};
  if(action==='site_list')json.sites=[site];
  else if(action==='personnel_pull')json.personnel=list;
  else if(action==='site_upsert')json.site=b.site;
  else if(action==='personnel_upsert')json.person=b.person;
  else if(action==='password_reset_safety')json.target=b.target;
  else if(action==='comment_list'){
   if(retry){retry=false;return route.fulfill({status:503,json:{ok:false}})}
   json.comments=comments;
  }else if(action==='comment_add'){
    json.comment={comment_id:'comment'+comments.length,author_id:b.actor.id,author_name:'검수',author_role:'manager',body:b.body,created_at:new Date().toISOString(),safety_status:'new'};
    comments.push(json.comment);
  }else if(action==='delete'){json.deleted=true}
  else return route.fallback();
  return route.fulfill({json});
 });
 const open=async()=>{await p.evaluate(()=>window.enlRenderSiteAdmin411(document.getElementById('view'),currentUser()));await p.click('[data-sa415-site="s01"]');await p.waitForSelector('[data-sa415-person="qa0"]')};
 try{
  if(role==='safety'){
   await open();
   await p.locator('.sa415-person .enl420-reset').first().waitFor();
   assert.equal(await p.locator('.sa415-person .enl420-reset').count(),3);
   await p.locator('.sa415-person .enl420-reset').first().click();
   for(const id of ['SafetyProof','TargetNew','TargetNew2'])await p.fill('#enl420'+id,'sample-only');
   await p.click('#enl420SafetyReset button[type=submit]');
   await p.waitForSelector('#enl420SafetyReset',{state:'detached'});
   const reset=calls.find(x=>x.action==='password_reset_safety');
   assert.equal(reset.target.id,'qa0');assert.equal(reset.actorPasswordHash.length,64);assert.ok(reset.deviceSession);
   await open();await p.fill('#sa415Address','검수 주소');
   await p.click('#sa415SiteForm button[type=submit]');await p.waitForSelector('#sa415SiteForm',{state:'detached'});
   assert.equal(calls.find(x=>x.action==='site_upsert').site.address,'검수 주소');
   await open();await p.click('[data-sa415-person="qa2"]');
   await p.fill('#sa415PersonPhone','01077770000');await p.click('#sa415PersonForm button[type=submit]');
   await p.waitForSelector('#sa415PersonForm',{state:'detached'});
   assert.equal(calls.find(x=>x.action==='personnel_upsert').person.personnelId,'qa2');
   assert.ok(!dialogs.some(x=>x.includes('일반근로자로 변경')));
  }else{
   await p.waitForFunction(()=>data.incidents.some(i=>i.id==='sample-1'));
   await p.evaluate(()=>window.enlOpenIncidentReview('sample-1',false,currentUser()));
   await p.getByRole('button',{name:'다시 시도',exact:true}).click();
   for(const text of ['검수 의견1','검수 의견2']){
    await p.fill('#wf412CommentBody',text);await p.click('#wf412CommentForm button');
    await p.locator('.wf412-comment').filter({hasText:text}).waitFor();
    assert.equal(await p.isEnabled('#wf412CommentForm button'),true);
   }
   await p.locator('[data-enl424-comment-delete]').first().click();
   await p.waitForFunction(()=>document.querySelectorAll('.wf412-comment').length===1);
   assert.ok(calls.some(x=>x.action==='delete'));
  }
  assert.deepEqual(errors,[]);console.log('PASS',width,role,dialogs.length);
 }catch(e){console.log(errors,dialogs,calls.map(x=>x.action).slice(-16),(await p.locator('body').innerText()).slice(-300));throw e}
 finally{await c.close()}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXE});
 try{for(const width of [390,1365])for(const role of ['safety','manager'])await check(browser,width,role)}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
