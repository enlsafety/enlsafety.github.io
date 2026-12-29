/* Shared contract semantics. Month precision is retained; no dates are fabricated. */
(function(g){
'use strict';
const text=v=>String(v??'').trim(),esc=v=>text(v).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
let live=new Map();
// These contracts ended without a confirmed end date. Keep historic snapshots intact.
const endedIds=new Set((g.ENL_SITE_MASTER_SEED||[]).filter(s=>s.workplaceEnded).map(s=>s.site_id));
const seedClosed=new Set((g.ENL_SITE_MASTER_SEED||[]).filter(s=>s.active===false).map(s=>s.site_id));
const ended=id=>(live.get(String(id))?.active??!seedClosed.has(String(id)))===false;
const locked=id=>endedIds.has(String(id))&&ended(id);
const idOf=s=>s.site_id||s.id;
const last=(a,b)=>Number(ended(a))-Number(ended(b));
// Preserve the caller's order inside each section, including numeric and count ordering.
function sections(rows,key=idOf){
 const current=[],past=[];
 for(const row of rows)(ended(key(row))?past:current).push(row);
 return [current,past];
}
function ordered(rows,key){const [current,past]=sections(rows,key);return current.concat(past)}
function choices(rows,selected){
 const [current,past]=sections(rows);
 const render=r=>option(idOf(r),r.site_name||r.name||idOf(r),selected);
 return current.map(render).join('')+(past.length?'<optgroup label="종료 사업장" disabled class="enl-ended-group">'+past.map(render).join('')+'</optgroup>':'');
}
function divider(count){
 const node=document.createElement('div');
 node.className='enl-ended-divider';node.textContent='종료 사업장 '+count+'곳';
 return node;
}
const archived=i=>endedIds.has(i?.siteId)&&i?.siteClosure?.state==='archived'&&i.siteClosure.siteId===i.siteId;
function label(id,name){return text(name)+(ended(id)?' (사업장 종료)':'')}
function option(id,name,selected){
 const disabled=ended(id);
 return '<option value="'+esc(id)+'" '+(!disabled&&String(selected)===String(id)?'selected':disabled?'disabled class="enl-ended-site"':'')+'>'+esc(label(id,name))+'</option>';
}
function lock(el,id){
 if(!el||!ended(id))return false;
 el.disabled=true;el.classList.add('enl-ended-site');el.setAttribute('aria-disabled','true');
 return true;
}
function addOption(select,id,name){
 const item=new Option(label(id,name),id);
 let group=select.querySelector('optgroup.enl-ended-group');
 if(!lock(item,id)){select.add(item,group);return}
 if(!group){
  group=document.createElement('optgroup');group.label='종료 사업장';
  group.disabled=true;group.className='enl-ended-group';select.append(group);
 }
 group.append(item);
}
function includeEnded(rows){
 const result=[...rows],ids=new Set(result.map(s=>s.site_id||s.id));
 // Do not add seed entries to an independent, non-master directory.
 if(rows.length&&!rows.some(r=>g.ENL_SITE_MASTER_SEED?.some(s=>s.site_id===idOf(r))))return ordered(result);
 for(const id of new Set([...seedClosed,...live.keys()])){
  if(!ended(id)||ids.has(id))continue;
  const row=site(id);
  if(row.site_name)result.push({...row,id,active:false});
 }
 const [current,past]=sections(result);
 return current.concat(past.sort((a,b)=>text(a.site_name||a.name).localeCompare(text(b.site_name||b.name),'ko',{numeric:true})));
}
function badge(id){return ended(id)?' <small class="enl-ended-label">(사업장 종료)</small>':''}
function incidentDetail(i){return archived(i)?'<p class="enl-ended-label">사업장 종료로 행정 종결 · 기존 결재 이력 보존</p>':''}

function datePart(v){const s=text(v),m=/^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(s);if(!m)return '';const y=+m[1],mo=+m[2],d=m[3]?+m[3]:1;if(mo<1||mo>12||d<1||d>new Date(Date.UTC(y,mo,0)).getUTCDate())return '';return s}
function period(s={}){const raw=[text(s.start_date),text(s.contract_end_date)].filter(Boolean).join(' ~ '),start=datePart(s.start_date),end=datePart(s.contract_end_date),ordered=!start||!end||start.slice(0,Math.min(start.length,end.length))<=end.slice(0,Math.min(start.length,end.length)),verified=!!(start&&end&&ordered);return {start:ordered?start:'',end:ordered?end:'',raw,precision:start.length===7||end.length===7?'month':start&&end?'day':'unknown',verified}}

function site(id){const seed=(g.ENL_SITE_MASTER_SEED||[]).find(s=>String(s.site_id)===String(id))||{},local=typeof data!=='undefined'?(data.sites||[]).find(s=>String(s.id)===String(id))||{}:{};return {...local,...seed,...live.get(String(id)),...(ended(id)?{active:false}:{}),site_id:String(id)}}
const status=s=>s?.active===false?'closed':'active';
const closed=id=>status(site(id))==='closed';
function matches(id,filter='all'){return filter==='all'||(filter==='closed'?closed(id):!closed(id))}
function assess(s,date){const p=period(s),d=datePart(text(date).slice(0,10));let state='unknown',outside=null,reason='';if(d){if(p.start&&d.slice(0,p.start.length)<p.start){state='not_started';outside=true;reason='선택한 사고 발생일은 이앤엘의 해당 사업장 계약기간 이전입니다.'}else if(p.end&&d.slice(0,p.end.length)>p.end){state='closed';outside=true;reason='선택한 사고 발생일은 이앤엘의 해당 사업장 계약기간 이후입니다.'}else if(p.verified){state='active';outside=false}}
return {...p,statusAtOccurrence:state,outsideContractPeriod:outside,warning:reason||(state==='unknown'?'계약기간이 없거나 확인이 필요하여 사고 당시 계약상태를 판정할 수 없습니다.':''),currentStatus:status(s)}}
function snapshot(s,date,actor={},confirmed=false){const a=assess(s,date);return {version:1,siteId:text(s.site_id||s.id),occurredDate:text(date).slice(0,10),currentStatus:a.currentStatus,statusAtOccurrence:a.statusAtOccurrence,contractStartDate:a.start||null,contractEndDate:a.end||null,contractPeriodText:a.raw,datePrecision:a.precision,outsideContractPeriod:a.outsideContractPeriod,capturedAt:new Date().toISOString(),confirmation:confirmed?{confirmed:true,byId:text(actor.id||actor.personnelId),byName:text(actor.name),at:new Date().toISOString()}:null}}
function capture(id,date,actor,confirmed){return snapshot(site(id),date,actor,confirmed)}
function periodText(id){const p=period(site(id));return p.verified?p.start.replace(/-/g,'.')+' ~ '+p.end.replace(/-/g,'.')+(p.precision==='month'?' (월 기준·정확한 일자 미확인)':''):p.raw?p.raw+' · 확인 필요':'확인 필요'}
function list(){const ids=new Set([...(g.ENL_SITE_MASTER_SEED||[]).map(s=>s.site_id),...(typeof data!=='undefined'?data.sites||[]:[]).map(s=>s.id),...live.keys()]);return [...ids].filter(id=>id&&id!=='site-hq').map(site).sort((a,b)=>Number(a.active===false)-Number(b.active===false)||text(a.site_name||a.name).localeCompare(text(b.site_name||b.name),'ko'))}
function options(sel){return '<option value="">사업장 선택</option>'+choices(list(),sel)}
function setSites(rows){for(const r of rows||[])if(r.site_id)live.set(String(r.site_id),{...live.get(String(r.site_id)),...r});if(g.dispatchEvent&&typeof Event!=='undefined')g.dispatchEvent(new Event('enl-contracts-ready'))}
g.ENLContracts={datePart,period,assess,snapshot,capture,site,closed,matches,badge,detail:badge,incidentDetail,ended,locked,last,sections,ordered,choices,divider,archived,label,option,addOption,lock,includeEnded,options,list,setSites,periodText};
})(globalThis);
