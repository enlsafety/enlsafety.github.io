'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
const setup=require('./risk-setup.cjs');
(async()=>{
 const f=await setup(),b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 const fs=require('node:fs');
 for(const name of ['20261217010000_policy_posters_and_folders','20261120090000_policy_management','20261126000001_policy_photo_only'])await f.db.exec(fs.readFileSync('supabase/migrations/'+name+'.sql','utf8'));
 await f.db.exec("insert into private.enl_policy_posters(document_kind,pdf) values ('policy',decode('255044462d31','hex')),('objectives',decode('255044462d32','hex'))");
 await f.db.exec(`update private.enl_platform_catalog set modules=(select jsonb_agg(case when item->>'key'='policy' then item || '{"roles":["safety","field","manager","executive"],"state":"live","enabled":true,"pilots":[]}'::jsonb else item end) from jsonb_array_elements(modules) item)`);
 await f.db.query("insert into private.enl_org_templates values('v1',$1),('supervisor-appointment-v1',$1)",[require('fs').readFileSync('assets/banners/golf-r86.webp')]);
 for(const [width,role] of [[1440,'safety'],[390,'field'],[320,'manager'],[820,'safety']]){
  const {p,c}=await tab(b,width,role);
  let discard=false,dialogs=0;
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>{dialogs++;return discard?d.accept():d.dismiss()});
  await p.waitForFunction(()=>!!currentUser()&&!!window.enlPlatformHome);
  await p.exposeFunction('docApi',async payload=>{
   delete payload.actor;
   const r=await f.call(role,JSON.parse(JSON.stringify(payload)));
   if(!r.body.ok){console.log(payload.action,r.body.message);throw Error(r.body.message)}
   return r.body;
  });
  await p.evaluate(()=>{
   const base=window.enlIncidentApi;
   const make=key=>({key,state:'live',roles:['field','manager','safety','executive'],enabled:true,canEnter:true,preview:false,pilots:[]});
   window.enlIncidentApi=async b=>{
    if(b.action==='platform_enter')return {ok:true,key:b.key,state:'live'};
    if(b.action==='platform_catalog')return {ok:true,modules:['incident','organization','risk','policy'].map(make),services:['history','approvals','documents'].map(make),revision:1};
    if(/^platform_(org|risk|policy)_/.test(b.action))return docApi(b);
    return base(b);
   };
   document.querySelector('.platform-hub')?.remove();currentView='platform';window.enlRenderApp(currentUser());
  });
  const view=p.locator('.org-panel:not([hidden])');
  const click=async css=>view.locator(css).first().click();
  const wait=async css=>view.locator(css).first().waitFor({timeout:4500});
  const back=()=>p.keyboard.press('Backspace');
  const site='.org-site-card[data-site-id="qa-site"]';
  const sitePalette=()=>view.locator(site).evaluate(card=>{
   const n=card.cloneNode(true);n.style.transition='none';card.after(n);
   const colors=['empty','progress','approved'].map(state=>{n.dataset.status=state;return getComputedStyle(n).backgroundColor});
   n.remove();return colors;
  });
  const focusColors=async(active,other)=>{
   assert.equal(await view.locator(active).count(),1);
   assert.deepEqual(await view.locator(active).evaluate(n=>[getComputedStyle(n).backgroundColor,getComputedStyle(n).borderTopColor]),['rgb(255, 243, 243)','rgb(197, 66, 76)']);
   assert(await view.locator(other).evaluateAll(nodes=>nodes.length>0&&nodes.every(n=>getComputedStyle(n).backgroundColor==='rgb(194, 201, 207)')));
  };
  const open=async key=>{await p.locator('.hub-document-menus [data-hub="feature:'+key+'"]').waitFor({state:'attached'});await p.evaluate(key=>document.querySelector('.platform-hub').activateWorkTab(key),key);await wait(site)};
  const list=async css=>{
   await noOverflow(p);assert.equal(await view.locator('.org-rail').count(),0);
   assert(await view.locator(css).evaluateAll(nodes=>nodes.length>0&&nodes.every((n,i)=>{const r=n.getBoundingClientRect();return r.width>=n.parentElement.clientWidth-3&&(!i||r.top>nodes[i-1].getBoundingClientRect().bottom)})));
  };
  const search=view.getByRole('searchbox',{name:'사업장명 검색'});
  const filter=async()=>{
   const all=await view.locator('.org-site-card').count();
   await search.fill('없는 사업장 이름');assert.equal(await view.locator('.org-site-card').count(),0);
   await view.getByText(/검색 결과가 없습니다/).waitFor();
   await search.fill('qa가 상X');await back();assert.equal(await search.inputValue(),'qa가 상');
   await wait(site);assert.equal(await view.locator('.org-site-card').count(),1);
   await list('.org-site-card');
   await click('.org-site-search button');assert.equal(await view.locator('.org-site-card').count(),all);
   await search.fill('qa가');
  };
  try{
   await open('policy');await filter();await list('.org-site-card');await click(site);await wait('.policy-document-card');await list('.policy-document-card');
   await click('.policy-document-card');await wait('.policy-poster');await p.goBack();await wait('.policy-document-card');await back();await wait(site);
   assert.equal(await search.inputValue(),'qa가');await open('organization');await filter();await list('.org-site-card');
   const palette=await sitePalette();assert.equal(new Set(palette).size,3);
   await click(site);await wait('[data-doc=chart]');await list('.org-document-card');
   await click('[data-doc=chart]');await wait('.org-chart-view');
   await p.goBack();await wait('[data-doc=chart]');
   await open('risk');await filter();assert.deepEqual(await sitePalette(),palette);
   if(process.env.SAVE_QA)await p.screenshot({path:'../sites-'+width+'.png'});
   await click(site);await wait('[data-risk-kind=event]');await list('.org-document-card');
   assert.equal(await view.locator('[data-risk-kind=rules][aria-current=step]').count(),1);
   assert.equal(await view.locator('[data-risk-kind][data-action-state=not-needed]').count(),6);
   await focusColors('[data-risk-kind][aria-current=step]','[data-risk-kind][data-action-state=not-needed]');
   await click('[data-risk-kind=rules]');await wait('.rf-board');await noOverflow(p);
   if(process.env.SAVE_QA)await p.screenshot({path:'../form-'+width+'.png',fullPage:true});
   const fields=view.locator('[data-rule-field]');
   assert.equal(await fields.count(),role==='safety'?9:0);
   if(role==='safety'){
    assert.match(await view.locator('[data-rule-field=when]').inputValue(),/다음 연도부터 매년 1회 이상/);
    assert.match(await view.locator('[data-rule-field=scope]').inputValue(),/전기톱/);
    await p.evaluate(()=>{window.print=()=>{}});
    await view.getByText('개정안 인쇄 / PDF').click();
    await p.locator('#risk-print-page.rf-regulation img').nth(1).waitFor({state:'attached',timeout:3500});
    const pages=p.locator('#risk-print-page.rf-regulation .rf-rule-page');
    assert.equal(await pages.count(),2);
    assert.deepEqual((await pages.first().locator('svg > text').allTextContents()).slice(2,5),['QA 가상 사업장','2027-01-01','2027-01-01']);
    assert.deepEqual(await pages.evaluateAll(nodes=>nodes.map(n=>[n.querySelectorAll('[data-rule-text]').length,n.querySelectorAll('[data-mark]').length])),[[4,3],[5,0]]);
    await p.emulateMedia({media:'print'});
    assert.deepEqual(await pages.evaluateAll(nodes=>nodes.flatMap(n=>[...n.querySelectorAll('[data-rule-text] text')].filter(t=>{
     const b=t.getBBox();return b.x<50||b.x+b.width>537.6||b.y+b.height>764;
    }).map(t=>[t.textContent,t.getBBox().toJSON()]))),[]);
    await p.emulateMedia({media:null});
    if(process.env.SAVE_QA)await p.pdf({path:'../rules-'+width+'.pdf',preferCSSPageSize:true,printBackground:true});
    await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
   }
   await click('.org-back');await wait('[data-risk-kind=event]');
   if(process.env.SAVE_QA)await p.screenshot({path:'../nav-'+width+'.png'});
   await click('[data-risk-kind=initial]');await wait('[data-risk-template=course]');await list('.org-document-card');
   await click('[data-risk-template=office]');await wait('[data-risk-field=target]');await list('[data-rf-step]');
   await focusColors('[data-rf-step][aria-pressed=true]','[data-rf-step][aria-pressed=false]');
   if(process.env.SAVE_QA)await p.screenshot({path:'../editor-'+width+'.png'});
   if(role!=='manager'){
    const input=view.locator('[data-risk-field=target]');await input.fill('QA12');await back();assert.equal(await input.inputValue(),'QA1');
   }
   await click('[data-rf-step="2"]');await click('[data-rf-step="4"]');await back();await wait('[data-risk-field=workers]');
   await p.goBack();await wait('[data-risk-field=target]');
   if(role!=='manager'){
    await p.goBack();await p.waitForFunction(()=>document.querySelector('[data-risk-field=target]')?.value==='QA1');
    assert.equal(dialogs,1);discard=true;
   }
   await back();await wait('[data-risk-template=office]');
   await p.goBack();await wait('[data-risk-kind=event]');
   if(role!=='manager'){
    await click('[data-risk-kind=event]');await wait('.rf-board');await view.getByText('수시평가 새로 작성').click();
    await wait('[data-risk-template=office]');await click('[data-risk-template=office]');await wait('[data-risk-field=target]');
    await p.goBack();await wait('[data-risk-template=office]');await back();await wait('.rf-board');await p.goBack();await wait('[data-risk-kind=event]');
   }
   await back();await wait(site);assert.equal(await search.inputValue(),'qa가');await p.goBack();await wait('[data-doc=chart]');
   await back();await wait(site);await p.goBack();await p.locator('.platform-hub[data-workspace=policy]').waitFor();
   await p.goBack();await p.locator('.platform-hub[data-workspace=home]').waitFor();
   await p.evaluate(()=>document.querySelector('.platform-hub').activateWorkTab('document:incident'));
   await wait('.org-site-card');await search.waitFor();await list('.org-site-card');await click('.org-site-card[data-site-id=s01]');await wait('.org-back');
   if(await view.locator('.org-document-card').count())await list('.org-document-card');
   await p.goBack();await wait('.org-site-card');await back();await p.locator('.platform-hub[data-workspace=home]').waitFor();
   assert.deepEqual(errors,[]);console.log('PASS',role,width,'one-step navigation, unsaved guard, full-width rows');
  }catch(e){console.log(errors,await p.evaluate(()=>[location.href,history.state,document.querySelector('.platform-hub')?.dataset.workspace,document.querySelector('.org-panel:not([hidden])')?.innerText.slice(0,250)]));throw e}
  finally{await c.close()}
 }
 }finally{await b.close();await f.db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
