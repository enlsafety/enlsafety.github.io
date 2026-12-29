/* Reports use the already authorized, filtered screen snapshot. No raw case narratives. */
(()=>{
  'use strict';
  const designatedManager='a4d40ae99563423657f4da2678b36f4caa766c42367c2bff05eabab14ba55caf';
  const key=u=>u?.active!==false && u?.id ? JSON.stringify([u.id,u.role,u.siteId||'']) : '';
  async function permitted(u){
    if(!key(u))return false;
    if(['executive','safety'].includes(u.role))return true;
    if(!['manager','final'].includes(u.role)||!window.crypto?.subtle)return false;
    // Match the stable HQ account without publishing a staff name or raw ID.
    const bytes=new TextEncoder().encode('enl:incident-print:'+u.id);
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')===designatedManager;
  }
  const number=n=>n.toLocaleString('ko-KR');
  const count=n=>number(n)+'건';
  const money=(v,known,total)=>!total?'—':known?number(v)+'원':'미확인';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const label=v=>{const chars=Array.from(String(v||'미입력'));return esc(chars.slice(0,46).join(''))+(chars.length>46?'…':'')};
  const site=id=>label(window.ENLIncidentAnalysis.siteName(id));
  const panel=(title,content,aside='')=>`<div class="ip-block"><div class="ip-heading"><b>${title}</b><span>${aside}</span></div>${content}</div>`;
  function totals(s){
    const items=[['전체 사고',s.total],['대인',s.person],['대물',s.property],['고객',s.customer],['미종결',s.rows.filter(i=>i.status!=='closed'&&!window.ENLContracts?.archived?.(i)).length]];
    const other=s.total-s.person-s.property-s.customer;
    return `<div class="ip-metrics">${items.map(([k,n])=>`<div>${k}<strong>${count(n)}</strong></div>`).join('')}
      <div>확인된 피해비용<strong>${money(s.cost,s.knownCost,s.total)}</strong></div></div>
      <div class="ip-note">${s.total?'고객 사고는 대인·대물에서 제외'+(other?'　기타 '+count(other):'')+'　|　피해비용 확인 '+count(s.knownCost)+' · 미확인 '+count(s.total-s.knownCost):'선택한 기간에 등록된 사고가 없습니다.'}</div>`;
  }
  // Classify sites using the same period as the report.
  function exposure(s){
    const high=new Set(),warning=new Set();
    for(const entry of s.sites){
      if(['미입력','site-hq'].includes(entry.label))continue;
      const risk=window.enlSiteIncidentRisk(entry.label,entry.count);
      if(risk.high)high.add(entry.label);
      if(risk.warning)warning.add(entry.label);
    }
    const badge=id=>high.has(id)?'<span class="ip-flag ip-high">고위험</span>':warning.has(id)?'<span class="ip-flag ip-warning">주의</span>':'';
    return {high,warning,badge};
  }
  function monthly(s){
    const peak=Math.max(1,...s.months.map(v=>v.count));
    const chart=s.months.map(({count:n},idx)=>{
      const bar=`<b>${number(n)}</b><i style="border-bottom-width:${n?Math.max(.65,18*n/peak):0}mm"></i>`;
      return `<div><div class="ip-bars">${bar}</div><span>${idx+1}월</span></div>`;
    }).join('');
    return panel('월별 사고 발생','<div class="ip-months">'+chart+'</div>','발생일 기준 · 단위 건');
  }
  function distribution(title,items,risk){
    const top=items.slice(0,5);
    return panel(title,top.map(v=>{
      const cls=risk?.high.has(v.label)?' ip-high':risk?.warning.has(v.label)?' ip-warning':'';
      return `<div class="ip-row${cls}"><span>${risk?risk.badge(v.label)+site(v.label):label(v.label)}</span><b>${count(v.count)}</b>
        <i style="width:${100*v.count/top[0].count}%"></i></div>`;
    }).join('')||'등록자료 없음',items.length>5?'상위 5개':'');
  }
  function costTable(s,m){
    const p=m?.previous;
    const columns=[['전체',s.total,s.cost,s.knownCost],['대인',s.person,s.personCost,s.knownPersonCost],['대물',s.property,s.propertyCost,s.knownPropertyCost],['고객',s.customer,s.customerCost,s.knownCustomerCost]];
    const other=s.total-s.person-s.property-s.customer;
    if(other||(p&&p.total>p.person+p.property+p.customer))columns.push(['기타',other,0,0]);
    const values=p?[p.total,p.person,p.property,p.customer,p.total-p.person-p.property-p.customer]:[];
    function comparison(n,before){
      const d=n-before;
      const trend=!p.total||!s.total?'—':d===0?'동일':count(Math.abs(d))+(d>0?' 증가':' 감소');
      return `<span>${p.total?count(before):'자료 없음'}</span><b>${s.total?count(n):'자료 없음'}</b><b class="${d>0&&p.total?'ip-high':''}">${trend}</b>`;
    }
    return panel(p?'사고 구분별 전년 동기 비교':'피해비용 집계',
      `<div class="ip-table${p?' ip-yoy':''}"><div><b>구분</b>${p?'<b>'+(m.year-1)+'년 동기</b><b>'+m.year+'년</b><b>증감</b>':'<b>사고 건수</b>'}<b>금액 미확인</b><b>확인 금액</b></div>
      ${columns.map(([name,n,c,k],i)=>`<div><span>${name}</span>${p?comparison(n,values[i]):'<span>'+count(n)+'</span>'}<span>${count(n-k)}</span><b>${money(c,k,n)}</b></div>`).join('')}</div>`,
      p?'피해비용은 확인한 금액만 합산':'진료비 및 복구 예상비용');
  }
  function dashboard(s,risk){
    const ranking=`<div class="ip-columns">${distribution('사고유형',s.types)}${distribution('운영 사업장',s.sites.filter(v=>!window.ENLContracts?.ended?.(v.label)),risk)}</div>`;
    const actions=s.types.filter(x=>x.label!=='미입력').slice(0,3).map(x=>
      `<div class="ip-line"><b>${label(x.label)} · ${count(x.count)}</b><span>${esc(window.ENLIncidentAnalysis.prevention(x.label)[0])}</span></div>`).join('');
    return [monthly(s),
      ranking,costTable(s),panel('우선 점검 제안',actions||'유형별 점검 제안을 위한 자료가 없습니다.',`유형 미입력 ${count(s.missingType)} · 원인 미입력 ${count(s.missingCause)}`)];
  }
  function strategy(s,m,goal,risk){
    const focusRisk=m.focusYear===m.year?risk:exposure(m.annual);
    const p=m.previous;
    const delta=window.ENLIncidentAnalysis.change(s.total,p.total,!!s.total&&!!p.total);
    const goals=window.ENLAnalysisTargets.report(m,goal);
    const plans=m.focus.slice(0,3).map(g=>{
      const [,action,metric]=window.ENLIncidentAnalysis.prevention(g.type);
      return `<div class="ip-plan"><b>${focusRisk.badge(g.id)}${site(g.id)}　·　${label(g.type)}　${window.ENLIncidentAnalysis.focusTrend(m,g)}</b><div>${esc(action)}</div><div class="ip-check">효과 확인　${esc(metric)}</div></div>`;
    }).join('');
    const prior=p.total?count(p.total):'자료 없음';
    const current=s.total?count(s.total):'자료 없음';
    const cost=v=>money(v.cost,v.knownCost,v.total)+' (확인 '+count(v.knownCost)+')';
    const comparison=`<div class="ip-alert ip-actual">${m.year-1}년 동기 <b>${prior}</b>　→　${m.year}년 ${m.end.endsWith('-12-31')?'실적':'누계'} <b>${current}</b><b class="${p.total&&s.total>p.total?'ip-high':''}">${esc(delta)}</b></div>`;
    return [comparison,
      panel((m.year+1)+'년 사고 감소 목표',goals.html,goals.status),
      costTable(s,m),
      `<div class="ip-note">피해비용　전년 동기 ${cost(p)}　→　${m.year}년 ${cost(s)}</div>`,
      `<div class="ip-alert">중대 가능성·피해 표시 <b class="${m.urgent.length?'ip-high':''}">${count(m.urgent.length)}</b>　·　원인 미입력 <b>${count(s.missingCause)}</b>　·　미종결 <b>${count(s.rows.filter(i=>i.status!=='closed'&&!window.ENLContracts?.archived?.(i)).length)}</b></div>`,
      panel((m.year+1)+'년 중점 보완 및 실행계획',plans||'개선 대상을 선정할 자료가 없습니다.',m.focusYear+'년 사업장·유형별 상위 3개 · 위험등급은 사업장 기준')];
  }
  function appendRegister(paper,s,risk,head){
    if(!s.total)return;
    const a=window.ENLIncidentAnalysis,workflow=window.enlPreventionList;
    const order=new Intl.Collator('ko-KR',{numeric:true});
    const groups=new Map();
    for(const row of s.rows){
      const id=String(row.siteId||'').trim();
      if(!groups.has(id))groups.set(id,{id,name:id?a.siteName(id):'사업장 미입력',rows:[]});
      groups.get(id).rows.push(row);
    }
    const sorted=[...groups.values()].sort((x,y)=>window.ENLContracts?.last?.(x.id,y.id)||Number(!x.id)-Number(!y.id)||order.compare(x.name,y.name)||order.compare(x.id,y.id));
    const stages={reported:'검토 대기',supplement_any:'보완 중',plan_missing:'계획 대기',action_progress:'조치 중',action_review:'조치 확인',approval:'결재 중',closed:'종결'};
    const categories={person:'대인',property:'대물',customer:'고객',other:'기타'};
    const rows=[];
    for(const g of sorted){
      g.rows.sort(workflow.newestOccurrence);
      for(const i of g.rows){
        const amount=a.cost(i),type=categories[window.ENLDamage.bucket(i)]||'기타';
        const state=window.ENLContracts?.archived?.(i)?'사업장 종료':i.status==='supplement_submitted'?'보완 검토':stages[workflow.stageOf(i)]||'미종결';
        const severity=risk.high.has(g.id)?'ip-high':risk.warning.has(g.id)?'ip-warning':'';
        const name=`<b class="${window.ENLContracts?.ended?.(g.id)?'enl-ended-label':severity}">${esc(g.name)} <span>· ${count(g.rows.length)}</span></b>`;
        const line=document.createElement('div');
        line.className='ip-entry';
        line.innerHTML=`<span>${rows.length+1}</span><span></span><span>${esc(a.dateKey(i).replaceAll('-','.'))}</span><span>${type}</span>
          <span>${esc(String(i.eventType||'').trim()||'미입력')}</span><span>${amount===null?'미확인':number(amount)}</span><span>${state}</span>`;
        rows.push({line,name,g});
      }
    }
    const header=head.replace(/<div class="ip-title">.*?<\/div>/,'<div class="ip-title">사업장별 사고 발생 현황</div>');
    const legend='사업장명 옆 숫자는 기간 합계　·　고위험 5건 이상 / 주의 3~4건　·　계약 종료 사업장 등급 제외';
    const makePage=()=>{
      const page=document.createElement('div');
      page.className='ip-sheet ip-register';
      page.innerHTML=`${header}<div class="ip-overview"><b>전체 ${count(s.total)}　·　${number(groups.size)}개 사업장</b><span>운영 · 종료별 가나다순　/　발생일 최신순</span></div>
        <div class="ip-grid"><div class="ip-entry ip-fields"><span>번호</span><span>사업장 · 건수</span><span>발생일</span><span>구분</span><span>사고유형</span><span>피해비용(원)</span><span>처리 상태</span></div></div>
        <div class="ip-foot"><span>${legend}</span><b data-ip-page>0 / 0</b></div>`;
      paper.append(page);
      return page;
    };
    // Measure at the final physical width, then paginate whole records. Repeat the site on continuation pages.
    const first=makePage(),grid=first.querySelector('.ip-grid');
    const fill=(entry,start)=>{
      entry.line.classList.toggle('ip-start',start);
      entry.line.children[1].innerHTML=start?entry.name:'';
    };
    rows.forEach((entry,k)=>{fill(entry,entry.g!==rows[k-1]?.g);grid.append(entry.line)});
    const max=268*96/25.4;
    if(first.scrollHeight>max)first.classList.add('ip-dense');
    if(first.scrollHeight>max){
      const heights=rows.map(({line})=>line.getBoundingClientRect().height);
      const available=max-first.getBoundingClientRect().height+heights.reduce((x,y)=>x+y,0);
      let room=available,target=grid;
      for(let k=0;k<rows.length;k++){
        const item=rows[k];
        if(room<heights[k]){
          const next=makePage();
          next.classList.add('ip-dense');
          target=next.querySelector('.ip-grid');
          fill(item,true);
          target.append(item.line);
          room=available-item.line.getBoundingClientRect().height;
        }else{
          if(target!==grid)target.append(item.line);
          room-=heights[k];
        }
      }
    }
    const pages=paper.querySelectorAll('[data-ip-page]');
    pages.forEach((el,i)=>el.textContent=(i+1)+' / '+pages.length);
  }
  let dispose;
  function printSummary(snapshot,valid){
    dispose?.();
    const {year,summary:s,comparison:m,goal}=snapshot;
    const ready=window.enlIncidentServerReady?.()===true;
    const title=year+'년 '+(m?'사고 종합분석 및 계획':'사고 대시보드');
    const scope=snapshot.site?site(snapshot.site):'전체 사업장';
    const date=new Date(Date.now()+32400000).toISOString().slice(0,10);
    const head=`<div class="ip-head"><div>이앤엘　 /　 안전보건관리</div><span>출력일　${date}</span></div>
      <div class="ip-title">${title}</div><div class="ip-sub">${scope}　·　${year}-01-01 ~ ${m?esc(m.end):year+'-12-31'}　·　${ready?'동기화된 자료':'최신 자료 확인 전'}</div>`;
    const foot='최초사고보고 기준 · 미확인 금액 제외 · '+(m?'실행계획은 검토 제안이며 승인 여부는 별도 확인':'계약 종료 사업장은 위험등급 표시에서 제외');
    const risk=exposure(s);
    const parts=m?strategy(s,m,goal,risk):[totals(s),...dashboard(s,risk)];
    const paper=document.createElement('div'),style=document.createElement('style');
    paper.id='incident-paper';paper.setAttribute('aria-hidden','true');
    style.textContent='@page { size:A4 portrait; margin:12mm }';
    const page=(body,num)=>`<div class="ip-sheet">${head}${body.join('')}<div class="ip-foot"><span>${foot}</span><b data-ip-page>${num}</b></div></div>`;
    paper.innerHTML=page(parts,'1 / 1');
    const before=document.title;
    const verify=()=>{if(!valid())cleanup()};
    function cleanup(){
      paper.remove();style.remove();document.title=before;
      window.removeEventListener('beforeprint',verify);
      window.removeEventListener('afterprint',cleanup);
      window.removeEventListener('pagehide',cleanup);
      dispose=null;
    }
    document.head.append(style);document.body.append(paper);
    dispose=cleanup;
    try{
      if(getComputedStyle(paper).getPropertyValue('--ip-loaded').trim()!=='1')throw Error('print stylesheet missing');
      const fits=()=>Array.from(paper.children).every(el=>el.scrollHeight<=270*96/25.4&&el.scrollWidth<=el.clientWidth+1);
      if(!fits())paper.classList.add('ip-compact');
      if(!fits()){
        paper.classList.remove('ip-compact');
        const split=m?4:2;
        paper.innerHTML=page(parts.slice(0,split),'1 / 2')+page(parts.slice(split),'2 / 2');
        if(!fits())paper.classList.add('ip-compact');
      }
      if(!m)appendRegister(paper,s,risk,head);
      if(!fits()||!valid())throw Error('invalid print layout or session');
      document.title='이앤엘 '+title;
      window.addEventListener('beforeprint',verify);
      window.addEventListener('afterprint',cleanup);
      window.addEventListener('pagehide',cleanup);
      window.print();
    }catch(error){
      cleanup();window.alert('인쇄 화면을 열 수 없습니다. 새로고침 후 다시 시도해 주세요.');
    }
  }
  async function mount(header,u,snapshot){
    const owner=key(u);
    const valid=()=>header.isConnected&&!!owner&&key(currentUser())===owner;
    if(!header||!await permitted(u).catch(()=>false)||!valid())return;
    const button=document.createElement('button');
    button.type='button';button.className='incident-print';button.textContent='출력하기';
    button.addEventListener('click',()=>{if(valid())printSummary(snapshot(),valid)});
    header.append(button);
  }
  window.ENLIncidentPrint=Object.freeze({mount});
})();
