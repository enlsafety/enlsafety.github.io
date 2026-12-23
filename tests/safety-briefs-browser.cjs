'use strict';
const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
async function checkCounts(b){
 const p=await b.newPage();
 try{
  await p.setContent('<main></main>');
  await p.evaluate(()=>{
   const user={id:'sample',role:'worker'};
   window.enlCurrentActor=()=>user;
   window.enlDeviceAuth={validFor:()=>true,keyOf:u=>u.id,active:()=>({expires:1})};
   window.mountBriefs=()=>{
    const main=document.querySelector('main');
    main.replaceChildren();window.enlSafetyBriefs.mount(main,user,'',true);
   };
   window.counts=[];
   window.fetch=async(_,opts)=>{
    const {action}=JSON.parse(opts.body);
    if(action==='brief_count')return new Promise(resolve=>counts.push(n=>resolve({ok:n>=0,json:async()=>({ok:n>=0,pending:n})})));
    const item={id:'demo',title:'안내',created_at:'2026-12-23',kind:'ppe'};
    return {ok:true,json:async()=>({ok:true,rows:[item],item})};
   };
  });
  await p.addScriptTag({path:'safety-briefs.js'});
  await p.evaluate(()=>{mountBriefs();mountBriefs();counts[0](-1)});
  await p.evaluate(()=>mountBriefs());
  assert.equal(await p.evaluate(()=>counts.length),2);
  await p.locator('[data-briefs]').click();
  await p.locator('.sb-row').click();
  await p.locator('article').waitFor();
  await p.evaluate(()=>counts[2](0));
  await p.evaluate(()=>counts[1](3));
  assert.equal(await p.locator('.sb-dot').count(),0);
  console.log('PASS retry after count failure and ignore stale count after reading');
 }finally{await p.close()}
}
async function directEntry(b,role){
 const {p,c,entryUrl}=await tab(b,390,role,[],true,{deferNavigation:true});
 const id=crypto.randomUUID(),calls=[],errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 try{
  await p.route('**/functions/v1/**',async r=>{
   const x=r.request().postDataJSON();
   const ok=data=>r.fulfill({json:{ok:true,...data}});
   if(x?.action==='platform_catalog')return ok({modules:['incident','risk'].map(key=>({key,state:'live',roles:[role],enabled:true,canEnter:true})),services:[],revision:1});
   if(x?.action==='platform_risk_list'){
    calls.push('risk');
    return ok({sites:[{site_id:'s01',site_name:'검수',active:true,documentStates:{},pending:[]}],candidates:[]});
   }
   if(x?.action==='brief_open'){
    calls.push(x.id);
    const base=new URL(r.request().url()).origin+'/storage/v1/object/sign/';
    return ok({item:{id,kind:'safety',title:'안내',body:'상세',created_at:'2026-12-23',
     ...(role==='field'?{distribution:{type:'work',work:'risk'}}:{links:['mp4','pdf'].map(media=>({media,url:base+'test.'+media}))})}});
   }
   return r.fallback();
  });
  await p.goto(entryUrl+'?brief='+id);
  if(role==='field')await p.locator('[data-list-workspace=risk]').first().waitFor();
  else{
   await p.locator('.sb-dialog article video').waitFor({state:'attached'});
   assert.equal(await p.locator('.sb-dialog article a').count(),2);
  }
  assert.ok(!p.url().includes(id));
  assert.equal(calls.filter(k=>k===id).length,1);assert.deepEqual(errors,[]);
  console.log('PASS direct entry',role,calls);
 }catch(e){console.log(calls,errors,(await p.locator('body').innerText()).slice(-280));throw e}
 finally{await c.close()}
}

async function run(b,width,role){
 const {p,c,entryUrl}=await tab(b,width,role,[],true,{deferNavigation:true});
 const rows=['이하늘','김가람','이하늘','정수림'].map((name,i)=>({id:'user'+i,group:'phone'+(i%2),stamp:'sample',
   name,site:i===1?'본사':'가상현장',job:i===1?'대리':'사원',role:i===1?'hq_worker':'worker',reason:i===3?'번호 확인 필요':''}));
 const item={kind:'ppe',author_name:'안전관리자',id:'demo',title:'절단방지 보호구 안내',media:'pdf',body:'작업 전 확인하세요.',created_at:'2026-12-23T00:00:00Z'};
 let uploads=0,sends=0,opened=0;const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 try{
  await p.route('**/storage/v1/object/**',r=>{uploads++;return r.fulfill({json:{ok:true}})});
  await p.route('**/functions/v1/enl-incident-notify/briefs',r=>{
   const req=r.request(),x=req.postDataJSON(),send=data=>r.fulfill({json:{ok:true,...data}});
   const base=new URL(req.url()).origin+'/storage/v1/object/';
   assert.ok(x.deviceSession&&x.actor.role===role);
   switch(x.action){
    case 'brief_count':return send({pending:opened?0:1});
    case 'brief_directory':return send({rows,templates:{ppe:{status:'approved',id:'mock',content:'#{수신자명} #{안내사항} #{검토사항}'}},template:'#{성명} 님, #{사업장명} · #{업무구분}\n#{요청사항}\n#{요청일자}'});
    case 'brief_upload':assert.equal(x.media,'pdf');return send({url:base+'upload/sign/sample'});
    case 'brief_send':assert.ok(x.confirmPaid);assert.equal(x.distribution.fields.안내사항,item.title);assert.equal(x.people.length,2);assert.ok(x.people.every(r=>r.stamp&&!r.phone));sends++;return send({id:'demo'});
    case 'brief_inbox':case 'brief_outbox':return send({rows:[item]});
    case 'brief_report':
     if(width===320)return r.fulfill({status:503,json:{ok:false}});
     return send({item:{...item,url:base+'sign/test.pdf'},rows:rows.slice(0,2).map((r,i)=>({recipient:r.name,affiliation:r.site,state:i?'failed':'accepted'}))});
    case 'brief_open':opened++;return send({item:{...item,media:role==='worker'?'mp4':'pdf',url:base+'sign/test'}});
    default:return r.abort();
   }
  });
  await p.goto(entryUrl);await p.waitForLoadState('networkidle');
  if(role==='safety'&&width===1440){
   await p.locator('.sb-prompt').click();
   await p.locator('.sb-dialog [data-tab=in][aria-pressed=true]').waitFor();
   await p.locator('.sb-row').waitFor();
   await p.locator('.sb-dialog [data-exit]').click();
   await p.locator('.sb-dialog').waitFor({state:'detached'});
  }
  if(role!=='worker')await p.evaluate(()=>window.enlReturnToPlatform(currentUser()));
  const btn=p.locator('button[data-briefs]').first();
  await btn.waitFor({state:'attached'});
  if(!await btn.isVisible()&&await p.locator('.hub-mobile-menu').isVisible())await p.click('.hub-mobile-menu');
  await btn.click();
  const d=p.locator('.sb-dialog');
  const fit=async()=>{await noOverflow(p);assert.ok(await d.locator('main').evaluate(e=>e.scrollWidth<=e.clientWidth+1))};
  if(role==='safety'){
   if(width===1440){
    await d.locator('[data-type=video]').click();
    await d.locator('[data-group=worker]').check();
    assert.equal(await d.locator('[data-total]').innerText(),'1명');
    await d.locator('[name=title]').fill('예초 작업');
    for(const key of ['위험요인','안전수칙','영상시간'])await d.locator('[name='+key+']').fill('예시');
    await d.locator('input[value=both]').check();
    for(const [i,mimeType] of ['video/mp4','application/pdf'].entries()){
     await d.locator('input[type=file]').nth(i).setInputFiles({name:'qa.'+mimeType.split('/')[1],mimeType,buffer:Buffer.alloc(48)});
    }
    await d.locator('form .sb-go').click();
    await d.locator('.sb-sample img').waitFor();
    assert.equal(await d.locator('.sb-check input').isDisabled(),true);
    assert.equal(sends+uploads,0);
    await d.locator('.sb-review [data-back]').click();
    await d.locator('[data-type=work]').click();
    assert.equal(await d.locator('[data-total]').innerText(),'0명');
    assert.ok(await d.locator('[data-group=worker]').isDisabled());
    await d.locator('[name=work]').selectOption('risk');
    await p.evaluate(()=>{
     window.qaRevoked=[];const revoke=URL.revokeObjectURL.bind(URL);
     URL.revokeObjectURL=x=>{window.qaRevoked.push(x);revoke(x)};
    });
    for(const change of ['type','tab']){
     await d.locator('[data-type=ppe]').click();
     await d.locator('input[type=file]').setInputFiles({name:'test.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7 preview QA only')});
     const href=await d.locator('[data-local] a').getAttribute('href');
     if(change==='type')await d.locator('[data-type=alert]').click();
     else{await d.locator('[data-tab=out]').click();await d.locator('[data-tab=write]').click()}
     assert.ok(await p.evaluate(url=>window.qaRevoked.includes(url),href));
     assert.equal(await d.locator('input[type=file]').inputValue(),'');
    }
   }
   await d.locator('[data-type=ppe]').click();
   await d.locator('[name=title]').fill(item.title);await d.locator('[name=검토사항]').fill(item.body);
   await d.locator('input[type=file]').setInputFiles({name:'안내문.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7 test document for QA only')});
   await d.locator('input[type=search]').fill('이하늘');await d.locator('[data-add]').click();
   assert.equal(await d.locator('[data-total]').innerText(),'1명');
   await d.locator('input[type=search]').fill('');await d.locator('[name=role]').selectOption('hq_worker');
   await d.locator('.sb-people input').first().check();
   assert.equal(await d.locator('[data-total]').innerText(),'2명');
   await fit();
   if(process.env.SAVE_QA)await p.screenshot({path:'../brief'+width+'.png'});
   await d.locator('form .sb-go').click();assert.equal(sends+uploads,0);
   await fit();assert.ok(await d.locator('[data-send]').isDisabled());
   assert.match(await d.locator('.sb-bubble').innerText(),/절단방지/);
   await d.locator('.sb-check input').check();await d.locator('[data-send]').click();
   if(width===320)await d.getByText(/다시 보내지 말고 발송 내역/).waitFor();
   else await d.locator('.sb-result').first().waitFor();
   assert.equal(sends,1);assert.equal(uploads,1);
   await d.locator('[data-tab=in]').click();
  }else assert.equal(await d.locator('[data-tab=write],form').count(),0);
  await d.locator('.sb-row').first().click();
  await d.locator('article a').waitFor();assert.equal(opened,1);await fit();
  await btn.locator('.sb-dot').waitFor({state:'detached'});
  if(role==='worker')assert.equal(await d.locator('video[controls]').count(),1);
  await d.locator('[data-exit]').click();assert.deepEqual(errors,[]);
  console.log('PASS',role,width,'selection/dedup, confirmation, isolated mock upload, inbox and access controls');
 }finally{await c.close()}
}
(async()=>{
 for(const [engine,width,role] of [[chromium,1440,'safety'],[chromium,320,'safety'],[webkit,390,'safety'],[webkit,390,'worker'],[chromium,820,'field'],[chromium,1365,'manager']]){
  const b=await engine.launch(engine===chromium&&process.env.CHROME_EXE?{executablePath:process.env.CHROME_EXE}:{});try{if(width===1440)await checkCounts(b);await run(b,width,role);if(role==="field"||role==="worker")await directEntry(b,role)}finally{await b.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
