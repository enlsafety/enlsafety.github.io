'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),{tab,noOverflow}=require('./field-entry-table-browser.cjs');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const width of [390,1440]){
  const {p,c}=await tab(b,width,'safety',[]);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.waitForFunction(()=>!!currentUser()&&!!window.enlPlatformHome);
  await p.evaluate(()=>{
   const base=window.enlIncidentApi;
   const make=key=>({key,state:'live',roles:['field','manager','safety','executive'],enabled:true,canEnter:true,preview:false,pilots:[]});
   const site={site_id:'s01',site_name:'검수 사업장',folder_name:'검수 사업장',active:true,folder_revision:1,documentStates:{initial:'progress'},pending:[{kind:'initial',period:'initial',template:'office'}]};
   window.enlIncidentApi=async b=>{
    if(b.action==='platform_catalog')return {ok:true,modules:['incident','risk'].map(make),services:['history','approvals','documents'].map(make),revision:1};
    if(b.action==='platform_enter'&&b.key==='approvals')return {ok:true,key:'approvals',state:'live'};
    if(b.action==='inbox_overview')return {ok:true,rows:[]};
    if(b.action==='platform_risk_list')return {ok:true,sites:[site],candidates:[]};
    if(b.action==='platform_risk_open')return {ok:true,site,template:{name:'사무실'},history:[],latestRevision:1,document:{revision:1,state:'draft',content:{target:'QA',evaluator:'QA',phase:'review',rows:[],improvements:[],flow:{}}}};
    return base(b);
   };
   document.querySelector('.platform-hub')?.remove();currentView='platform';window.enlRenderApp(currentUser());
  });
  await p.evaluate(()=>document.querySelector('.platform-hub').activateWorkTab('approvals'));
  await p.locator('[data-view=work]').click();
  const row=p.locator('[data-approval-list] .hub-approval-row').filter({hasText:'검수 사업장'});
  try{await row.click();await p.getByRole('button',{name:'안전관리자 승인',exact:true}).waitFor();await noOverflow(p);await p.goBack();await row.waitFor();assert.deepEqual(errors,[])}
  catch(e){console.log(errors,await p.locator('body').innerText().then(s=>s.slice(-470)));throw e}
  await c.close();
 }
 const {p,c}=await tab(b,390,'field',[]);
 await p.waitForFunction(()=>!!currentUser()&&!!window.enlPlatformHome);
 await p.evaluate(()=>{
  const base=window.enlIncidentApi,link='12345678-1234-1234-1234-123456789012';
  const site={site_id:'s01',site_name:'검수',active:true,documentStates:{rules:'progress'},pending:[{kind:'rules'}]};
  window.enlIncidentApi=async b=>{
   if(b.action==='platform_enter')return {ok:true,key:b.key,state:'live'};
   if(b.action==='platform_catalog')return {ok:true,modules:['incident','risk'].map(key=>({key,state:'live',roles:['field'],enabled:true,canEnter:true})),services:[],revision:1};
   if(b.action==='platform_risk_list')return {ok:true,sites:[site],candidates:[]};
   if(b.action==='platform_risk_rule_list'&&b.link===link&&b.siteId==='s01')return {ok:true,rules:[{revision:1,body:{method:'QA'},decision:'approve',author:'QA'}],acks:[],chief:true,consent:'검수'};
   return base(b);
  };
  sessionStorage.setItem('enl.rule.request',link);
  document.querySelector('.platform-hub')?.remove();currentView='platform';window.enlRenderApp(currentUser());
 });
 await p.locator('.rf-rule-ink').waitFor({timeout:5000});await noOverflow(p);
 assert.equal(await p.evaluate(()=>sessionStorage.getItem('enl.rule.request')),null);
 await c.close();console.log('PASS field rule notification opens assigned regulation for signature');
 console.log('PASS integrated home risk approval and direct review for mobile and desktop');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
