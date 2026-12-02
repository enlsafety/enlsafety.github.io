'use strict';
const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const origin='https://enl-fixture.test';
async function pageFor(browser,role,scenario,width){
 const page=await browser.newPage({viewport:{width,height:880},hasTouch:width<=820,serviceWorkers:'block'});
 page.setDefaultTimeout(9000);
 await page.route('**/*',async route=>{
   const url=new URL(route.request().url()),file=path.join(process.cwd(),url.pathname);
   if(url.origin!==origin||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
   if(url.pathname==='/stable412.html')return route.fulfill({contentType:'text/html',body:fs.readFileSync(file,'utf8').replace('<head>','<head><script src="tests/integrated-home-fixture.js"></script>')});
   return route.fulfill({path:file});
 });
 await page.goto(origin+'/stable412.html?role='+role+'&directory='+scenario);
 const nav=page.locator('.hub-sidebar [data-hub="safetyCard"]');
 await nav.waitFor({state:'attached'});
 if(!await nav.isVisible())await page.locator('.hub-mobile-menu').click();
 await nav.click();return page;
}
(async()=>{
 const engine=process.env.TEST_WEBKIT?webkit:chromium;
 const browser=await engine.launch(engine===chromium&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 try{
  for(const width of [1440,768,390]){
   const p=await pageFor(browser,'safety','all',width);
   const panel=p.locator('.safety-card-panel'),rows=panel.locator('.safety-card-site-group h3'),search=panel.getByRole('searchbox');
   await search.waitFor();assert.deepEqual(await rows.allTextContents(),['숫자','ㄱ','ㅂ','ㅅ']);
   assert.deepEqual(await panel.locator('[data-card-site]').allTextContents(),['3공장','12공장','가온','검수 골프장','까치','비에이비스타','소피아그린']);
   assert.match(await panel.innerText(),/전체 사업장 7곳/);assert.doesNotMatch(await panel.innerText(),/저장/);
   await search.fill('ㅅㅍㅇ');assert.deepEqual(await panel.locator('[data-card-site]').allTextContents(),['소피아그린']);
   await search.fill('에이비');assert.deepEqual(await panel.locator('[data-card-site]').allTextContents(),['비에이비스타']);
   await search.fill('없음');await panel.getByText('검색 결과가 없습니다.').waitFor();await search.fill('');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   const first=panel.locator('[data-card-site="qa-site"]');
   if(width===390)assert.ok((await first.boundingBox()).height>=44);
   await first.click();const change=panel.getByRole('button',{name:'사업장 변경'}),field=panel.locator('[data-card-field="D42"]');
   await field.fill('저장 전 검수');p.once('dialog',d=>d.dismiss());await change.click();
   await p.waitForFunction(()=>history.state?.enlCard?.id==='qa-site');
   assert.equal(await field.inputValue(),'저장 전 검수');p.once('dialog',d=>d.accept());await change.click();await first.waitFor();
   await panel.locator('[data-card-site="second"]').click();await field.waitFor();assert.equal(await field.inputValue(),'');
   assert.equal(await panel.locator('[data-card-field="D6"]').inputValue(),'소피아그린');
   await p.reload();await field.waitFor();assert.equal(await panel.locator('[data-card-field="D6"]').inputValue(),'소피아그린');
   await p.goBack();await first.waitFor();await p.goForward();await field.waitFor();assert.match(await panel.locator('h2').innerText(),/소피아그린/);
   if(width===1440){
    // Release a late response after another site has already painted.
    await p.evaluate(()=>{
     const original=window.enlIncidentApi;
     window.enlIncidentApi=async body=>{
      const result=await original(body);
      if(body.action==='platform_safety_card_open'&&body.siteId==='qa-site')
        await new Promise(resolve=>window.finishDelayedCard=resolve);
      return result;
     };
    });
    await change.click();await first.click();await p.waitForFunction(()=>typeof window.finishDelayedCard==='function');
    assert.equal(await panel.locator('.safety-card-paper').count(),0);
    await p.goBack();await panel.locator('[data-card-site="second"]').click();await field.waitFor();
    await p.evaluate(()=>window.finishDelayedCard());assert.equal(await panel.locator('[data-card-field="D6"]').inputValue(),'소피아그린');
   }
   await p.close();console.log('PASS groups, partial and initial search, compact layout, dirty guard, site isolation, refresh, history',width);
  }
  const p=await pageFor(browser,'field','joint',390),panel=p.locator('.safety-card-panel');
  await panel.locator('[data-card-site="second"]').waitFor();
  assert.deepEqual(await panel.locator('[data-card-site]').allTextContents(),['검수 골프장','소피아그린']);
  assert.equal(await panel.getByRole('searchbox').count(),0);
  await panel.locator('[data-card-site="second"]').click();await panel.locator('[data-card-field="D6"]').waitFor();
  assert.match(await panel.locator('h2').innerText(),/소피아그린/);assert.equal(await p.evaluate(()=>currentUser().siteId),'second');
  await panel.getByRole('button',{name:'사업장 변경'}).click();await panel.locator('[data-card-site="qa-site"]').click();
  await panel.locator('[data-card-field="D6"]').waitFor();assert.equal(await p.evaluate(()=>currentUser().siteId),'qa-site');
  await p.close();console.log('PASS joint membership and authenticated round trip');
  for(const role of ['field','worker']){
   const p=await pageFor(browser,role,'single',390),panel=p.locator('.safety-card-panel');
   await panel.locator('[data-card-field="D6"]').waitFor();assert.equal(await panel.locator('[data-card-site], input[type=search]').count(),0);
   assert.equal(await panel.getByRole('button',{name:'사업장 변경'}).count(),0);
   await p.reload();await panel.locator('[data-card-field="D6"]').waitFor();
   await p.goBack();await p.locator('[data-worktab="home"][aria-current="page"]').waitFor();await p.close();
   console.log('PASS single-site automatic entry, refresh and return to home',role);
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
