'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {orgFixture}=require('./organization.cjs');

(async()=>{
  const f=await orgFixture(),browser=await chromium.launch({executablePath:process.env.PW_EXECUTABLE||undefined,channel:process.env.PW_CHANNEL||undefined});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.on('dialog',dialog=>dialog.accept());
    await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:'<div id="app"><main data-workspace="organization"></main></div>'}));
    await page.exposeFunction('api',async(role,body)=>{
      const result=await f.call(role,{...body,includeTemplate:false});
      if(!result.body.ok)throw Error(result.body.message);
      if(body.includeTemplate)result.body.template='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840"/>';
      return result.body;
    });
    async function open(role){
      await page.goto('http://localhost/'+role);
      await page.addStyleTag({path:'organization.css'});
      for(const path of ['risk-editor.js','document-photo-viewer.js','organization.js'])await page.addScriptTag({path});
      await page.evaluate(async role=>{
        const org=enlOrganization(document.querySelector('main'),{role},body=>api(role,body),()=>true);
        org.catalog({enabled:true,state:'live',canEnter:true});await org.open('qa-site');
        window.print=()=>{window.didPrint=true;window.dispatchEvent(new Event('afterprint'));};
      },role);
      await page.locator('.org-document-card').first().click();await page.locator('.org-paper').waitFor();
    }
    const btn=name=>page.getByRole('button',{name,exact:true});
    await open('field');
    const visibleSteps=()=>page.locator('.org-flow-step:visible').evaluateAll(items=>items.map(item=>item.dataset.step));
    assert.deepEqual(await visibleSteps(),['1']);
    assert.equal(await page.locator('.org-rail').isVisible(),false);
    assert.ok(await page.locator('.org-chart-header').evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('.org-workflow').getBoundingClientRect().top));
    await page.setViewportSize({width:1440,height:900});
    assert.ok(await page.locator('.org-workflow').evaluate(el=>el.getBoundingClientRect().right<=document.querySelector('.org-chart-detail').getBoundingClientRect().left));
    await page.locator('[name=lead]').fill('검수 소장');await page.locator('[name=supervisor]').fill('검수 감독자');
    await btn('조직도 저장').click();
    await btn('출력하기').waitFor();
    assert.deepEqual(await visibleSteps(),['2']);
    await btn('출력하기').click();await page.waitForFunction(()=>window.didPrint);
    await btn('출력물 준비 완료 → 사진 제출').click();
    assert.deepEqual(await visibleSteps(),['3']);
    const chooser=page.waitForEvent('filechooser');await btn('출력물 사진 제출').click();
    const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=40;c.height=60;return c.toDataURL().split(',')[1];});
    await (await chooser).setFiles({name:'검수.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await page.locator('.org-evidence img').waitFor();
    assert.deepEqual(await visibleSteps(),['4']);
    for(const role of ['manager','executive']){
      await open(role);
      assert.deepEqual(await visibleSteps(),['4']);
      assert.equal(await btn('확인완료').count(),0);
      assert.equal(await page.locator('input.org-inline').count(),0);
      assert.ok(await btn('저장본 출력').isEnabled());
    }
    await open('safety');assert.ok(await btn('확인완료').isDisabled());
    await page.locator('.org-evidence input[type=checkbox]').check();await btn('확인완료').click();
    await page.getByText('이번 반기 확인완료',{exact:true}).waitFor();
    assert.deepEqual(await visibleSteps(),[]);
    assert.equal(await page.locator('.org-chart-progress li').count(),4);
    assert.ok(await btn('저장본 출력').isEnabled());
    await page.locator('.org-back').click();
    assert.ok(await page.locator('.org-rail').isVisible());
    console.log('PASS chart layout, save, print, photo submission, review, approved state and folder navigation');
  }finally{await browser.close();await f.db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
