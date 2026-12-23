'use strict';
const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
async function run(b,width,role){
 const {p,c}=await tab(b,width,role,[]);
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
    case 'brief_directory':return send({rows,ready:true,template:'#{성명} 님, #{사업장명} · #{업무구분}\n#{요청사항}\n#{요청일자}'});
    case 'brief_upload':assert.equal(x.media,'pdf');return send({url:base+'upload/sign/sample'});
    case 'brief_send':assert.ok(x.confirmPaid);assert.equal(x.people.length,2);assert.ok(x.people.every(r=>r.stamp&&!r.phone));sends++;return send({id:'demo'});
    case 'brief_inbox':case 'brief_outbox':return send({rows:[item]});
    case 'brief_report':return send({item:{...item,url:base+'sign/test.pdf'},rows:rows.slice(0,2).map((r,i)=>({recipient:r.name,affiliation:r.site,state:i?'failed':'accepted'}))});
    case 'brief_open':opened++;return send({item:{...item,media:role==='worker'?'mp4':'pdf',url:base+'sign/test'}});
    default:return r.abort();
   }
  });
  await p.reload();await p.waitForLoadState('networkidle');
  if(role!=='worker')await p.evaluate(()=>window.enlReturnToPlatform(currentUser()));
  const btn=p.locator('button[data-briefs]').first();
  await btn.waitFor({state:'attached'});
  if(!await btn.isVisible()&&await p.locator('.hub-mobile-menu').isVisible())await p.click('.hub-mobile-menu');
  await btn.click();
  const d=p.locator('.sb-dialog');
  const fit=async()=>{await noOverflow(p);assert.ok(await d.locator('main').evaluate(e=>e.scrollWidth<=e.clientWidth+1))};
  if(role==='safety'){
   await d.locator('select[name=kind]').selectOption('ppe');
   await d.locator('[name=title]').fill(item.title);await d.locator('textarea').fill(item.body);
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
   await d.locator('.sb-result').first().waitFor();assert.equal(sends,1);assert.equal(uploads,1);
   await d.locator('[data-tab=in]').click();
  }else assert.equal(await d.locator('[data-tab=write],form').count(),0);
  await d.locator('.sb-row').first().click();
  await d.locator('article a').waitFor();assert.equal(opened,1);await fit();
  if(role==='worker')assert.equal(await d.locator('video[controls]').count(),1);
  await d.locator('[data-exit]').click();assert.deepEqual(errors,[]);
  console.log('PASS',role,width,'selection/dedup, confirmation, isolated mock upload, inbox and access controls');
 }finally{await c.close()}
}
(async()=>{
 for(const [engine,width,role] of [[chromium,1440,'safety'],[chromium,320,'safety'],[webkit,390,'safety'],[webkit,390,'worker'],[chromium,820,'field'],[chromium,1365,'manager']]){
  const b=await engine.launch();try{await run(b,width,role)}finally{await b.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
