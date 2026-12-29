
/* E&L Accident Report App v4.4.23 - site profile + Korea distribution */
(function(){
'use strict';
const VERSION='4.8.13-map-labels-r161';
let resetMapSelection=null;
let labelSiteId='',mapActorKey='';
const roleNorm=v=>String(v||'')==='final'?'manager':String(v||'');
const canDashboard=u=>!!u&&u.active!==false&&['safety','manager','executive'].includes(roleNorm(u.role));
const E=v=>typeof esc==='function'?esc(v):String(v==null?'':v).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const T=v=>String(v==null?'':v).trim();
const N=v=>Math.max(0,Math.trunc(Number(v)||0));
const actor=u=>u?{id:u.id||u.personnelId||u.username||'',name:u.name||'',role:roleNorm(u.role),position:u.position||u.jobTitle||'',siteId:u.siteId||''}:null;
const isHistorical=i=>!!i&&(String(i.recordMode||'')==='historical_transfer'||String(i&&i.historicalTransfer&&i.historicalTransfer.mode||'')==='historical_transfer'||!!(i&&i.historicalImport&&i.historicalImport.enabled));
const view=()=>String(typeof currentView!=='undefined'?currentView:(window.currentView||''));
const MAP={w:760,h:760,pad:26,minLon:124.3,maxLon:132.2,minLat:32.8,maxLat:38.9,meanLat:35.85*Math.PI/180};
MAP.cos=Math.cos(MAP.meanLat);MAP.xmin=MAP.minLon*MAP.cos;MAP.xmax=MAP.maxLon*MAP.cos;MAP.scale=Math.min((MAP.w-2*MAP.pad)/(MAP.xmax-MAP.xmin),(MAP.h-2*MAP.pad)/(MAP.maxLat-MAP.minLat));MAP.usedW=(MAP.xmax-MAP.xmin)*MAP.scale;MAP.usedH=(MAP.maxLat-MAP.minLat)*MAP.scale;MAP.ox=(MAP.w-MAP.usedW)/2;MAP.oy=(MAP.h-MAP.usedH)/2;
let masters=[],metrics=null,loaded=false,loading=false,loadError=false,preview='',loadedFor='',requestVersion=0,loadedAt=0,metricKey='';
const DEFAULT_MAP_ZOOM=1.2;
let mapState={zoom:DEFAULT_MAP_ZOOM,x:0,y:0,home:true},mapResize=null,touchUsed=false;

function css(){
 if(document.getElementById('sd450Css'))return;
 const s=document.createElement('style');s.id='sd450Css';
 s.textContent='.sd450-map-badges{flex-wrap:nowrap}.sd450-primary-legend{margin-top:10px}.sd450-info{border:1.5px solid #bcd3e3!important;background:linear-gradient(180deg,#f7fbfe,#fff)!important}.sd450-info-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap;margin-bottom:11px}.sd450-info-head h2{margin:0;color:#173b66;font-size:21px}.sd450-info-head p{margin:4px 0 0;color:#708497;font-size:12px}.sd450-info-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.sd450-info-grid>div{padding:10px 11px;border:1px solid #d9e6ef;border-radius:10px;background:#fff;min-width:0}.sd450-info-grid b{display:block;color:#738697;font-size:10px;margin-bottom:4px}.sd450-info-grid span{display:block;color:#27465f;font-size:13px;font-weight:850;line-height:1.45;overflow-wrap:anywhere}.sd450-info-grid .wide{grid-column:span 2}.sd450-info-note{margin:9px 0 0;color:#7a8d9d;font-size:10px;line-height:1.45}.sd450-map-panel{overflow:hidden}.sd450-map-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap}.sd450-map-head h2{margin:0;color:#173b66;font-size:20px}.sd450-map-head p{margin:4px 0 0;color:#708497;font-size:12px;line-height:1.45}.sd450-map-badges{display:flex;gap:6px;flex-wrap:wrap}.sd450-map-badge{display:inline-flex;align-items:center;min-height:28px;padding:0 9px;border-radius:999px;background:#eef6fb;color:#315d7b;border:1px solid #c8dce9;font-size:11px;font-weight:900}.sd450-map-badge.risk{background:#fff0f0;color:#9c3438;border-color:#e8b4b6}.sd450-map-layout{display:grid;grid-template-columns:minmax(300px,1.25fr) minmax(240px,.75fr);gap:14px;align-items:stretch;margin-top:12px}.sd450-map-wrap{min-height:430px;border:1px solid #d5e3ec;border-radius:16px;background:linear-gradient(180deg,#edf8ff,#f8fcff);display:grid;place-items:center;padding:8px;overflow:hidden}.sd450-map{width:min(100%,520px);height:auto;max-height:480px}.sd450-land{fill:#e9f2f7;stroke:#9fb8ca;stroke-width:2}.sd450-boundary{fill:none;stroke:#cbdbe6;stroke-width:1;stroke-dasharray:4 4}.sd450-jeju{fill:#e9f2f7;stroke:#9fb8ca;stroke-width:2}.sd450-site{cursor:pointer;outline:none}.sd450-site .point{stroke:#fff;stroke-width:2.2;filter:drop-shadow(0 2px 2px rgba(30,66,91,.18))}.sd450-site .hit{fill:transparent;stroke:transparent}.sd450-site:hover .point,.sd450-site:focus .point{stroke:#173b66;stroke-width:3}.sd450-site.high .point{fill:#d83f45!important}.sd450-site.high .ring{fill:none;stroke:#d83f45;stroke-width:2;opacity:.3}.sd450-map-side{display:grid;align-content:start;gap:9px}.sd450-legend{padding:12px;border:1px solid #d9e5ed;border-radius:12px;background:#fff;color:#526d82;font-size:12px;line-height:1.55}.sd450-legend b{color:#244e6c}.sd450-dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px;vertical-align:-1px}.sd450-dot.normal{background:#3d82af}.sd450-dot.high{background:#d83f45}.sd450-risk-list{display:grid;gap:6px}.sd450-risk-item{display:flex;justify-content:space-between;gap:8px;padding:9px 10px;border:1px solid #efc1c3;border-radius:10px;background:#fff6f6;color:#7d3437;font-size:11px}.sd450-risk-item b{color:#a33035}.sd450-map-note{color:#8191a0;font-size:10px;line-height:1.5}@media(max-width:900px){.sd450-info-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.sd450-map-layout{grid-template-columns:1fr}.sd450-map-wrap{min-height:390px}.sd450-map-side{grid-template-columns:1fr 1fr}.sd450-map-note{grid-column:1/-1}}@media(max-width:560px){.sd450-info-grid{grid-template-columns:1fr 1fr}.sd450-info-grid .wide{grid-column:1/-1}.sd450-map-wrap{min-height:330px;padding:4px}.sd450-map-side{grid-template-columns:1fr}.sd450-map-head h2{font-size:18px}.sd450-map{max-height:380px}}@media(max-width:380px){.sd450-info-grid{grid-template-columns:1fr}}';
 s.textContent+='.sd450-map-canvas{position:relative;width:min(100%,620px);aspect-ratio:1/1;margin:auto}.sd450-map-img{display:block;width:100%;height:100%;object-fit:contain}.sd450-marker{position:absolute;transform:translate(-50%,-50%);width:15px;height:15px;border-radius:50%;border:2px solid #fff;box-shadow:0 2px 7px rgba(22,58,84,.28);cursor:pointer;padding:0;z-index:2}.sd450-marker:hover,.sd450-marker:focus-visible{outline:3px solid rgba(23,59,102,.28);outline-offset:2px;z-index:4}.sd450-marker-label{position:absolute;left:50%;top:19px;transform:translateX(-50%);padding:3px 6px;border-radius:7px;background:rgba(255,255,255,.94);border:1px solid #d7e3ec;color:#31536c;font-size:9px;font-weight:900;white-space:nowrap;display:none;pointer-events:none}.sd450-map-source{margin-top:6px;color:#8a98a5;font-size:9px;text-align:center}@media(max-width:560px){.sd450-marker{width:13px;height:13px}}';s.textContent+=`.sd450-summary-stats{display:flex;flex-wrap:wrap;gap:8px;font-size:12px;margin:10px 0}.sd450-high{color:#ba222a}.sd450-map-side .sd450-info-grid{grid-template-columns:1fr 1fr}.sd450-map-side .sd450-info{padding:12px}.sd450-map-side button.primary{width:100%;min-height:44px;margin-top:10px}.sd450-select-label{color:#173b66;font-weight:700}.sd450-map-side select{min-height:44px;width:100%;max-width:100%;border:1px solid #bcd3e3;border-radius:10px;background:#fff;padding:8px}.sd450-marker{min-width:0;min-height:0}.sd450-map-side{min-width:0}.sd450-map-wrap{min-width:0;align-content:start}.sd450-map-note{overflow-wrap:anywhere}@media(max-width:900px){.sd450-map-side{grid-template-columns:1fr}}@media(max-width:560px){.sd450-map-layout{grid-template-columns:minmax(0,1fr)}.sd450-map-wrap{min-height:0}}`;
 s.textContent+=`.sd450-map-viewport{position:relative;overflow:hidden;width:min(100%,620px);aspect-ratio:1;margin:auto;border-radius:16px;touch-action:pan-y;cursor:default;user-select:none;-webkit-user-select:none;overscroll-behavior:auto}.sd450-map-viewport.map-interactive{touch-action:none;cursor:grab;overscroll-behavior:contain}.sd450-map-viewport.map-interactive.zoomed{cursor:grab}.sd450-map-viewport.map-interactive.dragging{cursor:grabbing}.sd450-map-viewport .sd450-map-canvas{width:100%;height:100%;transform-origin:0 0;will-change:transform}.sd450-marker{transform:translate(-50%,-50%) scale(var(--sd-inverse,1));--sd-marker-size:17px;width:var(--sd-marker-size);height:var(--sd-marker-size)}.app-shell.shell-v411 .sd450-marker{appearance:none;-webkit-appearance:none;box-sizing:border-box;min-width:0;min-height:0;width:var(--sd-marker-size);height:var(--sd-marker-size);padding:0;line-height:1;border-radius:50%;aspect-ratio:1;touch-action:pan-y}.sd450-map-viewport.map-interactive .sd450-marker{touch-action:none}.sd450-map-img{pointer-events:none;-webkit-user-drag:none}.sd450-map-tools{display:flex;justify-content:center;align-items:center;gap:8px;width:100%;margin:8px 0}.sd450-map-tools button{min-width:44px;min-height:44px;border:1px solid #bdd2e2;border-radius:10px;background:#fff;color:#244e6c;font-weight:800;cursor:pointer}.sd450-map-tools button:disabled{opacity:.45;cursor:default}.sd450-map-tools output{min-width:48px;text-align:center;font-size:12px;color:#526d82}.sd450-map-help{margin:0 0 6px;color:#708497;font-size:11px;text-align:center}.sd450-map-lock{position:absolute;left:10px;top:10px;z-index:20;min-height:34px;padding:6px 10px;border:1px solid #b7cedf;border-radius:999px;background:rgba(255,255,255,.94);box-shadow:0 2px 8px rgba(22,58,84,.12);color:#315d7b;font-size:11px;font-weight:900;cursor:pointer}.sd450-map-lock[aria-pressed="true"]{background:#1e5d91;color:#fff;border-color:#1e5d91}.sd450-map-lock:focus-visible{outline:3px solid rgba(30,93,145,.25);outline-offset:2px}.sd450-marker-link{stroke:#809faf;stroke-width:1;opacity:.55}.sd450-marker-links{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}@media(max-width:560px){.sd450-marker{--sd-marker-size:16px}}`;
 s.textContent+=`.sd450-annotations{position:absolute;inset:0;pointer-events:none}.sd450-annotations .sd450-marker{pointer-events:none}.sd450-marker::before{content:"";position:absolute;inset:0;border-radius:50%;clip-path:circle(50%);pointer-events:auto}.app-shell.shell-v411 .sd450-marker{transform:none;--sd-marker-size:17px}.sd450-marker[hidden]{display:none!important}.sd450-marker-label{display:block!important;visibility:hidden;transform:none;left:0;top:0;font-size:11px;font-weight:700;line-height:16px;padding:1px 4px;max-width:146px;overflow:hidden;text-overflow:ellipsis;box-sizing:border-box;pointer-events:none;border:1px solid #cbd9e3;border-radius:4px;background:#fff;background:color-mix(in srgb,var(--sd-risk-color,#20252b) 12%,white);border-color:var(--sd-risk-color,#20252b);color:var(--sd-risk-ink,#20252b)}.sd450-marker.label-open .sd450-marker-label{visibility:visible;pointer-events:auto}.sd450-marker.label-peek .sd450-marker-label{visibility:visible}.sd450-marker.label-peek{z-index:6}.sd450-marker.selected,.sd450-marker.label-open{outline:2px solid #296590;outline-offset:2px;z-index:5}.sd450-touch-map .sd450-marker .sd450-marker-label{visibility:hidden;padding:6px 8px;line-height:16px}.sd450-touch-map .sd450-marker.label-open .sd450-marker-label{visibility:visible;pointer-events:auto}.sd450-dot.normal{background:#20252b}.sd450-dot.safe{background:#219653}.sd450-dot.warning{background:#e88918}.sd450-warning{color:#b4670f}@media(max-width:560px){.sd450-map-viewport{height:420px;aspect-ratio:auto}.app-shell.shell-v411 .sd450-marker{--sd-marker-size:16px}}`;
 document.head.appendChild(s);
}
function seed(id){return (window.ENL_SITE_MASTER_SEED||[]).find(x=>String(x.site_id)===String(id))||{}}
function live(id){return masters.find(x=>String(x.site_id)===String(id))||{}}
function local(id){const s=(data&&data.sites||[]).find(x=>String(x.id||x.site_id)===String(id))||{};return {site_id:s.id||s.site_id,site_name:s.name||s.site_name,region:s.region,address:s.address,regular_count:s.regular_count,daily_count:s.daily_count,total_count:s.total_count==null?s.workerCount:s.total_count,manager_name:s.manager_name,part_name:s.part_name,clerk_name:s.clerk_name,site_type:s.site_type,active:s.active,start_date:s.start_date,contract_end_date:s.contract_end_date}}
function master(id){return Object.assign({},window.ENLContracts.site(id),seed(id),Object.fromEntries(Object.entries(local(id)).filter(([,v])=>v!==undefined)),live(id))}
function rows(){
 if(loaded)return masters.filter(s=>s.site_id&&s.site_id!=='site-hq').map(s=>master(s.site_id)).sort((a,b)=>String(a.site_name).localeCompare(String(b.site_name),'ko'));
 const ids=new Set();
 (window.ENL_SITE_MASTER_SEED||[]).forEach(x=>x&&x.site_id&&ids.add(String(x.site_id)));
 (data&&data.sites||[]).forEach(x=>{const id=x&&(x.id||x.site_id);if(id&&id!=='site-hq')ids.add(String(id))});
 masters.forEach(x=>x&&x.site_id&&ids.add(String(x.site_id)));
 return Array.from(ids).map(master).filter(x=>x.site_id&&x.site_id!=='site-hq').sort((a,b)=>String(a.site_name||a.site_id).localeCompare(String(b.site_name||b.site_id),'ko'));
}
// Contract-ended sites are excluded only from the current dashboard, not history or DB.
function dashboardRows(scope='active'){return rows().filter(s=>window.ENLContracts.matches(s.site_id,scope))}
function cnt(s){const r=N(s.regular_count),d=N(s.daily_count),t=N(s.total_count);return {regular:r,daily:d,total:t||r+d}}
function addr(s){if(T(s.address))return T(s.address);if(T(s.region))return T(s.region)+' (상세주소 미등록)';return '미등록'}
function info(id){
 const s=master(id),c=cnt(s);
 return '<section class="panel sd450-info" data-sd450-info><div class="sd450-info-head"><div><div class="ey">SITE PROFILE</div><h2>'+E(s.site_name||id)+' 사업장 정보'+window.ENLContracts.badge(id)+'</h2></div></div><div class="sd450-info-grid"><div><b>총 인원</b><span>'+c.total+'명</span></div><div><b>상용</b><span>'+c.regular+'명</span></div><div><b>일용</b><span>'+c.daily+'명</span></div><div><b>사업장 구분</b><span>'+E(T(s.site_type)||'미등록')+'</span></div><div class="wide"><b>사업장 주소</b><span>'+E(addr(s))+'</span></div><div><b>현장소장</b><span>'+E(T(s.manager_name)||'미등록')+'</span></div><div><b>반장 / 파트장</b><span>'+E(T(s.part_name)||'미등록')+'</span></div><div><b>서무</b><span>'+E(T(s.clerk_name)||'미등록')+'</span></div></div></section>';
}
function metricIncidents(){return metrics||data&&data.incidents||[]}
function siteInc(id){return metricIncidents().filter(i=>String(i.siteId||'')===String(id))}
const damageBucket=i=>window.ENLDamage.bucket(i);
function yearInc(id){const y=new Date().getFullYear();return metricIncidents().filter(i=>String(i.siteId||'')===String(id)&&new Date(i.occurredAt||0).getFullYear()===y)}
function risk(id){return classifySite(id,yearInc(id).length)}
// The report supplies the selected year's count. The map keeps its current-year scope.
function classifySite(id,count){
 const closed=window.ENLContracts.closed(id);
 const high=!closed&&count>=5,warning=!closed&&count>=3&&count<5,safe=!closed&&count===0;
 const level=closed?'집계 제외':high?'고위험':warning?'주의':safe?'안전':'일반';
 return {count,closed,high,warning,safe,level};
}
window.enlSiteIncidentRisk=classifySite;
function color(id){const r=risk(id);return r.closed?'#89939d':r.high?'#d83f45':r.warning?'#e88918':r.safe?'#219653':'#20252b'}

function pos(s){
 const p=(window.ENL_SITE_LOCATIONS||{})[String(s.site_id||'')];
 // Invalidate the cached location when the registered address changes.
 return p&&p.address===T(s.address)&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)?[p.lat,p.lon]:null;
}
function mapXY(lat,lon){const x=MAP.ox+(lon*MAP.cos-MAP.xmin)*MAP.scale,y=MAP.h-(MAP.oy+(lat-MAP.minLat)*MAP.scale);return [x/MAP.w*100,y/MAP.h*100]}
function marker(s){
 const p=pos(s);if(!p)return '';const z=mapXY(p[0],p[1]),r=risk(s.site_id),fill=color(s.site_id),name=T(s.site_name)||s.site_id,region=T(s.region)||'지역 미등록';
 return '<button type="button" class="sd450-marker '+(r.high?'high':r.warning?'warning':r.safe?'safe':'')+'" data-sd450-map-site="'+E(s.site_id)+'" style="left:'+z[0].toFixed(3)+'%;top:'+z[1].toFixed(3)+'%;background:'+fill+';--sd-risk-color:'+fill+';--sd-risk-ink:'+(r.warning?'#8a4700':r.safe?'#146c3c':r.high?'#a7242a':'#20252b')+'" aria-label="'+E(name)+' '+r.level+', '+E(region)+', 올해 사고 '+r.count+'건"><span class="sd450-marker-label">'+E(name)+'</span></button>';
}
function mapHtml(){
 const a=dashboardRows(),mapped=a.filter(pos),high=a.filter(s=>risk(s.site_id).high);

 const legend=`<div class="sd450-primary-legend" role="group" aria-label="지도 색상 표시 기준">
  <span><i class="sd450-dot safe"></i>안전: 올해 사고 0건</span>
  <span><i class="sd450-dot normal"></i>일반: 올해 사고 1~2건</span>
  <span><i class="sd450-dot warning"></i>주의: 올해 사고 3~4건</span>
  <span><i class="sd450-dot high"></i>고위험: 올해 사고 5건 이상</span>
 </div>`;
 return '<section class="panel sd450-map-panel" data-sd450-map><div class="sd450-map-head"><div><div class="ey">SITE DISTRIBUTION</div><h2>전국 사업장 분포</h2>'+(loadError?'<small role="status">최신 정보 불러오기 실패</small>':'')+'</div><div class="sd450-map-badges"><span class="sd450-map-badge">사업장 '+a.length+'개</span><span class="sd450-map-badge risk">고위험 '+high.length+'개</span></div></div><div class="sd450-map-layout"><div class="sd450-map-wrap"><div class="sd450-map-frame"><div class="sd450-map-viewport" tabindex="0" aria-label="사업장 지도. 클릭 또는 탭한 뒤 확대·축소와 이동을 사용할 수 있습니다"><div class="sd450-map-canvas"><img class="sd450-map-img" src="korea-map-natural-earth-10m.svg?v=4.4.19-r1" alt="대한민국 지도"></div><div class="sd450-annotations">'+'<svg class="sd450-marker-links" aria-hidden="true"></svg>'+mapped.map(marker).join('')+'</div><button type="button" class="sd450-map-lock" data-map-lock aria-pressed="false">지도 조작하려면 클릭/탭</button></div>'+legend+'</div><div class="sd450-map-tools" role="group" aria-label="지도 확대 축소"><button type="button" data-map-zoom="out" aria-label="지도 축소">−</button><output data-map-scale aria-live="polite">120%</output><button type="button" data-map-zoom="in" aria-label="지도 확대">+</button><button type="button" data-map-zoom="reset">전체 보기</button></div><p class="sd450-map-help">기본 잠금 · 지도 클릭/탭 후 드래그 이동 · 마우스 휠/두 손가락으로 확대·축소</p><div class="sd450-map-source">지도 윤곽: Natural Earth 1:10m 공개 데이터 · 소피아그린 위치: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap 기여자</a></div></div><aside class="sd450-map-side"></aside></div></section>';
}
// Displace display points only, in screen pixels; stored address coordinates stay unchanged.
function spreadPoints(points,gap=9){
 // Half a marker diameter is sufficient: ordinary nearby points stay put.
 const isolated=points.filter(p=>points.every(q=>p===q||Math.hypot(p.x-q.x,p.y-q.y)>=gap));
 const placed=isolated.map(p=>({...p})),byId=new Map(placed.map(p=>[p.id,p]));
 for(const p of points){if(byId.has(p.id))continue;let best={...p},found=false;
  for(let radius=0;radius<=24&&!found;radius+=.5){const steps=radius?48:1;
   for(let i=0;i<steps;i++){const angle=i*Math.PI*2/steps,c={...p,x:p.x+Math.cos(angle)*radius,y:p.y+Math.sin(angle)*radius};
    if(placed.every(q=>Math.hypot(c.x-q.x,c.y-q.y)>=gap+1)){best=c;found=true;break}
   }
  }
  placed.push(best);byId.set(p.id,best);
 }
 return points.map(p=>byId.get(p.id));
}
function touchMap(){return touchUsed||(typeof navigator!=='undefined'&&navigator.maxTouchPoints>0)||matchMedia('(hover: none), (pointer: coarse), (max-width: 560px)').matches}
// Choose the label anchor only when it is opened, never while panning/pinching.
function anchorLabel(button,viewport){
 const label=button.querySelector('.sd450-marker-label'),b=button.getBoundingClientRect(),v=viewport.getBoundingClientRect();
 const x=b.left-v.left,y=b.top-v.top,w=label.offsetWidth,h=label.offsetHeight;
 const points=[...viewport.querySelectorAll('.sd450-marker:not([hidden])'),...viewport.closest('.sd450-map-frame').querySelectorAll('.sd450-primary-legend,[data-map-lock]')].map(el=>{const r=el.getBoundingClientRect();return {x:r.left-v.left-3,y:r.top-v.top-3,w:r.width+6,h:r.height+6}});
 let anchor=null;
 for(let gap=10;gap<=100&&!anchor;gap+=10){
  const candidates=[[x+(b.width-w)/2,y-h-gap],[x+(b.width-w)/2,y+b.height+gap],[x+b.width+gap,y+(b.height-h)/2],[x-w-gap,y+(b.height-h)/2],[x+b.width+gap,y-h-gap],[x-w-gap,y-h-gap],[x+b.width+gap,y+b.height+gap],[x-w-gap,y+b.height+gap]];
  anchor=candidates.find(([lx,ly])=>lx>=3&&ly>=3&&lx+w<=viewport.clientWidth-3&&ly+h<=viewport.clientHeight-3&&!points.some(p=>lx<p.x+p.w&&lx+w>p.x&&ly<p.y+p.h&&ly+h>p.y));
 }
 if(!anchor)anchor=[Math.max(3,Math.min(viewport.clientWidth-w-3,x+(b.width-w)/2)),y>=h+10?y-h-10:y+b.height+8];
 label.style.left=anchor[0]-x-button.clientLeft+'px';label.style.top=anchor[1]-y-button.clientTop+'px';
}
function bindMap(root,a){
 const viewport=root.querySelector('.sd450-map-viewport'),stage=root.querySelector('.sd450-map-canvas');if(!viewport||!stage)return;
 if(mapResize)mapResize.disconnect();
 const overlay=root.querySelector('.sd450-annotations'),buttons=Array.from(overlay.querySelectorAll('[data-sd450-map-site]')),lock=root.querySelector('[data-map-lock]');
 let interactive=false;
 const setInteractive=on=>{
  interactive=!!on;viewport.classList.toggle('map-interactive',interactive);viewport.dataset.mapInteractive=interactive?'1':'0';
  viewport.setAttribute('aria-label',interactive?'사업장 지도 조작 중. 드래그, 휠 또는 두 손가락으로 이동과 확대·축소가 가능합니다':'사업장 지도. 클릭 또는 탭한 뒤 확대·축소와 이동을 사용할 수 있습니다');
  if(lock){lock.setAttribute('aria-pressed',String(interactive));lock.textContent=interactive?'지도 조작 중 · 종료':'지도 조작하려면 클릭/탭'}
  if(!interactive){pointers.clear();gesture=null;viewport.classList.remove('dragging')}
 };
 const draw=()=>{
  viewport.classList.toggle('sd450-touch-map',touchMap());
  const w=viewport.clientWidth,h=viewport.clientHeight,z=mapState.zoom;if(!w||!h)return;
  const imageSize=getComputedStyle(stage.firstElementChild).objectFit==='cover'?Math.max(w,h):Math.min(w,h);
  // Center mainland + Jeju bounds in the source SVG, including northern Gangwon.
  if(mapState.home){
   mapState.x=w/2-(344.84/760*imageSize+(w-imageSize)/2)*z;
   mapState.y=h/2-(373.26/760*imageSize+(h-imageSize)/2)*z;
  }
  // Permit panning at 100%, while keeping part of the map within reach.
  mapState.x=Math.min(w*.35,Math.max(w-w*z-w*.35,mapState.x));mapState.y=Math.min(h*.35,Math.max(h-h*z-h*.35,mapState.y));
  stage.style.transform=`translate(${mapState.x}px,${mapState.y}px) scale(${z})`;viewport.classList.toggle('zoomed',z>1);
  // Match the image fit so site markers stay on the same locations in a portrait viewport.
  const points=a.filter(pos).sort((s,t)=>String(s.site_id).localeCompare(String(t.site_id))).map(s=>{const p=pos(s),xy=mapXY(...p);return {id:s.site_id,x:(xy[0]*imageSize/100+(w-imageSize)/2)*z,y:(xy[1]*imageSize/100+(h-imageSize)/2)*z}}),spread=spreadPoints(points),byId=new Map(spread.map(p=>[p.id,p]));
  buttons.forEach(b=>{const p=byId.get(b.dataset.sd450MapSite),x=Math.round(p.x+mapState.x),y=Math.round(p.y+mapState.y),size=parseFloat(getComputedStyle(b).getPropertyValue('--sd-marker-size'))||18;
   b.hidden=x<0||x>w||y<0||y>h;if(b.hidden)return;b.style.left=x-size/2+'px';b.style.top=y-size/2+'px';
   const label=b.querySelector('.sd450-marker-label');if(!label.style.left){label.style.left=(size-label.offsetWidth)/2-b.clientLeft+'px';label.style.top=-label.offsetHeight-10-b.clientTop+'px'};
  });
  const links=overlay.querySelector('.sd450-marker-links');links.setAttribute('viewBox',`0 0 ${w} ${h}`);
  links.innerHTML=spread.map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y)>2?`<line class="sd450-marker-link" x1="${points[i].x+mapState.x}" y1="${points[i].y+mapState.y}" x2="${p.x+mapState.x}" y2="${p.y+mapState.y}"/>`:'').join('');
  root.querySelector('[data-map-scale]').textContent=Math.round(z*100)+'%';root.querySelector('[data-map-zoom="out"]').disabled=z<=1;root.querySelector('[data-map-zoom="in"]').disabled=z>=4;
 };
 const zoom=(next,cx=viewport.clientWidth/2,cy=viewport.clientHeight/2)=>{next=Math.max(1,Math.min(4,next));const old=mapState.zoom;mapState.home=false;mapState.x=cx-(cx-mapState.x)*next/old;mapState.y=cy-(cy-mapState.y)*next/old;mapState.zoom=next;draw()};
 root.querySelectorAll('[data-map-zoom]').forEach(b=>b.onclick=()=>{const action=b.dataset.mapZoom;if(action==='reset'){mapState={zoom:DEFAULT_MAP_ZOOM,x:0,y:0,home:true};draw()}else zoom(mapState.zoom+(action==='in'?.5:-.5))});
 const pointers=new Map();let gesture=null,moved=false;
 if(lock)lock.onclick=e=>{e.preventDefault();e.stopPropagation();setInteractive(!interactive);if(interactive){try{viewport.focus({preventScroll:true})}catch(_){viewport.focus()}}};
 const local=e=>{const r=viewport.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}};
 const geometry=()=>{const p=Array.from(pointers.values());return p.length>1?{x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2,d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)}:{...p[0],d:0}};
 const rebase=()=>{gesture=pointers.size?{...geometry(),ox:mapState.x,oy:mapState.y,z:mapState.zoom}:null};
 const capture=()=>pointers.forEach((_,id)=>{try{viewport.setPointerCapture(id)}catch(e){}});
 viewport.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'){touchUsed=true;viewport.classList.add('sd450-touch-map')}
  if(!interactive||e.button!==0)return;if(!pointers.size)moved=false;
  pointers.set(e.pointerId,local(e));if(pointers.size>1){moved=true;capture()}rebase();
 });
 viewport.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId)||!gesture)return;pointers.set(e.pointerId,local(e));const g=geometry(),dx=g.x-gesture.x,dy=g.y-gesture.y;
  if(!moved&&pointers.size===1&&Math.hypot(dx,dy)<5)return;
  moved=true;capture();viewport.classList.add('dragging');
  const z=pointers.size>1&&gesture.d>0?Math.max(1,Math.min(4,gesture.z*g.d/gesture.d)):gesture.z;
  mapState={zoom:z,x:g.x-(gesture.x-gesture.ox)*z/gesture.z,y:g.y-(gesture.y-gesture.oy)*z/gesture.z};draw();
 });
 const stop=e=>{if(e.type==='lostpointercapture'&&e.target!==viewport)return;if(!pointers.has(e.pointerId))return;pointers.delete(e.pointerId);if(e.type==='pointercancel')moved=true;rebase();if(!pointers.size)viewport.classList.remove('dragging');if(viewport.hasPointerCapture(e.pointerId))viewport.releasePointerCapture(e.pointerId)};
 viewport.addEventListener('pointerup',stop);viewport.addEventListener('pointercancel',stop);viewport.addEventListener('lostpointercapture',stop);
 viewport.addEventListener('click',e=>{if(e.target.closest?.('[data-map-lock]'))return;if(moved){e.preventDefault();e.stopPropagation();moved=false;return}if(!interactive)setInteractive(true)},true);
 viewport.addEventListener('mouseleave',()=>{if(interactive&&!touchMap()&&!pointers.size)setInteractive(false)});
 viewport.addEventListener('keydown',e=>{if(e.key==='Escape'&&interactive){setInteractive(false);e.preventDefault()}});
 viewport.addEventListener('dragstart',e=>e.preventDefault());
 viewport.addEventListener('wheel',e=>{if(!interactive)return;e.preventDefault();const p=local(e),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?viewport.clientHeight:1);zoom(mapState.zoom*Math.exp(-Math.max(-100,Math.min(100,delta))*.0025),p.x,p.y)},{passive:false});
 setInteractive(false);draw();if(typeof ResizeObserver!=='undefined'){mapResize=new ResizeObserver(draw);mapResize.observe(viewport)}
 return {reset(){mapState={zoom:DEFAULT_MAP_ZOOM,x:0,y:0,home:true};setInteractive(false);draw()}};
}
function ranking(){
 const ranked=dashboardRows().map(s=>{const items=yearInc(s.site_id);return {s,total:items.length,person:items.filter(i=>damageBucket(i)==='person').length,property:items.filter(i=>damageBucket(i)==='property').length,customer:items.filter(i=>damageBucket(i)==='customer').length}}).filter(r=>r.total>0).sort((a,b)=>b.total-a.total||T(a.s.site_name).localeCompare(T(b.s.site_name),'ko'));
 if(!ranked.length)return '<section class="sd450-ranking"><h3>올해 사고 발생 순위</h3><p>올해 발생한 사고가 없습니다.</p></section>';
 return '<section class="sd450-ranking"><h3>올해 사고 발생 순위</h3><p>사업장을 누르면 정보와 사고를 확인할 수 있습니다.</p><div class="sd450-ranked-list">'+ranked.map((r,idx)=>'<button type="button"'+(window.ENLIncidentAnalysis?.rankAttr(ranked.map(x=>x.total),r.total)||'')+' data-sd450-select="'+E(r.s.site_id)+'"><span class="sd450-rank-number">'+(window.ENLIncidentAnalysis?.rankMeta(ranked.map(x=>x.total),r.total).rank||'—')+'</span><span><strong>'+E(r.s.site_name||r.s.site_id)+'</strong><small>대인 '+r.person+'건 / 대물 '+r.property+'건 / 고객 '+r.customer+'건'+(r.total-r.person-r.property-r.customer?' / 기타 '+(r.total-r.person-r.property-r.customer)+'건':'')+'</small></span><b>'+r.total+'건</b></button>').join('')+'</div></section>';
}
function summary(id){
 const s=master(id),r=risk(id),c=cnt(s),a=window.ENLIncidentAnalysis;
 const open=siteInc(id).filter(i=>String(i.status||'')!=='closed'&&!window.ENLContracts?.archived?.(i));
 const hasOpenUrgent=open.some(i=>!isHistorical(i)&&String(i.priority||'')==='urgent');
 const items=a?a.records(window.enlIncidentAnalysisRecords?.()||[]).filter(i=>String(i.siteId)===String(id)&&a.dateKey(i).slice(0,4)===String(new Date().getFullYear())).sort((x,y)=>a.dateKey(y).localeCompare(a.dateKey(x))):[];
 const profile='<section class="sd450-compact-info"><h3>'+E(s.site_name||id)+'</h3><p>'+E(addr(s))+'</p><dl><div><dt>인원</dt><dd>'+c.total+'명 (상용 '+c.regular+' / 일용 '+c.daily+')</dd></div><div><dt>현장소장</dt><dd>'+E(T(s.manager_name)||'미등록')+'</dd></div></dl><details><summary>사업장 정보 더 보기</summary><dl><div><dt>사업장 구분</dt><dd>'+E(T(s.site_type)||'미등록')+'</dd></div><div><dt>반장 / 파트장</dt><dd>'+E(T(s.part_name)||'미등록')+'</dd></div><div><dt>서무</dt><dd>'+E(T(s.clerk_name)||'미등록')+'</dd></div></dl></details></section>';
 const list='<section class="sd450-inline-incidents"><h3>올해 사고목록</h3><p>조회 가능한 사고 '+items.length+'건</p><div>'+items.map(i=>'<button type="button" data-sd450-incident="'+E(i.id)+'"><span>'+E(a.dateKey(i))+' / '+(damageBucket(i)==='customer'?'고객 사고':damageBucket(i)==='person'?'대인':damageBucket(i)==='property'?'대물':'기타')+'</span><strong>'+E(i.eventType||'사고유형 미입력')+'</strong></button>').join('')+(items.length?'':'<p>조회 가능한 올해 사고가 없습니다.</p>')+'</div></section>';
 return profile+'<div class="sd450-summary-stats"><b>올해 사고 '+r.count+'건</b><b>현재 미종결 '+open.length+'건</b><b class="'+(r.high?'sd450-high':r.warning?'sd450-warning':'')+'">위험도: '+r.level+'</b>'+(hasOpenUrgent?'<span class="sd450-high">미종결 긴급 관리등급 사고 있음</span>':'')+'</div>'+(!pos(s)?'<small>좌표 확인 필요</small>':'')+list+'<button type="button" class="primary" data-sd450-open="'+E(id)+'">이전 연도 포함 전체 사고목록</button>';
}
function injectInfo(){
 if(view()!=='incidents')return;
 const root=document.getElementById('view');if(!root)return;
 const selected=typeof window.enlSafetySiteFilter==='function'?window.enlSafetySiteFilter():'';
 const old=root.querySelector('[data-sd450-info]');if(old)old.remove();
 if(selected)root.insertAdjacentHTML('afterbegin',info(selected));
}
function injectMap(u){
 if(!canDashboard(u)||view()!=='stats')return;
 const root=document.getElementById('view');if(!root)return;
 markDashboardInteraction();
 const head=root.querySelector('.stats426-head');if(!head)return;
 root.querySelectorAll('[data-sd450-map]').forEach(n=>n.remove());
 const cards=root.querySelector('.stats426-cards');if(!cards)return;
 let overview=cards.closest('.incident-overview');
 if(!overview){overview=document.createElement('div');overview.className='incident-overview';head.before(overview);overview.append(head,cards);}
 overview.insertAdjacentHTML('beforeend',mapHtml());
 const side=root.querySelector('.sd450-map-side'),a=dashboardRows();
 side.insertAdjacentHTML('afterbegin','<label class="sd450-select-label" for="sd450Site">사업장 선택</label><div class="sd450-site-picker"><span class="sd450-site-value" aria-hidden="true">사업장을 선택하세요</span><select id="sd450Site"><option value="">사업장을 선택하세요</option>'+a.map(s=>'<option value="'+E(s.site_id)+'">'+E(s.site_name)+(pos(s)?'':' (좌표 확인 필요)')+'</option>').join('')+'</select></div><div data-sd450-summary role="region" aria-label="사업장 요약" aria-live="polite"></div>');
 for(const s of window.ENLContracts?.includeEnded?.([])||[])window.ENLContracts.addOption(root.querySelector('#sd450Site'),s.site_id,s.site_name);
 const controls=bindMap(root,a);
 const select=root.querySelector('#sd450Site'),card=root.querySelector('[data-sd450-summary]');
 const viewport=root.querySelector('.sd450-map-viewport'),buttons=Array.from(root.querySelectorAll('[data-sd450-map-site]'));
 const actorKey=JSON.stringify(actor(u));
 if(mapActorKey!==actorKey){mapActorKey=actorKey;labelSiteId='';preview=''}
 let named=null;
 function reveal(button){
  labelSiteId=button?.dataset.sd450MapSite||'';
  if(named===button)return;
  if(named){named.classList.remove('label-open');named.setAttribute('aria-expanded','false')}
  named=button;
  if(named){named.classList.add('label-open');named.setAttribute('aria-expanded','true');anchorLabel(named,viewport)}
 }
 function choose(id){
  show(id);
  reveal(buttons.find(b=>b.dataset.sd450MapSite===id)||null);
 }
 const show=id=>{id=a.some(s=>s.site_id===id)?id:'';preview=id;select.value=id;select.previousElementSibling.textContent=select.selectedOptions[0]?.textContent||'사업장을 선택하세요';root.querySelectorAll('[data-sd450-map-site]').forEach(b=>{const selected=b.dataset.sd450MapSite===id;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))});card.innerHTML=id?summary(id):ranking();card.scrollTop=0;const b=card.querySelector('[data-sd450-open]');if(b)b.onclick=()=>window.enlOpenSafetySiteIncidents(id);
  card.querySelectorAll('[data-sd450-select]').forEach(b=>b.onclick=()=>{markDashboardInteraction();choose(b.dataset.sd450Select)});
  card.querySelectorAll('[data-sd450-incident]').forEach(b=>b.onclick=()=>window.enlOpenIncidentReview?.(b.dataset.sd450Incident,roleNorm(u.role)==='safety',u));
 };
 select.onchange=()=>{markDashboardInteraction();choose(select.value)};
 buttons.forEach(b=>{
  b.setAttribute('aria-expanded','false');
  const peek=()=>{b.classList.add('label-peek');anchorLabel(b,viewport)};
  b.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')peek()});
  b.addEventListener('pointerleave',()=>b.classList.remove('label-peek'));
  b.addEventListener('focus',()=>{if(b.matches(':focus-visible'))peek()});
  b.addEventListener('blur',()=>b.classList.remove('label-peek'));
  b.onclick=e=>{
   markDashboardInteraction();
   if(touchMap()){
    const confirm=e.target.closest('.sd450-marker-label')||e.detail===0;
    if(named!==b||!confirm){reveal(b);return}
   }
   reveal(b);show(b.dataset.sd450MapSite);card.scrollIntoView({block:'nearest',behavior:'auto'});
  };
 });
 const panel=viewport.closest('[data-sd450-map]');
 panel.addEventListener('click',e=>{
  if(e.target.closest('[data-sd450-map-site],[data-sd450-select],.sd450-site-picker'))return;
  reveal(null);
  if(preview&&!e.target.closest('button,select,label,details,[data-sd450-summary]'))show('');
 });
 resetMapSelection=()=>{if(!root.querySelector('[data-sd450-map]'))return;show('');reveal(null);buttons.forEach(b=>b.classList.remove('label-peek'));controls?.reset();};
 show(preview);
 reveal(buttons.find(b=>b.dataset.sd450MapSite===labelSiteId)||null);
}
function enhance(u=currentUser&&currentUser()){if(!canDashboard(u)||!canDashboard(currentUser&&currentUser()))return;css();injectMap(u);injectInfo()}
async function load(u=currentUser&&currentUser()){
 const key=JSON.stringify(actor(u));if(loadedFor!==key){loadedFor=key;loaded=false;loading=false;masters=[];metrics=null;requestVersion++;}
 const request=requestVersion,signature=JSON.stringify(data&&data.incidents||[]);
 if((loaded&&Date.now()-loadedAt<60000&&metricKey===signature)||loading||!canDashboard(u)||typeof window.enlIncidentApi!=='function')return;loading=true;
 try{const r=await window.enlIncidentApi({action:'dashboard_read',actor:actor(u)},15000);if(request!==requestVersion||JSON.stringify(actor(currentUser&&currentUser()))!==key)return;if(!Array.isArray(r&&r.sites)||!Array.isArray(r&&r.metrics))throw new Error('Invalid site list');masters=r.sites.filter(Boolean);window.ENLContracts.setSites(masters);metrics=r.metrics;loaded=true;loadedAt=Date.now();metricKey=signature;loadError=false;
 const applyLoaded=()=>{if(request!==requestVersion||JSON.stringify(actor(currentUser&&currentUser()))!==key)return;if(view()==='stats'&&window.enlRenderIncidentStats){const root=document.getElementById('view'),year=root?.querySelector('#stats426Year')?.value;window.enlRenderIncidentStats(root,u,{year})}enhance(u)};
 applyLoadedWhenIdle(applyLoaded);
 }catch(e){if(request!==requestVersion)return;loadError=true;console.warn('[site-dashboard-v450] site master load skipped',e);enhance(u)}finally{if(request===requestVersion)loading=false}
}
let startupLoadTimer=null,lastDashboardInteractionAt=0,loadedRefreshTimer=null,pendingLoadedApply=null;
function flushLoadedWhenIdle(){
 if(!pendingLoadedApply)return;
 const idle=Date.now()-lastDashboardInteractionAt;
 if(lastDashboardInteractionAt&&idle<1200){if(loadedRefreshTimer)clearTimeout(loadedRefreshTimer);loadedRefreshTimer=setTimeout(flushLoadedWhenIdle,Math.max(80,1220-idle));return}
 const fn=pendingLoadedApply;pendingLoadedApply=null;loadedRefreshTimer=null;fn();
}
function markDashboardInteraction(){
 lastDashboardInteractionAt=Date.now();
 if(pendingLoadedApply){if(loadedRefreshTimer)clearTimeout(loadedRefreshTimer);loadedRefreshTimer=setTimeout(flushLoadedWhenIdle,1220)}
}
function applyLoadedWhenIdle(fn){
 pendingLoadedApply=fn;
 flushLoadedWhenIdle();
}

function scheduleEnhanceLoad(u,delay=900){if(startupLoadTimer)clearTimeout(startupLoadTimer);startupLoadTimer=setTimeout(()=>{startupLoadTimer=null;const root=document.getElementById('view');if(view()==='stats'&&!root?.querySelector('[data-sd450-map]'))enhance(u);else if(view()==='incidents'&&window.enlSafetySiteFilter?.()&&!root?.querySelector('[data-sd450-info]'))enhance(u);load(u)},delay)}
const base=window.renderShell;if(typeof base==='function'){const wrap=function(u){const out=base.apply(this,arguments);scheduleEnhanceLoad(u,900);return out};window.renderShell=wrap;try{renderShell=wrap}catch(e){}}
const cur=window.renderCurrentView;if(typeof cur==='function')window.renderCurrentView=function(u){const out=cur.apply(this,arguments);scheduleEnhanceLoad(u,900);return out};
let queued=false;
const mo=new MutationObserver(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;const u=currentUser&&currentUser();if(!canDashboard(u))return;const root=document.getElementById('view');if(!root)return;if(view()==='stats'&&root.querySelector('.stats426-cards')&&!root.querySelector('[data-sd450-map]'))enhance(u);if(view()==='incidents'&&window.enlSafetySiteFilter&&window.enlSafetySiteFilter()&&!root.querySelector('[data-sd450-info]'))enhance(u)})});
try{mo.observe(document.getElementById('app')||document.body,{childList:true,subtree:true})}catch(e){}
css();const u=currentUser&&currentUser();if(u){enhance(u);scheduleEnhanceLoad(u,1100)}
document.addEventListener('click',e=>{if(view()!=='stats')return;const panel=document.querySelector('[data-sd450-map]');if(panel&&!panel.contains(e.target)&&(preview||!mapState.home||panel.querySelector('.label-open,[data-map-lock][aria-pressed="true"]')))resetMapSelection?.();},true);
window.enlRefreshSiteDashboard450=()=>{loaded=false;load(currentUser&&currentUser())};
window.enlDashboardMetrics=()=>canDashboard(currentUser&&currentUser())&&loadedFor===JSON.stringify(actor(currentUser&&currentUser()))?metrics:null;
window.ENL_SITE_DASHBOARD_VERSION=VERSION;
})();
