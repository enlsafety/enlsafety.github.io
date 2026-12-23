'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const {tab,noOverflow}=require('./field-entry-table-browser.cjs');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_EXE,args:['--no-sandbox']});
 try{
 for(const [role,width] of [['executive',1440],['manager',390],['executive',320],['manager',820]]){
  const me='sample-'+role,exec=role==='executive';
  const rows=['reported','approved','approved','closed'].map((status,n)=>({
   id:'case'+n,siteId:'s01',status,category:n===0?'person':'property',eventType:'접촉',summary:'검수용 사고',
   occurredAt:'2026-10-20T01:00:00Z',updatedAt:'2026-10-20T01:00:00Z',reportDetails:{incidentHow:'검수'},
   corrective:n>=2?{status:'approved'}:null,_syncVersion:1,photos:[]
  }));
  const a=rows[2].executiveApproval={round:1,state:'pending',signatures:[],roster:[{id:me,name:'검수 임원',position:'상무'},{id:'other',name:'검수 사장',position:'사장'}]};
  const {p,c}=await tab(b,width,role,rows),errors=[],read=new Set();
  p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.dismiss());
  await p.route('**/functions/v1/enl-incident-sync-v411',r=>{
   const req=r.request();if(req.method()!=='POST')return r.fallback();
   const x=req.postDataJSON(),send=obj=>r.fulfill({json:{ok:true,...obj}});
   if(x.action==='pull')return send({incidents:rows,unreadReportIds:rows.filter(i=>!read.has(i.id)).map(i=>i.id),deletedIds:[]});
   if(x.action==='view'){read.add(x.incidentId);return send({viewed:true})}
   if(x.action==='platform_catalog'){
    const make=key=>({key,state:'live',roles:['manager','executive'],enabled:true,canEnter:true,preview:false,pilots:[]});
    return send({modules:[make('incident')],services:['history','approvals','documents'].map(make),revision:1});
   }
   if(x.action==='platform_enter')return send({key:x.key,state:'live'});
   return r.fallback();
  });
  try{
   await p.waitForLoadState('networkidle');
   await p.evaluate(async()=>{
    await window.enlIncidentPullNow(false);
    document.querySelector('.platform-hub')?.remove();currentView='platform';window.enlRenderApp(currentUser());
   });
   await p.waitForSelector('.hub-sidebar [data-hub="feature:incident"] .hub-task-dot',{state:'attached'});
   await p.locator('[data-module="incident"]').first().click();
   await p.locator('.shell411-nav [data-shell-view="stats"]').waitFor();
   const counts=async (total,inc,actions,approvals,closed)=>{
    const want={stats:total,home:total,incidents:inc,actions,'approval-wait':approvals,closed};
    await p.waitForFunction(expected=>Object.entries(expected).every(([k,n])=>{
     const button=document.querySelector('.shell411-nav '+(k==='closed'?'[data-lifecycle-closed]':'[data-shell-view="'+k+'"]'));
     const badges=button?.querySelectorAll('.enl424-nav-count,.exec-tab-count,.enl424-nav-dot');
     return button&&badges.length===(n?1:0)&&(!n||badges[0].textContent===String(n));
    }),want);
    const side=p.locator('.hub-sidebar [data-hub="feature:incident"]');
    assert.equal(await side.locator('.hub-personal-count').count(),0);
    assert.deepEqual(await side.locator('.hub-task-dot').allTextContents(),total?['']:[]);
    assert.deepEqual(await p.locator('[data-worktab="incident"] .hub-personal-count').allTextContents(),total?[String(total)]:[]);
   };
   await counts(4,1,1,1,1);
   await p.click('[data-shell-view="stats"]');await p.waitForSelector('[data-stats-filter="all"] .enl424-nav-count');
   await noOverflow(p);
   for(const view of ['home','stats']){
    await p.click('[data-shell-view="'+view+'"]');
    const cards=p.locator('#view :is(.stats426-card[data-stats-filter],[data-safety-status])');
    if(view==='home'){
      assert.equal(await cards.locator('.enl424-nav-count').count(),0);
      assert.deepEqual(await cards.locator('.task-chip').allTextContents(),['처리 필요 1건','처리 필요 1건']);
      assert.ok(await p.locator('[data-shell-view=report]').isDisabled());
    }else await cards.locator('.enl424-nav-count').first().waitFor();
    assert.ok(await cards.evaluateAll(nodes=>nodes.every(node=>{
      const icon=getComputedStyle(node,'::before'),badge=node.querySelector('.enl424-nav-count');
      if(icon.display==='none'||icon.visibility!=='visible'||icon.backgroundImage==='none')return false;
      if(!badge)return true;
      const r=badge.getBoundingClientRect(),card=node.getBoundingClientRect();
      return getComputedStyle(badge).display.includes('flex')&&r.width>=r.height&&r.left>=card.left&&r.right<=card.right-parseFloat(icon.width)-8&&r.bottom<=node.querySelector('b').getBoundingClientRect().top+1;
    })),view+' badges, labels and pictograms fit');
    if(process.env.SAVE_QA)await p.locator(view==='home'?'.shell411-stat':'.stats426-cards').first().screenshot({path:'../'+view+width+'.png'});
   }
   if(process.env.SAVE_QA){
    await p.locator('.shell411-nav').screenshot({path:'../nav'+width+'.png'});
    await p.locator('[data-stats-filter=all]').screenshot({path:'../stat'+width+'.png'});
   }
   assert.equal(read.size,0);
   const open=async(id,menu)=>{
    await p.click(menu);const row=p.locator('[data-inc-id="'+id+'"],[data-prev-open="'+id+'"],[data-lifecycle-open="'+id+'"]').first();
    await row.click();await p.waitForSelector('#modalRoot .modal');
    await p.locator('#modalRoot [data-approval-sheet]').waitFor();
    assert.equal(await p.locator('[data-hq-readers],[data-reader-person]').count(),0);
    await p.waitForFunction(id=>!window.enlNeedsReportView(id),id);
    await p.evaluate(()=>closeModal());
   };
   await open('case0','[data-shell-view="incidents"]');await counts(3,0,1,1,1);
   await open('case1','[data-shell-view="actions"]');await counts(2,0,0,1,1);
   await open('case2','[data-shell-view="approval-wait"]');await counts(exec?2:1,0,0,exec?1:0,1);
   await open('case3','[data-lifecycle-closed]');await counts(exec?1:0,0,0,exec?1:0,0);
   const pull=async()=>{rows[2]._syncVersion++;await p.evaluate(()=>window.enlIncidentPullNow(false))};
   if(exec){
    a.signatures=[{id:me,decision:'approve'}];await pull();await counts(0,0,0,0,0);
    a.signatures=[];a.roster[0].position='사장';a.roster[1].position='상무';await pull();await counts(0,0,0,0,0);
    a.signatures=[{id:'other',decision:'approve'}];await pull();await counts(1,0,0,1,0);
    a.signatures.push({id:me,decision:'approve'});await pull();await counts(0,0,0,0,0);
   }
   assert.deepEqual(errors,[]);console.log('PASS',role,width,'dashboard, menu, reads, approval turn, zero');
  }catch(e){
   console.log(errors,await p.evaluate(()=>[currentView,document.querySelector('.platform-hub')?.dataset.workspace,document.querySelector('.shell411-nav')?.innerText,document.querySelector('.hub-sidebar')?.innerText,window.enlReaderAttention(currentUser()).total,document.querySelector('#view')?.innerText.slice(0,110)]));
   throw e;
  }finally{await c.close()}
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
