'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
(async()=>{
 const browser=await chromium.launch(process.env.CHROME_EXE?{executablePath:process.env.CHROME_EXE}:{});
 try{
 for(const width of [1365,390,320])for(const role of ['safety','field']){
  const {p,c}=await tab(browser,width,role);
  const admin=role==='safety',errors=[];
  const people=[{personnel_id:'chief',name:'검수 소장',access_role:'field',job_title:'현장소장',active:true},
    {personnel_id:'test',name:'검수 직원',access_role:'worker',job_title:'일반근로자',active:true,phone:'01000000000',updated_at:'2026-11-10T10:00:00.000Z'},
    {personnel_id:'old',name:'이전 직원',access_role:'worker',job_title:'일반근로자',employment_type:'일용직',active:false}];
  let accept=false,retired=0;
  p.on('pageerror',e=>errors.push(e.stack));
  p.on('dialog',d=>d.type()==='confirm'&&!accept?d.dismiss():d.accept());
  await c.route('**/*',async route=>{
    const req=route.request(),b=req.method()==='POST'?req.postDataJSON():null;
    const send=data=>route.fulfill({json:{ok:true,...data}});
    if(b?.action==='platform_catalog')return send({revision:1,modules:[{key:'incident',state:'live'}],services:[{key:'system',state:'live'}]});
    if(b?.action==='platform_duties')return send({duties:[]});
    if(b?.action==='personnel_pull'){
      if(b.siteId==='s02'){await new Promise(r=>setTimeout(r,320));return send({personnel:[{...people[0],name:'다른 현장'}]})}
      assert.equal(b.siteId,'s01');return send({personnel:people});
    }
    if(b?.action==='personnel_upsert'){
      const x=b.person;assert.equal(x.siteId,'s01');
      let person=people.find(a=>a.personnel_id===x.personnelId);
      if(!person){person={personnel_id:'new'+people.length};people.push(person)}
      Object.assign(person,{name:x.name,active:x.active,phone:x.phone,employment_type:x.employmentType,access_role:x.accessRole,job_title:x.jobTitle});
      return send({person});
    }
    if(b?.action==='personnel_retire'){
      assert.equal(b.siteId,'s01');assert.equal(b.personnelId,'test');
      assert.equal(b.expectedUpdatedAt,people[1].updated_at);
      people[1].active=false;retired++;return send({retiredId:'test',siteId:b.siteId});
    }
    return route.fallback();
  });
  await p.evaluate(()=>{currentView='platform';renderShell(currentUser())});
  await p.locator('[data-hub=personnel]').waitFor({state:'attached'});
  await p.locator('.platform-hub').evaluate(el=>el.activateWorkTab('personnel'));
  if(admin){
   await p.selectOption('#registrationSite','s02');
   await p.selectOption('#registrationSite','s01');
  }
  const body=p.locator('[data-roster]'),rows=body.locator('.pm434-row');
  await body.locator('[data-pm434-edit=test]').waitFor();await p.waitForTimeout(380);
  assert.equal(await rows.count(),3);
  assert.equal(await body.locator('[data-retire=chief]').count(),admin?1:0);
  assert.equal(await body.locator('[data-retire=old]').count(),0);
  assert.match(await body.innerText(),/010-0000-0000/);
  await noOverflow(p);
  const search=body.locator('input[type=search]');
  await search.fill('0100000');assert.equal(await rows.count(),1);await search.fill('');
  if(process.env.SNAP)await p.screenshot({path:'../'+role+width+'.png',fullPage:true});
  await body.locator('[data-pm434-edit=test]').click();
  const prefix=admin?'#sa415Person':'#pm434';
  const phone=p.locator(prefix+'Phone');
  const type=p.locator(admin?'#sa415Employment':'#pm434Employment');
  await phone.waitFor();
  assert.equal(await type.inputValue(),'');
  await phone.fill('');await phone.pressSequentially('01012345678');
  assert.equal(await phone.inputValue(),'010-1234-5678');
  await phone.fill('021234567');assert.equal(await phone.inputValue(),'02-123-4567');
  await phone.fill('0311234567');assert.equal(await phone.inputValue(),'031-123-4567');
  await phone.fill('01012345678');await type.selectOption('상용직');
  await p.fill(prefix+'Name','이름 수정');
  await p.locator(prefix+'Form [type=submit]').click();
  await rows.filter({hasText:'이름 수정'}).filter({hasText:'상용직'}).waitFor();
  assert.equal(people[1].phone,'010-1234-5678');
  await body.locator('[data-retire=test]').click();assert.equal(retired,0);
  accept=true;await body.locator('[data-retire=test]').click();
  await body.locator('.pm434-row.inactive').filter({hasText:'이름 수정'}).waitFor();
  assert.equal(retired,1);assert.equal(people.length,3);
  await body.locator('select').selectOption('off');assert.equal(await rows.count(),2);
  await body.locator('select').selectOption('all');
  if(admin){
   await p.locator('[data-actions]').getByText('일반근로자 일괄 등록').click();
   await p.selectOption('#sa415BatchEmployment','일용직');
   await p.fill('#sa415NewNames','검수 가,검수 나');await p.click('#sa415AddWorkers');
   await rows.filter({hasText:'검수 나'}).filter({hasText:'일용직'}).waitFor({state:'attached'});
   await p.evaluate(()=>closeModal());
  }else{
   await p.fill('#pm434Name','추가 검수');await p.selectOption('#pm434Employment','일용직');
   await p.click('#pm434Form [type=submit]');
   await rows.filter({hasText:'추가 검수'}).filter({hasText:'일용직'}).waitFor();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS roster',role,width);
  await c.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
