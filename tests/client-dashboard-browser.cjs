'use strict'
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const {tab}=require('./field-entry-table-browser.cjs')
;(async()=>{
 const {project,periods,sections,validate}=await import('../edge-functions/enl-client-dashboard/model.mjs')
 const browser=await chromium.launch(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN,args:['--no-sandbox']}:{}),now='2026-12-30'
 try{
 for(const [width,role] of [[1440,'safety'],[390,'safety'],[820,'safety'],[320,'safety'],[1366,'manager'],[390,'field'],[1366,'executive']]){
 const {p,c,entryUrl}=await tab(browser,width,role,[],true,{deferNavigation:true})
 const errors=[],calls=[],sites=[{id:'s01',name:'가람CC',active:true},{id:'s02',name:'솔빛CC',active:true},{id:'s03',name:'종료CC',active:false}]
 const config={enabled:false,revision:0,code:'',sections,policyRevision:2}
 p.on('pageerror',e=>{if(/sandboxed/.test(e.message)&&/localStorage|serviceWorker/.test(e.message))return;errors.push(e.message);console.error(e.message)})
 await c.route('**/*',async route=>{
  const req=route.request(),b=req.method()==='POST'?req.postDataJSON():null
  if(b?.action==='platform_catalog')return route.fulfill({json:{ok:true,modules:[],services:[],revision:1}})
  if(req.url().includes('/client-view.html?')){
   const template=require('node:fs').readFileSync('client-view.html','utf8')
   return route.fulfill({contentType:'text/html',body:template.replace('</body>','<script>throw Error("unexpected script")</script></body>')})
  }
  if(!req.url().endsWith('/enl-hq-auth/client-dashboard'))return route.fallback()
  calls.push(b)
  const a=b.action
  const site=sites.find(s=>s.id===b.site)
  const result=a==='list'?{sites,periods:periods(now),now}:a==='settings'?{config,monthly:[]}:a==='save'?Object.assign(config,validate(b.input,now)):a==='audit'?{logs:[{at:now,event:'preview'}]}:{result:project({site_name:site.name},site.id==='s02'?{sections:['policy']}:config,[{period:'2026-12',stats:config.stats||{learnDone:20,learnTotal:24,meetingDone:18,meetingTotal:18}}],[{occurredAt:now,actionStatus:'approved'}],{org:{lead:true,supervisor:true,teams:3,period:'2026-2'},policy:{year:2026,effective:'2026-01-01',goals:true},risks:[]},now,()=> 'customer')}
  await route.fulfill({json:{ok:true,...result}})
 })
 await p.goto(entryUrl)
 await p.waitForFunction(()=>!!currentUser()&&!!window.enlPlatformHome)
 await p.evaluate(()=>{document.querySelector('.platform-hub')?.remove();currentView='platform';window.enlRenderApp(currentUser())})
 await p.locator('[data-hub=schedule]').first().waitFor({state:'attached'})
 const menu=p.locator('[data-hub=clientDashboard]')
 if(role!=='safety'){
  assert.equal(await menu.count(),0)
  assert.equal(await p.evaluate(()=>document.querySelector('.platform-hub').activateWorkTab('clientDashboard')),false)
  assert.equal(calls.length,0);console.log(role,'denied');await c.close();continue
 }
 await menu.first().evaluate(b=>b.click())
 const panel=p.locator('[data-list-workspace=clientDashboard]')
 await panel.locator('#rows').waitFor()
 assert.equal(calls[0].deviceSession,'a'.repeat(64));assert.equal(calls[0].actor.role,'safety')
 assert.equal(await panel.locator('[data-act=preview]').count(),2)
 const overflow=()=>p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
 assert.ok(await overflow()<3,'list overflows')
 await panel.locator('[data-act=preview]').first().click()
 const frame=panel.frameLocator('iframe')
 await frame.locator('.kpi').first().waitFor()
 const getText=()=>frame.locator('body').innerText()
 assert.match(await getText(),/가람CC/)
 assert.match(await getText(),/3개 팀/)
 assert.doesNotMatch(await getText(),/솔빛CC|예산|법령요지|결재/)
 if(process.env.UI_CAPTURE_DIR)await p.screenshot({path:process.env.UI_CAPTURE_DIR+'/dashboard-'+width+'.png'})
 const over=await frame.locator('body').evaluate(el=>el.scrollWidth-el.clientWidth)
 assert.ok(over<3,'preview overflow '+over)
 await frame.locator('#prev').click();assert.match(await getText(),/미집계/)
 await frame.locator('[data-tab=trend]').click();await frame.locator('[data-tab=docs]').click()
 await panel.locator('#tools select').selectOption('1')
 await frame.locator('#heading').filter({hasText:'솔빛CC'}).waitFor()
 assert.doesNotMatch(await getText(),/가람CC|TBM|사고 유형|안전보건조직/)
 await panel.locator('#back').click()
 await panel.locator('[data-act=settings]').first().click()
 await panel.locator('[name=learnTotal]').fill('10');await panel.locator('[name=learnDone]').fill('9')
 await panel.locator('[value=tbm]').uncheck()
 assert.ok(await overflow()<3,'settings overflow')
 await panel.locator('[value=preview]').click()
 await frame.locator('.kpi').first().waitFor()
 assert.match(await getText(),/90/);assert.doesNotMatch(await getText(),/TBM/)
 await panel.locator('#back').click();await panel.locator('[data-act=audit]').first().click()
 await panel.getByText('관리자 미리보기').waitFor()
 await p.locator('[data-worktab=home]').first().evaluate(b=>b.click())
 await panel.waitFor({state:'hidden'})
 assert.deepEqual(errors,[]);console.log(width,'PASS')
 await c.close()
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
