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
    const items=[['전체 사고',s.total],['대인',s.person],['대물',s.property],['고객',s.customer],['미종결',s.rows.filter(i=>i.status!=='closed').length]];
    const other=s.total-s.person-s.property-s.customer;
    return `<div class="ip-metrics">${items.map(([k,n])=>`<div>${k}<strong>${count(n)}</strong></div>`).join('')}
      <div>확인된 피해비용<strong>${money(s.cost,s.knownCost,s.total)}</strong></div></div>
      <div class="ip-note">${s.total?'고객 사고는 대인·대물에서 제외'+(other?'　기타 '+count(other):'')+'　|　피해비용 확인 '+count(s.knownCost)+' · 미확인 '+count(s.total-s.knownCost):'선택한 기간에 등록된 사고가 없습니다.'}</div>`;
  }
  // Use one site classification across all months in this report, not a threshold per month.
  function exposure(s){
    const high=new Set(),warning=new Set(),a=window.ENLIncidentAnalysis;
    for(const entry of s.sites){
      if(['미입력','site-hq'].includes(entry.label))continue;
      const risk=window.enlSiteIncidentRisk(entry.label,entry.count);
      if(risk.high)high.add(entry.label);
      if(risk.warning)warning.add(entry.label);
    }
    const rows=s.rows.filter(i=>high.has(String(i.siteId||'').trim()));
    const months=Array(12).fill(0);
    for(const i of rows)months[Number(a.dateKey(i).slice(5,7))-1]++;
    const badge=id=>high.has(id)?'<span class="ip-flag ip-high">고위험</span>':warning.has(id)?'<span class="ip-flag ip-warning">주의</span>':'';
    return {high,warning,months,badge,rows};
  }
  function monthly(s,m,risk){
    const prior=m?.previous.months,limit=m?Number(m.end.slice(5,7)):12;
    const peak=Math.max(1,...s.months.map(v=>v.count),...(prior||[]).map(v=>v.count));
    const bar=(n,prev,high=0)=>{
      const height=n?Math.max(.65,12*n/peak):0,red=n?height*high/n:0;
      return `<div class="${prev?'ip-prior':'ip-now'}"><b>${number(n)}</b><i style="border-top-width:${red}mm;border-bottom-width:${height-red}mm"></i></div>`;
    };
    const legend=`<div class="ip-legend"><span>${m?'왼쪽 '+(m.year-1)+'년　/　오른쪽 '+m.year+'년':'발생일 기준'} · 단위 건</span><span class="${risk.rows.length?'ip-high':''}">◆ 고위험 사업장 발생분　${count(risk.rows.length)}</span></div>`;
    const chart=s.months.map(({count:n},idx)=>{
      const high=risk.months[idx];
      return `<div><div class="ip-bars">${idx>=limit?'—':(prior?bar(prior[idx].count,true):'')+bar(n,false,high)}</div><span>${idx+1}월</span>${high?`<b class="ip-high">◆ ${number(high)}</b>`:''}</div>`;
    }).join('');
    return panel('월별 사고 발생',legend+'<div class="ip-months">'+chart+'</div>','사업장별 기간 누계　고위험 5건 이상 · 주의 3~4건');
  }
  function distribution(title,items,risk){
    const top=items.slice(0,5);
    return panel(title,top.map(v=>{
      const cls=risk?.high.has(v.label)?' ip-high':risk?.warning.has(v.label)?' ip-warning':'';
      return `<div class="ip-row${cls}"><span>${risk?risk.badge(v.label)+site(v.label):label(v.label)}</span><b>${count(v.count)}</b>
        <i style="width:${100*v.count/top[0].count}%"></i></div>`;
    }).join('')||'등록자료 없음',items.length>5?'상위 5개':'');
  }
  function costTable(s,p){
    const columns=[['전체',s.total,s.cost,s.knownCost],['대인',s.person,s.personCost,s.knownPersonCost],['대물',s.property,s.propertyCost,s.knownPropertyCost],['고객',s.customer,s.customerCost,s.knownCustomerCost]];
    const other=s.total-s.person-s.property-s.customer;
    if(other||(p&&p.total>p.person+p.property+p.customer))columns.push(['기타',other,0,0]);
    const values=p?[p.total,p.person,p.property,p.customer,p.total-p.person-p.property-p.customer]:[];
    return panel(p?'전년 동기 비교 및 당기 피해비용':'피해비용 집계',
      `<div class="ip-table"><div><b>구분</b>${p?'<b>전년 동기</b>':''}<b>사고 건수</b><b>금액 미확인</b><b>확인 금액</b></div>
      ${columns.map(([name,n,c,k],i)=>`<div><span>${name}</span>${p?`<span>${p.total?count(values[i]):'자료 없음'}</span>`:''}<span>${count(n)}</span><span>${count(n-k)}</span><b>${money(c,k,n)}</b></div>`).join('')}</div>`,
      p?'전년 동기 확인 금액　'+money(p.cost,p.knownCost,p.total):'진료비 및 복구 예상비용');
  }
  function dashboard(s,risk){
    const ranking=`<div class="ip-columns">${distribution('사고유형',s.types)}${distribution('사업장',s.sites,risk)}${distribution('담당 업무',s.jobs)}</div>`;
    const actions=s.types.filter(x=>x.label!=='미입력').slice(0,3).map(x=>
      `<div class="ip-line"><b>${label(x.label)} · ${count(x.count)}</b><span>${esc(window.ENLIncidentAnalysis.prevention(x.label)[0])}</span></div>`).join('');
    return [monthly(s,null,risk),
      ranking,costTable(s),panel('우선 점검 제안',actions||'유형별 점검 제안을 위한 자료가 없습니다.',`유형 미입력 ${count(s.missingType)} · 원인 미입력 ${count(s.missingCause)}`)];
  }
  function strategy(s,m,goal,risk){
    const focusRisk=m.focusYear===m.year?risk:exposure(m.annual);
    const delta=window.ENLIncidentAnalysis.change(s.total,m.previous.total,!!s.total&&!!m.previous.total);
    const goals=goal?`사고 건수 <b>${count(goal.count)} 이하</b>　　피해비용 <b>${goal.cost==null?'미설정':number(goal.cost)+'원 이하'}</b>`:
      goal===null?'저장한 목표가 없습니다.':'저장 목표를 확인하지 못했습니다.';
    const plans=m.focus.slice(0,3).map(g=>{
      const [,action,metric]=window.ENLIncidentAnalysis.prevention(g.type);
      return `<div class="ip-plan"><b>${focusRisk.badge(g.id)}${site(g.id)}　·　${label(g.type)} ${count(g.count)}</b><div>${esc(action)}</div><div class="ip-check">효과 확인　${esc(metric)}</div></div>`;
    }).join('');
    return [`<div class="ip-alert">전년 동기 대비 <b>${esc(delta)}</b>　·　중대 가능성·피해 표시 <b class="${m.urgent.length?'ip-high':''}">${count(m.urgent.length)}</b>　·　원인 미입력 <b>${count(s.missingCause)}</b></div>`,
      monthly(s,m,risk),costTable(s,m.previous),
      panel((m.year+1)+'년 사고 감소 목표',`<div class="ip-alert">${goals}</div>`,'저장된 목표 기준'),
      panel((m.year+1)+'년 중점 보완 및 실행계획',plans||'개선 대상을 선정할 자료가 없습니다.',m.focusYear+'년 사업장·유형별 상위 3개 / 검토 제안')];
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
    const parts=[totals(s),...(m?strategy(s,m,goal,risk):dashboard(s,risk))];
    const paper=document.createElement('div'),style=document.createElement('style');
    paper.id='incident-paper';paper.setAttribute('aria-hidden','true');
    style.textContent='@page { size:A4 portrait; margin:12mm }';
    const page=(body,num)=>`<div class="ip-sheet">${head}${body.join('')}<div class="ip-foot"><span>${foot}</span><b>${num}</b></div></div>`;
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
