// Offline fixtures only. All network writes are denied; never creates production incidents.
const {chromium,webkit}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
fs.mkdirSync('qa-output',{recursive:true});const browsers={chromium:await chromium.launch({headless:true}),webkit:await webkit.launch({headless:true})};
let activePage;try{for(const profile of [{engine:'chromium',width:1280,touch:false},{engine:'chromium',width:390,touch:true},{engine:'chromium',width:820,touch:true},{engine:'webkit',width:390,touch:true},{engine:'webkit',width:820,touch:true}]){
 const {width,engine,touch}=profile,browser=browsers[engine],page=await browser.newPage({viewport:{width,height:900},hasTouch:touch,isMobile:touch,timezoneId:'Asia/Seoul'}),errors=[];activePage=page;page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const req=route.request();assert.equal(req.method(),'GET','No network mutation in QA');
  const path=new URL(req.url()).pathname.slice(1);
  if(path==='fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ko"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body class="safety-ui"><div id="app"></div></body></html>'});
  if(path==='korea-map-natural-earth-10m.svg')return route.fulfill({contentType:'image/svg+xml',body:fs.readFileSync(path)});
  return route.abort();
 });
 await page.goto('http://enl-qa.test/fixture');
 for(const path of ['style.css','v3.css','safety-ui.css','responsive-v432.css','platform-dashboard.css','incident-analysis.css'])await page.addStyleTag({content:fs.readFileSync(path,'utf8')});
 await page.evaluate(()=>{
  window.app=document.getElementById('app');window.currentView='home';window.qaUser={id:'qa-safety',role:'safety',name:'안전관리자'};window.currentUser=()=>qaUser;
  window.data={sites:[],incidents:[]};window.roleName=x=>x;window.siteById=id=>data.sites.find(s=>s.id===id);window.fmt=x=>String(x).slice(0,10);window.statusBadge=x=>x;window.priorityBadge=x=>x||'';
  window.enlRenderWorker=root=>{root.textContent='Worker portal'};
  window.renderLogin=()=>{app.innerHTML='<div>LOGIN</div>'};window.saveSession=()=>{};
  window.enlIncidentTable=(arr,edit)=>'<div data-qa-table data-edit="'+edit+'">'+arr.map(i=>'<button data-inc-id="'+i.id+'">'+i.id+'</button>').join(',')+'</div>';window.enlOpenIncidentReview=(id,edit)=>{window.qaReview={id,edit}};
 });
 await page.addScriptTag({content:fs.readFileSync('site-locations-v450.js','utf8')});
 await page.addScriptTag({content:fs.readFileSync('site-master-seed-v400.js','utf8')});
 await page.evaluate(()=>{
  const actualNames=Object.fromEntries(ENL_SITE_MASTER_SEED.map(s=>[s.site_id,s.site_name]));
  window.ENL_SITE_MASTER_SEED=Object.entries(ENL_SITE_LOCATIONS).map(([id,p])=>({site_id:id,site_name:id==='s29'?'캐슬렉스 제주':actualNames[id]||'사업장 '+id,address:p.address,regular_count:3,daily_count:2,total_count:5,manager_name:'소장',part_name:'파트장',clerk_name:'서무'}));
  Object.assign(ENL_SITE_MASTER_SEED.find(s=>s.site_id==='s34'),{site_name:'파주CC',active:false,start_date:'2026-03',contract_end_date:'2026-04'});
  ENL_SITE_MASTER_SEED.push({site_id:'s99',site_name:'좌표 미확인 사업장',address:'확인 대기'});
  data.sites=ENL_SITE_MASTER_SEED.map(s=>({id:s.site_id,name:s.site_name}));
  const year=new Date().getFullYear();data.incidents=[{id:'urgent-prior-year',siteId:'s29',occurredAt:`${year-1}-01-01`,status:'approved',priority:'urgent'}, {id:'ordinary-current',siteId:'s01',occurredAt:`${year}-05-01`,status:'closed'}];
  window.enlIncidentApi=async ({action})=>{if(action!=='dashboard_read')throw Error('Mutation blocked');return {sites:ENL_SITE_MASTER_SEED,metrics:[...data.incidents,{siteId:'s01',occurredAt:`${year}-01-01`,status:'rejected',category:'person'},...Array.from({length:3},()=>({siteId:'s02',occurredAt:`${year}-02-01`,status:'closed'})),...Array.from({length:5},()=>({siteId:'s03',occurredAt:`${year}-03-01`,status:'closed'}))]}};
 });
 for(const path of ['site-contract-v451.js','incident-damage.js','app-shell-v411.js','reader-ui-v414.js','incident-analysis.js','incident-stats-v426.js','workflow-enhancements-v432.js','site-dashboard-v450.js'])await page.addScriptTag({content:fs.readFileSync(path,'utf8')});
 const verifyDashboard=async()=>{
  const head=page.locator('.stats426-head'),year=head.getByRole('combobox',{name:'통계 연도'});
  assert.equal(await head.locator('h2').innerText(),'사고 대시보드');
  assert.equal(await head.locator('select,button,input,p,.ey').count(),1);
  assert.equal(await page.locator('[data-sd450-kpis],.stats426 .contract451-detail').count(),0);
  assert.doesNotMatch(await page.locator('.stats426').innerText(),/회사 전체 현황|운영중|운영상태|계약기간|전체 사고보고 집계를 기준으로/);
  const [row,title,control]=await Promise.all([head.boundingBox(),head.locator('h2').boundingBox(),year.boundingBox()]);
  assert.ok(row.height<=60 && control.height>=44,'compact header with a full touch target');
  assert.ok(title.x+title.width<=control.x && title.y>=control.y && title.y+title.height<=control.y+control.height,'title and year share one row');
  assert.ok(row.x>=0 && control.x+control.width<=row.x+row.width && row.x+row.width<=width+1,'header fits viewport');
 };
 await page.locator('[data-shell-view="stats"]').click();await page.locator('[data-sd450-map]').waitFor();
 await verifyDashboard();
 const geometry=await page.evaluate(()=>{
   const nodes=[...document.querySelectorAll('.stats426 .stats426-head,.stats426 .stats426-card,.stats426 .sd450-map-panel')];
   const snapshot=()=>nodes.map(n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height];});
   const edges=nodes.map(n=>[getComputedStyle(n).borderLeftWidth,getComputedStyle(n).borderBottomWidth]);
   const before=snapshot(),painted=nodes.some(n=>getComputedStyle(n).boxShadow!=='none');
   const style=document.createElement('style');style.textContent='.stats426 *{box-shadow:none!important}';document.head.append(style);
   const flat=snapshot();style.remove();return {before,flat,painted,edges};
 });
 assert.ok(geometry.edges.length>=5 && geometry.edges.every(pair=>pair.every(w=>w==='2px')),'dashboard panels and summary cards have 2px outlines');
 assert.deepEqual(geometry.before,geometry.flat);assert.ok(geometry.painted);
 assert.equal(await page.locator('[data-sd450-map]').count(),1);
 assert.ok(await page.locator('.sd450-map-img').evaluate(img=>img.complete&&img.naturalWidth>0));
 assert.equal(await page.locator('[data-sd450-map-site]').count(),33);
 assert.equal(await page.locator('#sd450Scope').count(),0);
 assert.equal(await page.locator('#sd450Site > optgroup:last-child option[value="s34"]:disabled').count(),1);
 assert.ok(await page.locator('.sd450-primary-legend').evaluate(el=>Math.abs(el.getBoundingClientRect().top-el.closest('.sd450-map-frame').getBoundingClientRect().top)<=6),'legend must stay inside the map frame, including mobile');
 assert.equal(await page.locator('.sd450-map-note').count(),0);
 const mapLegend=await page.locator('.sd450-primary-legend').innerText();assert.doesNotMatch(mapLegend,/계약종료/);assert.ok(mapLegend.includes('안전: 올해 사고 0건'));assert.match(mapLegend,/안전: 올해 사고 0건[\s\S]*일반: 올해 사고 1~2건[\s\S]*주의: 올해 사고 3~4건[\s\S]*고위험: 올해 사고 5건/);
 assert.equal(await page.locator('.sd450-dot.closed').count(),0);assert.equal(await page.locator('.sd450-dot.safe').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(33, 150, 83)');
 await page.waitForFunction(()=>window.enlDashboardMetrics?.()!==null,{timeout:5000});
 await page.waitForTimeout(1350);
 await page.locator('[data-sd450-map]').waitFor();
 const viewport=page.locator('.sd450-map-viewport'),mapLock=page.locator('[data-map-lock]');
 assert.equal(await viewport.getAttribute('data-map-interactive'),'0','map must start locked');
 assert.equal(await mapLock.getAttribute('aria-pressed'),'false','map lock control must start off');
 assert.equal(await page.locator('[data-map-scale]').innerText(),'120%');
 const lockedWheelPrevented=await viewport.evaluate(el=>{const e=new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:120,clientX:10,clientY:10});el.dispatchEvent(e);return e.defaultPrevented});
 assert.equal(lockedWheelPrevented,false,'locked map must not capture page wheel scrolling');
 assert.equal(await page.locator('[data-map-scale]').innerText(),'120%','locked wheel must not zoom the map');
 if(touch){assert.equal(await viewport.evaluate(el=>getComputedStyle(el).touchAction),'pan-y','locked mobile map must allow vertical page scrolling');assert.equal(await page.locator('[data-sd450-map-site]').first().evaluate(el=>getComputedStyle(el).touchAction),'pan-y','locked map markers must allow vertical page scrolling')}
 const openSite=async id=>{
  const marker=page.locator(`[data-sd450-map-site="${id}"]`);
  if(touch){await marker.tap();assert.equal(await marker.getAttribute('aria-expanded'),'true','touch input must open a name for every HQ role');await marker.locator('.sd450-marker-label').tap()}else await marker.click();
 };
 if(touch)assert.equal(await page.locator('.sd450-marker-label').evaluateAll(bs=>bs.filter(b=>getComputedStyle(b).visibility==='visible').length),0,'mobile starts with points only, including high-risk points');
 for(const id of await page.evaluate(()=>Object.keys(ENL_SITE_LOCATIONS).filter(id=>id!=='s34'))){await page.locator('#sd450Site').selectOption(id);const address=await page.evaluate(id=>ENL_SITE_LOCATIONS[id].address,id);await page.waitForFunction(({id,address})=>document.querySelector('#sd450Site')?.value===id&&document.querySelector('[data-sd450-summary]')?.textContent.includes(address),{id,address},{timeout:5000});}
 await page.waitForFunction(()=>{const b=document.querySelector('[data-sd450-map-site="s02"]');return b&&getComputedStyle(b).backgroundColor==='rgb(232, 137, 24)'},{timeout:5000});
 await openSite('s29');await verifyDashboard();const summary=await page.locator('[data-sd450-summary]').innerText();assert.match(summary,/위험도: 안전/);assert.match(summary,/미종결 긴급 관리등급 사고 있음/);
 assert.equal(await page.locator('[data-sd450-map-site="s29"].safe').count(),1);
 for(const [id,expected] of [['s04','rgb(33, 150, 83)'],['s01','rgb(32, 37, 43)'],['s29','rgb(33, 150, 83)'],['s02','rgb(232, 137, 24)'],['s03','rgb(216, 63, 69)']])assert.equal(await page.locator(`[data-sd450-map-site="${id}"]`).evaluate(b=>getComputedStyle(b).backgroundColor),expected);
 assert.ok((await page.locator('[data-sd450-map-site="s04"]').getAttribute('aria-label')).includes('안전'),'0-incident marker labeled safe');assert.ok((await page.locator('[data-sd450-map-site="s01"]').getAttribute('aria-label')).includes('일반'),'1-2 incident marker labeled normal');
  const verifyLabels=async()=>{
  const labels=await page.locator('.sd450-marker:not([hidden]) .sd450-marker-label').evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,visible:getComputedStyle(b).visibility==='visible',text:b.textContent}}));
  assert.ok(labels.length>0,'zoomed map retains visible markers');
  assert.ok(await page.locator('.sd450-marker:not([hidden]) .sd450-marker-label').evaluateAll(bs=>bs.every(b=>getComputedStyle(b).transform==='none'&&getComputedStyle(b).fontSize==='11px')),'text remains native 11px without transform');
  if(touch)assert.ok(labels.filter(x=>x.visible).length<=1,'only the tapped name is visible on mobile');
  assert.ok(await page.locator('.sd450-marker:not([hidden])').evaluateAll(bs=>bs.every(b=>{for(let e=b;e&&!e.classList.contains('sd450-map-viewport');e=e.parentElement){if(getComputedStyle(e).transform!=='none')return false}return true})),'markers and labels must not inherit a scaled/composited map layer');
 };
 await verifyLabels();


 const circles=await page.locator('[data-sd450-map-site]').evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect(),s=getComputedStyle(b);return {w:r.width,h:r.height,radius:s.borderRadius,min:s.minHeight}}));
 circles.forEach(c=>{assert.ok(Math.abs(c.w-c.h)<.1,`${engine}: marker must be circular, got ${c.w}x${c.h}`);assert.ok(c.h<=18.1,'touch button 44px rule must not stretch marker');assert.equal(c.radius,'50%')});
 // Screen-space separation, every requested close pair must be individually clickable.
 const centers=await page.locator('[data-sd450-map-site]').evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect();return {id:b.dataset.sd450MapSite,x:r.x+r.width/2,y:r.y+r.height/2}}));
 centers.forEach((p,i)=>centers.slice(0,i).forEach(q=>assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>=8.8,`${p.id}/${q.id} overlap at ${width}`)));
 for(const id of ['s05','s30','s15','s16','s24','s25']){
  const marker=page.locator(`[data-sd450-map-site="${id}"]`);
  if(touch){
   await marker.scrollIntoViewIfNeeded();const beforeCard=await page.locator('[data-sd450-summary]').innerHTML(),beforeScroll=await page.evaluate(()=>scrollY);
   await marker.tap();assert.equal(await page.locator('[data-sd450-summary]').innerHTML(),beforeCard,'point tap must not open/change business info');assert.equal(await page.evaluate(()=>scrollY),beforeScroll,'point tap must not jump to the info panel');
   assert.equal(await marker.getAttribute('aria-expanded'),'true');assert.equal(await page.locator('.sd450-marker-label').evaluateAll(bs=>bs.filter(b=>getComputedStyle(b).visibility==='visible').length),1);
   await marker.tap();assert.equal(await page.locator('[data-sd450-summary]').innerHTML(),beforeCard,'repeated point tap still only shows the name');
   await marker.locator('.sd450-marker-label').tap();
  }else await marker.click();
  assert.equal(await page.locator('#sd450Site').inputValue(),id);
 }
 // Track the same label throughout drag, continuous pinch and zoom changes.
 const anchorBefore=await page.locator('[data-sd450-map-site="s25"] .sd450-marker-label').evaluate(b=>({left:b.style.left,top:b.style.top}));
 await page.evaluate(()=>{
  window.qaLabelOffsets=[];const b=document.querySelector('[data-sd450-map-site="s25"] .sd450-marker-label');
  window.qaLabelObserver=new MutationObserver(()=>qaLabelOffsets.push({left:b.style.left,top:b.style.top}));qaLabelObserver.observe(b,{attributes:true,attributeFilter:['style']});
 });
 if(await mapLock.getAttribute('aria-pressed')!=='true'){if(touch)await mapLock.tap();else await mapLock.click()}
 assert.equal(await viewport.getAttribute('data-map-interactive'),'1','one deliberate click/tap must enable map interaction');
 assert.equal(await mapLock.getAttribute('aria-pressed'),'true');
 if(touch)assert.equal(await viewport.evaluate(el=>getComputedStyle(el).touchAction),'none','active mobile map must capture drag/pinch only after tap');
 await viewport.scrollIntoViewIfNeeded();const box=await viewport.boundingBox();
 const transform=()=>page.locator('.sd450-map-canvas').evaluate(x=>x.style.transform);
 const scale=async()=>parseInt(await page.locator('[data-map-scale]').innerText());
 const before=await transform();
 await page.mouse.move(box.x+box.width*.8,box.y+box.height*.8);await page.mouse.down();await page.mouse.move(box.x+box.width*.8-30,box.y+box.height*.8-25,{steps:5});await page.mouse.up();
 assert.notEqual(await transform(),before,'drag must pan at the default zoom');
 // Mobile WebKit does not expose wheel injection; desktop wheel is tested in Chromium.
 if(engine!=='webkit'||!touch){
 const yBefore=await page.evaluate(()=>scrollY);
 await page.mouse.wheel(0,-100);await page.waitForFunction(()=>parseInt(document.querySelector('[data-map-scale]').textContent)>120);
 const zoomed=await scale();await page.mouse.wheel(0,100);await page.waitForFunction(z=>parseInt(document.querySelector('[data-map-scale]').textContent)<z,zoomed);
 assert.equal(await page.evaluate(()=>scrollY),yBefore,'wheel over map must not scroll page');
 }
 await page.locator('[data-map-zoom="reset"]').click();
 if(touch){
  await viewport.scrollIntoViewIfNeeded();const b=await viewport.boundingBox(),cx=b.x+b.width/2,cy=b.y+b.height/2;
  let send;
  if(engine==='chromium'){
   const cdp=await page.context().newCDPSession(page);
   send=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([id,x,y])=>({id,x,y,radiusX:1,radiusY:1,force:1}))});
  }else{
   // WebKit exposes no native multi-touch injection through Playwright. Exercise
   // the same PointerEvent path here; actual touch routing also runs in Chromium.
   let last=[];
   send=async(type,points)=>{const previous=last;await viewport.evaluate((el,{type,points,previous})=>{
    if(type==='touchEnd'){for(const [id,x,y] of previous)el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:id,pointerType:'touch',button:0,clientX:x,clientY:y}));return;}
    for(const [id,x,y] of points){const existed=previous.some(p=>p[0]===id);el.dispatchEvent(new PointerEvent(existed?'pointermove':'pointerdown',{bubbles:true,pointerId:id,pointerType:'touch',button:0,buttons:1,clientX:x,clientY:y}))}
   },{type,points,previous});last=points};
  }
  const initial=await transform();
  await send('touchStart',[[1,cx,cy]]);await send('touchMove',[[1,cx+24,cy+20]]);await send('touchEnd',[]);
  assert.notEqual(await transform(),initial,'one-finger pan');
  const pageY=await page.evaluate(()=>scrollY);
  await send('touchStart',[[1,cx-35,cy],[2,cx+35,cy]]);
  await send('touchMove',[[1,cx-65,cy],[2,cx+65,cy]]);
  await page.waitForFunction(()=>parseInt(document.querySelector('[data-map-scale]').textContent)>150,null,{timeout:3000});
  const enlarged=await scale();
  await send('touchMove',[[1,cx-42,cy],[2,cx+42,cy]]);
  await page.waitForFunction(n=>parseInt(document.querySelector('[data-map-scale]').textContent)<n,enlarged,{timeout:3000});
  await send('touchEnd',[]);assert.equal(await page.evaluate(()=>scrollY),pageY,'pinch keeps page stationary');
  assert.ok(await page.evaluate(()=>!visualViewport||Math.abs(visualViewport.scale-1)<.01),'pinch zooms map, not page');
 }
 await page.locator('[data-map-zoom="reset"]').click();assert.equal(await scale(),120);
 await page.locator('[data-map-zoom="out"]').click();assert.equal(await scale(),100);assert.equal(await page.locator('[data-map-zoom="out"]').isDisabled(),true);
 await page.locator('[data-map-zoom="reset"]').click();
 await page.locator('[data-map-zoom="in"]').click();assert.equal(await scale(),170);await page.locator('[data-map-zoom="reset"]').click();
 for(let i=0;i<6;i++)await page.locator('[data-map-zoom="in"]').click();assert.equal(await scale(),400);
 await verifyLabels();
 const anchorAfter=await page.locator('[data-sd450-map-site="s25"] .sd450-marker-label').evaluate(b=>({left:b.style.left,top:b.style.top}));assert.deepEqual(anchorAfter,anchorBefore,'label stays anchored to its own point at 400%');
 for(const offset of await page.evaluate(()=>{qaLabelObserver.disconnect();return qaLabelOffsets}))assert.deepEqual(offset,anchorBefore,'label must not jump at any intermediate gesture frame');
 if(touch){const visibleMarker=page.locator('.sd450-marker:not([hidden])').first();await visibleMarker.tap();assert.equal(await visibleMarker.getAttribute('aria-expanded'),'true')}
 await page.locator('.sd450-map-viewport').screenshot({path:`qa-output/zoom400-${engine}-${width}.png`});
 await page.locator('[data-map-zoom="reset"]').click();await verifyLabels();
 await openSite('s29');
 await page.screenshot({path:`qa-output/dashboard-${engine}-${width}.png`,fullPage:true});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal page overflow');
 await page.locator('[data-sd450-open]').click();await page.locator('[data-sd450-info]').waitFor();
 assert.ok((await page.locator('[data-sd450-info]').innerText()).includes('캐슬렉스 제주'));
 assert.equal(await page.locator('[data-sd450-info] .contract451-detail').count(),0,'contract details omitted from incident lookup');
 assert.equal(await page.locator('[data-qa-table]').innerText(),'urgent-prior-year');
 await page.locator('[data-shell-view="incidents"]').click();assert.equal(await page.locator('[data-sd450-info]').count(),0,'no stale site profile on all incidents');
 await page.locator('[data-shell-view="home"]').click();assert.equal(await page.locator('[data-sd450-map]').count(),0);
 await page.locator('[data-overview-category=site]').click();
 assert.equal(await page.locator('#overviewSite411 option[value="s34"]').count(),1,'ended site remains in historical incident view');
 await page.locator('#overviewSite411').selectOption('s01');
 assert.deepEqual(await page.locator('[data-safety-inc]').evaluateAll(es=>es.map(e=>e.dataset.safetyInc)),['ordinary-current']);
 await page.locator('[data-shell-view="stats"]').click();await page.locator('#sd450Site').selectOption('s99');assert.ok((await page.locator('[data-sd450-summary]').innerText()).includes('좌표 확인 필요'));
 await page.locator('#stats426Year').selectOption(String(new Date().getFullYear()-1));await page.locator('[data-sd450-map]').waitFor();await verifyDashboard();
 await page.locator('[data-stats-filter="all"]').click();assert.ok((await page.locator('#stats426Drill').innerText()).includes('1건'));

 for(const role of ['manager','executive','final']){
  await page.evaluate(role=>{qaUser={id:role,role,name:'본사 조회자'};currentView='stats';renderShell(qaUser)},role);
  await page.locator('[data-sd450-map]').waitFor();await page.waitForFunction(()=>window.enlDashboardMetrics?.()!==null);
  await page.locator('#stats426Year').selectOption(String(new Date().getFullYear()));
  await page.waitForFunction(()=>document.querySelector('[data-stats-filter="all"] b')?.textContent==='1건',null,{timeout:5000});
  assert.equal(await page.locator('[data-sd450-map-site]').count(),33);await verifyDashboard();assert.equal(await page.locator('[data-stats-filter=all] b').innerText(),'1건');await page.locator('[data-stats-filter=all]').click();assert.equal(await page.locator('#stats426Drill [data-inc-id]').count(),1,'analysis totals and drill use the same saved reports; aggregate-only records stay private');
  await openSite('s29');await page.locator('[data-sd450-open]').click();await page.locator('[data-sd450-info]').waitFor();
  assert.equal(await page.locator('[data-qa-table]').getAttribute('data-edit'),'false');
  await page.locator('[data-inc-id="urgent-prior-year"]').click();assert.equal(await page.evaluate(()=>qaReview.edit),false,'existing review remains read-only');
 }
 for(const role of ['field','worker']){await page.evaluate(role=>{qaUser={id:role,role,name:'현장'};currentView='stats';renderShell(qaUser)},role);assert.equal(await page.locator('[data-sd450-map]').count(),0);assert.equal(await page.locator('[data-stats426-nav]').count(),0)}

 assert.deepEqual(errors,[]);console.log(`PASS: ${engine} ${width}px touch=${touch}, two-step mobile selection, stable label anchor, circular markers, minimal separation, drag/wheel/pinch, map, summary, risk, existing incident routing, filters, role guard`);await page.close();
}}catch(e){if(activePage){await activePage.screenshot({path:'qa-output/failure.png',fullPage:true}).catch(()=>{});fs.writeFileSync('qa-output/failure.json',JSON.stringify(await activePage.locator('[data-sd450-map-site]').evaluateAll(bs=>bs.map(b=>({id:b.dataset.sd450MapSite,rect:b.getBoundingClientRect().toJSON(),css:getComputedStyle(b).cssText}))).catch(()=>[]),null,2))}throw e}finally{await Promise.all(Object.values(browsers).map(b=>b.close()))}
})().catch(e=>{console.error(e);process.exit(1)});
