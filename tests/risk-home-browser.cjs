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
    if(b.action==='platform_risk_list')return {ok:true,sites:[site],candidates:[]};
    if(b.action==='platform_risk_open')return {ok:true,site,template:{name:'사무실'},history:[],latestRevision:1,document:{revision:1,state:'draft',content:{target:'QA',evaluator:'QA',phase:'review',rows:[],improvements:[],flow:{}}}};
    return base(b);
   };
   document.querySelector('.platform-hub')?.remove();currentView='platform';window.enlRenderApp(currentUser());
  });
  const row=p.locator('[data-list=approvals] .hub-approval-row').filter({hasText:'검수 사업장'});
  try{await row.click();await p.getByRole('button',{name:'안전관리자 승인',exact:true}).waitFor();await noOverflow(p);await p.goBack();await row.waitFor();assert.deepEqual(errors,[])}
  catch(e){console.log(errors,await p.locator('body').innerText().then(s=>s.slice(-470)));throw e}
  await c.close();
 }
 console.log('PASS integrated home risk approval and direct review for mobile and desktop');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
