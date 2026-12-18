'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
// Synthetic XLSX built in memory, no operational roster data.
function fixtureBook(){
 const {crc32,deflateRawSync}=require('node:zlib');
 const cells=[
   ['구분','이름','법인명','부서명','직급/직책','이메일','전화번호','뒷자리'],
   ['1','명부 검수','01_이앤엘','B01_가람','매니저(계)','qa@enlife.co.kr','010-0000-0034','9999'],
   ['2','보호 검수','01_이앤엘','B01_가람','소장','','010-0000-0035','0035']
 ];
 const sheet=cells.map((values,i)=>'<row r="'+(i+5)+'">'+values.map((v,j)=>'<c r="'+String.fromCharCode(65+j)+(i+5)+'" t="inlineStr"><is><t>'+v+'</t></is></c>').join('')+'</row>').join('');
 const parts={
   'xl/workbook.xml':'<workbook xmlns:r="urn:rel"><sheets><sheet name="사원명부" r:id="r1"/></sheets></workbook>',
   'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>',
   'xl/worksheets/sheet1.xml':'<worksheet><sheetData>'+sheet+'</sheetData></worksheet>'
 };
 const files=[],directory=[];let offset=0;
 for(const [name,content] of Object.entries(parts)){
   const raw=Buffer.from(content),data=deflateRawSync(raw),head=Buffer.alloc(30),entry=Buffer.alloc(46);
   head.writeUInt32LE(0x04034b50);head.writeUInt16LE(20,4);head.writeUInt16LE(8,8);head.writeUInt32LE(crc32(raw),14);
   head.writeUInt32LE(data.length,18);head.writeUInt32LE(raw.length,22);head.writeUInt16LE(name.length,26);
   entry.writeUInt32LE(0x02014b50);head.copy(entry,6,4,30);entry.writeUInt32LE(offset,42);
   files.push(head,Buffer.from(name),data);directory.push(entry,Buffer.from(name));offset+=30+name.length+data.length;
 }
 const end=Buffer.alloc(22),central=Buffer.concat(directory);
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(3,8);end.writeUInt16LE(3,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...files,central,end]);
}
(async()=>{
 const browser=await chromium.launch(process.env.CHROME_EXE?{executablePath:process.env.CHROME_EXE}:{});
 try{
 for(const width of [1365,1024,820,390,320])for(const role of ['safety','field']){
  const {p,c}=await tab(browser,width,role);
  const admin=role==='safety',errors=[],imports=[];
  const people=[{personnel_id:'sample-field',site_id:'s01',name:'검수 소장',access_role:'field',job_title:'현장소장',active:true},
    {personnel_id:'test',name:'검수 직원',access_role:'worker',job_title:'일반근로자',active:true,phone:'01000000000',updated_at:'2026-11-10T10:00:00.000Z'},
    {personnel_id:'old',name:'이전 직원',access_role:'worker',job_title:'일반근로자',employment_type:'일용직',active:false}];
  people.push({personnel_id:'other',site_id:'s01',name:'이름이 아주 긴 검수 담당자',access_role:'field',job_title:'서무',active:true});
  let accept=false,retired=0;
  p.on('pageerror',e=>errors.push(e.stack));
  p.on('dialog',d=>d.type()==='confirm'&&!accept?d.dismiss():d.accept());
  await c.route('**/*',async route=>{
    const req=route.request(),b=req.method()==='POST'?req.postDataJSON():null;
    const send=data=>route.fulfill({json:{ok:true,...data}});
    if(b?.action==='platform_catalog')return send({revision:1,modules:[{key:'incident',state:'live'}],services:[{key:'system',state:'live'}]});
    if(b?.action==='platform_duties')return send({duties:[]});
    if(b?.action==='personnel_import'){
      assert.ok(admin);assert.equal(b.rows.length,2);assert.equal(b.rows[1].title,'소장');assert.equal(b.rows[0].phone,'010-0000-0034');
      assert.ok(!JSON.stringify(b).includes('9999'));imports.push(b.mode);
      if(b.mode==='preview')return send({token:'qa-preview',newSites:[{site_id:'s98',site_name:'신설현장'}],result:[{row:6,site:'s01',state:'create',reason:'신규 등록'},{row:7,site:'s98',siteName:'신설현장',newSite:true,state:'create',jobTitle:'현장소장',reason:'신규 등록'}]});
      assert.equal(b.token,'qa-preview');return send({created:2,updated:0,newSites:[{site_id:'s98',site_name:'신설현장'}]});
    }
    if(b?.action==='personnel_pull'){
      if(b.siteId==='s02'){await new Promise(r=>setTimeout(r,320));return send({personnel:[{...people[0],name:'다른 현장'}]})}
      assert.equal(b.siteId,'s01');return send({personnel:people});
    }
    if(b?.action==='personnel_upsert'){
      const x=b.person;assert.equal(x.siteId,'s01');
      let person=people.find(a=>a.personnel_id===x.personnelId);
      if(x.selfEdit){
        assert.equal(person,people[0]);assert.equal(role,'field');
        assert.deepEqual(Object.keys(x).sort(),['employmentType','expectedUpdatedAt','name','personnelId','phone','selfEdit','siteId']);
        Object.assign(person,{name:x.name,phone:x.phone,employment_type:x.employmentType});
        return send({person});
      }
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
  assert.equal(await rows.count(),4);
  assert.equal(await body.locator('[data-retire=sample-field]').count(),admin?1:0);
  assert.equal(await body.locator('[data-retire=old]').count(),0);
  assert.match(await body.innerText(),/010-0000-0000/);
  await noOverflow(p);
  assert.equal(await body.locator('[data-pm434-edit=other]').count(),admin?1:0);
  assert.equal(await body.locator('[data-retire=other]').count(),admin?1:0);
  const bounds=await rows.evaluateAll(rs=>rs.map(r=>[...r.children,r.querySelector('[data-pm434-edit]')].map(el=>{
    if(!el)return null;
    const {x,width}=el.getBoundingClientRect();return [x,width];
  })));
  for(const row of bounds)row.forEach((rect,i)=>{if(rect)assert.deepEqual(rect,bounds[1][i])});
  assert.equal(await p.locator('.staff-import').count(),admin?1:0);
  if(admin&&(width===1365||width===320)){
   const box=p.locator('.staff-import');
   await box.locator('input').setInputFiles({name:'bad.xlsx',mimeType:'application/octet-stream',buffer:Buffer.from('bad')});
   await box.locator('[data-status]').filter({hasText:'xlsx'}).waitFor();
   assert.deepEqual(imports,[]);
   const file=fixtureBook();
   if(width===1365){
     await box.locator('[data-drop]').evaluate((el,raw)=>{
       const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob(raw),c=>c.charCodeAt(0))],'qa.xlsx'));
       for(const type of ['dragenter','dragover','drop'])el.dispatchEvent(new DragEvent(type,{dataTransfer:dt,bubbles:true,cancelable:true}));
     },file.toString('base64'));
   }else await box.locator('input').setInputFiles({name:'qa.xlsx',mimeType:'application/octet-stream',buffer:file});
   await box.locator('[data-state=create]').first().waitFor();
   assert.equal(await box.locator('[data-state=create]').count(),2);assert.match(await box.locator('[data-sites]').innerText(),/신설현장/);
   assert.deepEqual(imports,['preview']);await noOverflow(p);
   await box.locator('[data-apply]').click();
   await box.getByText(/반영 완료/).waitFor();
   assert.deepEqual(imports,['preview','apply']);assert.equal(await p.locator('#registrationSite option[value=s98]').count(),1);
   await box.locator('[data-clear]').click();
  }
  const search=p.locator('[data-name-phone]:visible');
  await search.fill('0100000');assert.equal(await rows.count(),1);await search.fill('');
  if(process.env.SNAP)await p.screenshot({path:'../'+role+width+'.png',fullPage:true});
  if(!admin){
   const mine=body.locator('[data-pm434-edit=sample-field]');
   await mine.click();
   await p.getByText('본인 정보 수정',{exact:true}).waitFor();
   assert.equal(await p.locator('#pm434Delete,#pm434Active').count(),0);
   assert.equal(await p.locator('#pm434Form input[readonly]').inputValue(),'현장소장');
   await p.fill('#pm434Name','새 소장');await p.fill('#pm434Phone','01022223333');
   await p.selectOption('#pm434Employment','상용직');
   await noOverflow(p);
   await p.click('#pm434Form [type=submit]');
   await rows.filter({hasText:'새 소장 (본인)'}).filter({hasText:'010-2222-3333'}).filter({hasText:'상용직'}).waitFor();
   assert.equal(await p.evaluate(()=>currentUser().name),'새 소장');
   assert.equal(await body.locator('[data-retire=sample-field]').count(),0);
   await mine.click();await p.click('#pm434Cancel');
  }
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
  assert.equal(retired,1);assert.equal(people.length,4);
  await body.locator('[data-status]').selectOption('off');assert.equal(await rows.count(),2);
  await body.locator('[data-status]').selectOption('all');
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
