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
    async function open(role,siteId='qa-site'){
      await page.goto('http://localhost/'+role);
      await page.addStyleTag({path:'organization.css'});
      for(const path of ['risk-editor.js','document-photo-viewer.js','organization.js'])await page.addScriptTag({path});
      await page.evaluate(async ({role,siteId})=>{
        const org=enlOrganization(document.querySelector('main'),{role},body=>api(role,body),()=>true);
        org.catalog({enabled:true,state:'live',canEnter:true});await org.open(siteId);
        window.print=()=>{window.didPrint=true;window.dispatchEvent(new Event('afterprint'));};
      },{role,siteId});
      await page.locator('.org-document-card').first().click();await page.locator('.org-paper').waitFor();
    }
    const btn=name=>page.getByRole('button',{name,exact:true});
    await open('field');
    const visibleSteps=()=>page.locator('.org-flow-step:visible').evaluateAll(items=>items.map(item=>item.dataset.step));
    const upcoming=()=>page.locator('.org-chart-upcoming li:visible').allTextContents();
    const remaining=['2단계 조직도 저장','3단계 출력','4단계 출력물 사진 제출','5단계 안전관리자 승인'];
    async function checkStepBoxes(){
      assert.ok(await page.locator('.org-flow-guidance').evaluate(el=>{
        const style=getComputedStyle(el);
        return style.borderWidth==='3px'&&style.borderRadius==='9px'&&el.scrollWidth<=el.clientWidth+1;
      }),'instruction box has four equal borders');
      const boxes=page.locator('.org-chart-progress li:visible,.org-flow-step:visible,.org-chart-upcoming li:visible');
      assert.equal(await boxes.count(),5);
      const bounded=await boxes.evaluateAll(rows=>rows.every((row,i)=>{
        const css=getComputedStyle(row),rect=row.getBoundingClientRect();
        return ['Top','Right','Bottom','Left'].every(side=>parseFloat(css['border'+side+'Width'])>=3&&css['border'+side+'Style']==='solid')
          &&(!i||rows[i-1].getBoundingClientRect().bottom<rect.top)&&row.scrollWidth<=row.clientWidth;
      }));
      assert.ok(bounded,'five separate bordered stages fit the workflow');
    }

    const goal=page.locator('.org-chart-field-goal');
    const completed=()=>page.locator('.org-chart-progress li:visible strong').allTextContents();
    const labels=['1단계 현장 책임자 직책과 성명 입력 완료','2단계 조직도 저장 완료','3단계 출력 완료','4단계 출력물 사진 제출 완료','5단계 안전관리자 승인 완료'];
    assert.deepEqual(await completed(),[]);
    assert.match(await goal.innerText(),/현장 업무는 4단계 사진 제출까지/);
    assert.ok(await page.getByRole('heading',{name:'조직도 진행 순서 (총 5단계)'}).isVisible());
    assert.deepEqual(await visibleSteps(),['1']);
    assert.deepEqual(await upcoming(),remaining);
    await checkStepBoxes();
    assert.equal(await page.locator('.org-rail').isVisible(),false);
    assert.ok(await page.locator('.org-chart-header').evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('.org-workflow').getBoundingClientRect().top));
    await page.setViewportSize({width:1440,height:900});
    assert.ok(await page.locator('.org-workflow').evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('.org-chart-detail').getBoundingClientRect().top));
    assert.equal(await page.locator('.org-next').getAttribute('name'),'lead');
    assert.equal(await btn('조직도 저장').count(),0);
    await page.locator('[name=lead]').fill('검수 소장');
    assert.equal(await page.locator('.org-next').getAttribute('name'),'supervisor');
    await page.locator('[name=supervisor]').fill('검수 감독자');
    assert.deepEqual(await visibleSteps(),['2']);
    assert.deepEqual(await completed(),labels.slice(0,1));
    assert.deepEqual(await upcoming(),remaining.slice(1));
    await checkStepBoxes();
    await page.locator('[name=lead]').fill('   ');
    assert.deepEqual(await visibleSteps(),['1']);
    await page.locator('[name=lead]').fill('검수 소장');
    assert.equal(await page.locator('.org-next').innerText(),'조직도 저장');
    await btn('조직도 저장').click();
    await btn('출력하기').waitFor();
    assert.deepEqual(await visibleSteps(),['3']);
    assert.deepEqual(await upcoming(),remaining.slice(2));
    await checkStepBoxes();
    assert.deepEqual(await completed(),labels.slice(0,2));
    await page.setViewportSize({width:390,height:844});
    await open('field');
    assert.deepEqual(await completed(),labels.slice(0,2));
    await page.locator('[name=lead]').fill('수정 중');
    assert.deepEqual(await completed(),labels.slice(0,1));
    assert.deepEqual(await visibleSteps(),['2']);
    await open('field');
    await btn('출력하기').click();await page.waitForFunction(()=>window.didPrint);
    await btn('출력물 사진 제출').waitFor();
    assert.deepEqual(await visibleSteps(),['4']);
    assert.deepEqual(await upcoming(),remaining.slice(3));
    const requested=[...labels.slice(0,2),'3단계 출력 요청 완료'];
    assert.deepEqual(await completed(),requested);
    await open('manager');
    await btn('출력하기').click();
    await page.getByText('현장 담당자 또는 안전관리자의 출력물 사진 제출을 기다리고 있습니다.').waitFor();
    assert.equal(await btn('출력물 사진 제출').count(),0);
    await open('field');
    assert.deepEqual(await visibleSteps(),['4']);
    assert.deepEqual(await completed(),requested);
    await page.evaluate(()=>sessionStorage.clear());
    await open('field');
    await btn('이미 출력한 서류 사진 제출').click();
    assert.deepEqual(await completed(),labels.slice(0,3));
    const chooser=page.waitForEvent('filechooser');await btn('출력물 사진 제출').click();
    const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=40;c.height=60;return c.toDataURL().split(',')[1];});
    await (await chooser).setFiles({name:'검수.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await page.locator('.org-evidence img').waitFor();
    assert.deepEqual(await visibleSteps(),['5']);
    assert.deepEqual(await upcoming(),[]);
    assert.deepEqual(await completed(),labels.slice(0,4));
    assert.match(await goal.innerText(),/현장 업무 완료.*안전관리자 승인 대기/);
    await page.setViewportSize({width:1440,height:900});
    for(const role of ['manager','executive']){
      await open(role);
      assert.deepEqual(await visibleSteps(),['5']);
      assert.equal(await btn('확인완료').count(),0);
      assert.equal(await page.locator('input.org-inline').count(),0);
      assert.ok(await btn('저장본 출력').isEnabled());
    }
    await open('safety');assert.ok(await btn('확인완료').isDisabled());
    await page.locator('.org-evidence input[type=checkbox]').check();await btn('확인완료').click();
    await page.getByText('이번 반기 확인완료',{exact:true}).waitFor();
    assert.deepEqual(await visibleSteps(),[]);
    assert.deepEqual(await completed(),labels);
    await checkStepBoxes();
    assert.deepEqual(await upcoming(),[]);
    assert.equal(await goal.innerText(),'전체 5단계 완료');
    assert.ok(await btn('저장본 출력').isEnabled());
    await page.locator('.org-back').click();
    assert.equal(await page.locator('.org-rail').count(),0);
    await open('safety','other-site');
    await page.locator('[name=lead]').fill('검수 소장');await page.locator('[name=supervisor]').fill('검수 감독자');
    await btn('조직도 저장').click();
    await btn('출력하기').click();
    await btn('출력물 사진 제출').waitFor();
    const safetyChooser=page.waitForEvent('filechooser');await btn('출력물 사진 제출').click();
    await (await safetyChooser).setFiles({name:'조직도.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await page.locator('.org-evidence img').waitFor();
    assert.deepEqual(await visibleSteps(),['5']);
    assert.ok(await btn('확인완료').isDisabled());
    await page.locator('.org-evidence input[type=checkbox]').check();await btn('확인완료').click();
    await page.getByText('이번 반기 확인완료',{exact:true}).waitFor();
    const records=await f.db.query("select actor_id,confirmed,review_event,photo_revision from private.enl_org_charts where site_id='other-site' order by revision");
    assert.deepEqual(records.rows.map(r=>[r.actor_id,r.confirmed,r.review_event,r.photo_revision]),[
      ['qa-safety',false,null,null],['qa-safety',true,null,2],['qa-safety',true,'approve',2]
    ]);
    console.log('PASS chart layout, save, print, photo submission, review, approved state and folder navigation');
  }finally{await browser.close();await f.db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
