'use strict';
// Local fixtures only. Browser traffic is intercepted by the shared fixture.
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const out=process.env.PRINT_QA_DIR;
const year=new Date().getFullYear()-1;
const cases=Array.from({length:64},(_,i)=>({
  id:'p'+i,siteId:'s0'+(i%4+1),status:i%3?'closed':'reported',
  occurredAt:(i<42?year:year-1)+'-'+String(i%12+1).padStart(2,'0')+'-05',
  category:i%2?'person':'property',eventType:['넘어짐','타구','작업 차량 접촉','끼임','시설물 파손','절단·베임','추락'][i%7],
  reportDetails:{job:['코스관리','시설 점검','조경관리','물류','경기 진행','장비 운전'][i%6],
    medicalCost:i%7?671900:null,repairCost:i%7?128000:null,damageParty:i%5?'general':'customer'},
  summary:'PRIVATE-DO-NOT-PRINT',_syncVersion:1
}));
async function run(browser,role,width){
  const {p,c}=await tab(browser,width,role,cases);
  try{
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});
    await p.waitForLoadState('networkidle');
    await p.evaluate(async year=>{
      window.print=()=>{window.printCalls=(window.printCalls||0)+1};
      await window.enlIncidentPullNow(false);
      const api=window.enlIncidentApi;
      window.enlIncidentApi=async b=>b.action==='platform_analysis_target_get'?
        {ok:true,baselineKey:'fixture',baseline:{count:42,cost:11300000},record:{content:{baseline:{count:42,cost:11300000},inputs:{mode:'direct',targetCount:32,targetCost:9040000},targets:{count:32,cost:9040000}}}}:api(b);
      currentView='stats';window.enlRenderApp(currentUser());
    },year);
    await p.locator('#stats426Year').selectOption(String(year));
    assert.equal(await p.locator('.management-points').count(),0);
    assert.equal(await p.evaluate(()=>typeof window.ENLManagementPoints),'undefined');
    const button=p.locator('#view .incident-print');
    async function check(name,multiple=false){
      if(role==='manager'){await p.waitForTimeout(120);assert.equal(await button.count(),0);return}
      await button.waitFor();await noOverflow(p);
      const plan=name==='analysis'||name==='filter';
      if(out&&name==='analysis')await p.locator('.analysis-strategy').screenshot({path:out+'/goals-'+width+'.png'});
      if(width>900)await button.hover();
      if(out)await button.locator('..').screenshot({path:out+'/'+name+'-'+width+'.png'});
      await button.click();
      assert.deepEqual(errors,[]);
      const sheets=p.locator('#incident-paper .ip-sheet'),pages=await sheets.count();
      const body=await p.locator('#incident-paper').textContent();
      const entries=await p.locator('.ip-entry:not(.ip-fields)').evaluateAll(nodes=>nodes.map(n=>Array.from(n.children,x=>x.textContent)));
      const expected=plan?0:name==='mixed'?17:name==='continuation'?96:42;
      assert.deepEqual(entries.map(row=>Number(row[0])),Array.from({length:expected},(_,i)=>i+1));
      assert.equal(await p.locator('.ip-fields').count(),pages-1);
      if(!plan)assert.equal(await sheets.nth(1).locator('.ip-grid').count(),1);
      assert.deepEqual(await p.locator('[data-ip-page]').allTextContents(),Array.from({length:pages},(_,k)=>(k+1)+' / '+pages));
      assert.ok(multiple?pages>=2:pages===(plan?1:2));
      assert.doesNotMatch(body,/고위험 사업장 발생분|담당 업무|◆/);
      if(name==='stats'){
        const names=entries.map(x=>x[1].split(' · ')[0]).filter(Boolean);
        assert.equal(names.length,4);assert.deepEqual(names,[...names].sort(new Intl.Collator('ko-KR',{numeric:true}).compare));
        for(let j=1;j<entries.length;j++)if(!entries[j][1])assert.ok(entries[j-1][2]>=entries[j][2]);
        assert.equal(entries.filter(x=>x[3]==='고객').length,9);
        assert.equal(entries.filter(x=>x[6]==='종결').length,28);
        assert.equal(entries.filter(x=>x[5]==='미확인').length,6);
      }
      assert.ok(body.includes(year+'년')&&!body.includes('PRIVATE-DO-NOT-PRINT'));
      assert.doesNotMatch(body,/핵심 관리 포인트|우선 관리 사업장/);
      if(name==='continuation'){
        assert.ok(pages>=4);
        const names=entries.map(x=>x[1]).filter(Boolean);
        assert.equal(names.length,pages-1);
        assert.ok(names.every(x=>x===names[0]&&x.includes('96건')));
        assert.equal(await p.locator('.ip-entry img').count(),0);
      }
      if(name==='mixed'){
        assert.ok(entries.map(row=>row[1]).filter(Boolean).at(-1).includes('종료 사업장'));
        assert.deepEqual((await p.locator('.ip-bars b').allTextContents()).slice(0,3),['8','9','0']);
        assert.equal(await p.locator('.ip-row.ip-high').count(),1);
        assert.equal(await p.locator('.ip-row.ip-warning').count(),1);
        assert.match(await p.locator('.ip-row.ip-high').textContent(),/고위험.*5건/);
        assert.match(await p.locator('.ip-row.ip-warning').textContent(),/주의.*4건/);
        assert.equal(await p.locator('.ip-months .ip-high').count(),0);
      }
      if(name==='analysis'){
        assert.equal(await p.locator('.ip-plan .ip-flag.ip-high').count(),3);
        assert.equal(await p.locator('.ip-plan .ip-flag').first().evaluate(el=>getComputedStyle(el).color),'rgb(171, 25, 40)');
      }
      if(name==='stats')assert.match(body,/전체 사고42건.*대인17건.*대물16건.*고객9건/s);
      if(name==='analysis')assert.match(body,/32건 이하.*9,040,000원 이하/s);
      if(plan){
        assert.equal(await p.locator('.strategy-site-list,.ip-register').count(),0);
        assert.equal(await p.locator('.ip-plan').count(),3);
        assert.match(body,/저장 목표/);
      }
      if(name==='analysis'){
        assert.match(body,/20건 증가.*32건 이하.*10건 감소 필요 · 23.8%/s);
        assert.match(body,/5,358,200원 감소 필요/);
      }
      if(name==='filter')assert.match(body,/실적.*11건.*실적보다 21건 높은 상한/s);
      console.log(role,width,name,pages,await sheets.evaluateAll(ns=>ns.map(n=>[n.scrollWidth,n.scrollHeight])));
      const pdf=await p.pdf({preferCSSPageSize:true,printBackground:true});
      if(out)fs.writeFileSync(out+'/'+name+'-'+width+'.pdf',pdf);
      assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,pages);
      assert.equal(await p.locator('#incident-paper').count(),0);
      assert.equal(await button.count(),1);
    }
    await check('stats');
    await p.locator('[data-shell-view="analysis"]').click();
    await p.locator('[data-analysis-year]').selectOption(String(year));
    await p.locator('[data-goal-summary]').waitFor();
    await check('analysis');
    if(role==='safety'){
      await p.locator('[data-goal-edit]').click();
      await p.locator('[data-goal-field="targetCount"]').fill('999');
      await button.click();
      assert.match(await p.locator('#incident-paper').textContent(),/32건 이하/);
      await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
      await p.locator('[data-goal-cancel]').click();
      await p.locator('[data-analysis-site]').selectOption('s01');
      await check('filter');
      await p.evaluate(({year,cases})=>{
        window.ENLContracts.setSites([{site_id:'qa-ended',site_name:'종료 사업장',active:false}]);
        const sample=cases.slice(0,17).map((i,k)=>({...i,siteId:k<5?'s01':k<9?'s02':k<11?'s03':'qa-ended',occurredAt:year+(k%2?'-01-04':'-02-04')}));
        window.enlIncidentAnalysisRecords=()=>sample;
        window.enlRenderIncidentStats(document.querySelector('#view'),currentUser(),{year:String(year)});
      },{year,cases});
      await check('mixed');
      await p.evaluate(year=>{
        window.enlIncidentAnalysisRecords=()=>[];
        window.enlRenderIncidentStats(document.querySelector('#view'),currentUser(),{year:String(year)});
      },year);
      // Empty years default back to the current year.
      await button.waitFor();await button.click();
      assert.match(await p.locator('#incident-paper').textContent(),/등록된 사고가 없습니다/);
      assert.equal(await p.locator('.ip-register').count(),0);
      await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
      await p.evaluate(({year,cases})=>{
        const long='현장 안전점검 및 야외작업 통로 정비 시설 관리 시범사업장 '.repeat(3);
        window.enlIncidentAnalysisRecords=()=>cases.map((i,k)=>({...i,eventType:long+k,siteId:long+k,reportDetails:{job:long+k,medicalCost:999999999,repairCost:999999999}}));
        window.enlRenderIncidentStats(document.querySelector('#view'),currentUser(),{year:String(year)});
      },{year,cases});
      await check('long',true);
      await p.evaluate(({year,fixture})=>{
        const more=Array.from({length:96},(_,n)=>({...fixture,id:'multi-'+n,eventType:n===0?'<img src=x>':'넘어짐'}));
        window.enlIncidentAnalysisRecords=()=>[...more,more[3],{...more[0],id:'void',bulkInvalidation:{active:true}},{...more[0],id:'draft',status:'draft'}];
        window.enlRenderIncidentStats(document.querySelector('#view'),currentUser(),{year:String(year)});
      },{year,fixture:cases[0]});
      await check('continuation',true);
      await p.evaluate(()=>{
        const before=window.printCalls,old=currentUser().id;
        currentUser().id='switched';document.querySelector('.incident-print').click();currentUser().id=old;
        if(window.printCalls!==before)throw Error('stale session');
      });
    }
    assert.deepEqual(errors,[]);
  }finally{await c.close()}
}
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROME_BIN});
  try{
    await run(b,'safety',1366);await run(b,'executive',390);await run(b,'manager',768);
    console.log('PASS incident sheets, navigation, authorization and session change');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
