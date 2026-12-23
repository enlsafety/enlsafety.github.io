/* E&L Accident Report App v4.2.9 - recurrence prevention workflow */
(function(){
  'use strict';

  const VERSION='4.7.0-cumulative-report';
  const LEGACY_SENTINEL='후속 단계에서 안전관리자가 별도 수립';
  const MANAGER_POSITIONS=['현장소장','파트장','서무'];
  const roleNorm=v=>String(v||'')==='final'?'manager':String(v||'');
  const isSafety=u=>roleNorm(u?.role)==='safety';
  const isReader=u=>['manager','executive'].includes(roleNorm(u?.role));
  const isField=u=>['field','worker'].includes(String(u?.role||''));
  const isSiteManager=u=>isField(u)&&MANAGER_POSITIONS.includes(String(u?.position||u?.jobTitle||''));
  const text=v=>String(v??'').trim();
  const ex=v=>typeof esc==='function'?esc(v):String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot',"'":'&#39;'}[m]));
  const now=()=>typeof nowISO==='function'?nowISO():new Date().toISOString();
  const siteName=id=>{try{return siteById?.(id)?.name||window.ENL_SITE_DIRECTORY?.find(s=>String(s.id)===String(id))?.name||id||'-'}catch(e){return id||'-'}};
  const userId=u=>String(u?.personnelId||u?.id||'');
  const sameSite=(i,u)=>String(i?.siteId||'')===String(u?.siteId||'');
  const isHistorical=i=>!!i&&(String(i.recordMode||'')==='historical_transfer'||String(i?.historicalTransfer?.mode||'')==='historical_transfer'||(i?.historicalImport?.enabled===true&&i?.historicalImport?.erpApproved===true&&i?.historicalImport?.workflowExempt===true&&String(i?.historicalImport?.transferState||'')==='closed'));
  const norm=v=>String(v||'').replace(/\s+/g,'').trim().toLocaleLowerCase('ko-KR');
  const isAuthor=(i,u)=>{const rid=String(i?.reporterId||'');if(rid&&userId(u))return rid===userId(u);return !rid&&norm(i?.reporterName)===norm(u?.name)};
  const historicalClosed=i=>!!i&&i?.historicalImport?.enabled===true&&i?.historicalImport?.erpApproved===true&&i?.historicalImport?.workflowExempt===true&&String(i?.historicalImport?.transferState||'')==='closed'&&String(i?.status||'')==='closed';
  const reportAccepted=i=>!!i&&!historicalClosed(i)&&['approved','closed'].includes(String(i.status||''));
  const isFinalized=i=>!!i&&!historicalClosed(i)&&String(i.status)==='closed'&&String(i.corrective?.status)==='approved';
  const hasPlan=c=>!!c&&(!!text(c.planDetail)||!!c.planAt);
  const attachmentsHtml=arr=>typeof window.enlAttachmentGalleryHtml==='function'?window.enlAttachmentGalleryHtml(arr||[]):'';
  const bindAttachments=(root,arr)=>{try{window.enlBindAttachmentOpen?.(root,arr||[])}catch(e){}};
  const persistAttachments=arr=>(arr||[]).map(a=>typeof window.enlPersistAttachment==='function'?window.enlPersistAttachment(a):a);
  const quick=i=>typeof window.enlIncidentQuickSummary==='function'?window.enlIncidentQuickSummary(i):{headline:i?.eventType||'사고',site:siteName(i?.siteId),when:i?.occurredAt?(typeof fmt==='function'?fmt(i.occurredAt):i.occurredAt):'-'};
  const overview=i=>typeof window.enlIncidentOverviewHtml==='function'?window.enlIncidentOverviewHtml(i,{compact:true}):`<p class="summary">${ex(i?.summary||'-')}</p>`;


  function targetDate(days){
    const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+Number(days||0));
    const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');
    return `${y}-${m}-${day}`;
  }
  function suggestedOwner(i){
    const rank=new Map(MANAGER_POSITIONS.map((p,n)=>[p,n]));
    const users=Array.isArray(data?.users)?data.users:[];
    const candidates=users.filter(x=>String(x?.siteId||'')===String(i?.siteId||'')&&x?.active!==false&&isField(x)&&rank.has(text(x?.position||x?.jobTitle)))
      .sort((a,b)=>(rank.get(text(a?.position||a?.jobTitle))??99)-(rank.get(text(b?.position||b?.jobTitle))??99)||text(a?.name).localeCompare(text(b?.name),'ko'));
    const p=candidates[0],position=text(p?.position||p?.jobTitle),name=text(p?.name);
    if(!p)return '현장소장';
    if(name&&position&&name.includes(position))return name;
    return [position,name].filter(Boolean).join(' ')||'현장소장';
  }
  function incidentDraftSource(i){
    const d=i?.reportDetails||{};
    return [i?.eventType,i?.summary,d.workAction,d.incidentHow,d.environmentCause,d.behaviorCause,d.causeAnalysisNote,i?.immediateAction,d.injuryDetail,d.diagnosis,d.damagedItem,d.damageDetail,d.specialNote].map(text).filter(Boolean).join(' ');
  }
  const finish='조치 완료 후 현장소장이 이행 여부를 확인하고 사진 등 증빙을 남겨 안전관리자에게 제출한다.';
  const hazardTemplates=[
    {
      matches:(event,source)=>event==='붕괴/전도'||/강풍|안전망|방풍|펜스|휀스|구조물.{0,12}(전도|붕괴)|전도.{0,12}구조물/.test(source),
      plan:'1. 사고 관련 구조물과 동일·유사 구조물의 고정·지지·기초 상태를 즉시 점검하고 불량부는 보강 또는 사용중지한다.\n2. 강풍 등 기상 악화 시 작업중지 및 접근금지 기준을 정하고, 위험구역을 표시·통제한다.\n3. 구조물 설치·해체·이동 작업 전 고정상태와 주변 인원 유무를 확인하는 절차를 작업방법에 반영하고 TBM으로 공유한다.\n4. '+finish,
      brief:'구조물의 고정 상태를 점검하고 불량부는 보강하거나 사용을 중지한다. 강풍 시 작업중지와 접근통제 기준을 정해 공유한다.'
    },
    {
      matches:(event,source)=>/골프공|타구|티샷|샷.{0,8}(위험|충돌)|페어웨이|그린.{0,8}작업/.test(source),
      plan:'1. 코스 작업 전 경기 진행 여부를 확인하고 작업구역과 타구 위험구역을 구분해 작업자 접근을 통제한다.\n2. 캐디·경기운영·현장 작업자 간 연락방법을 정하고, 타구가 예상되거나 플레이가 접근하면 즉시 작업을 중지하고 안전구역으로 대피한다.\n3. 반복 노출 구간은 작업시간 조정, 감시자 배치, 방호시설 등 추가 통제수단을 검토·적용한다.\n4. '+finish,
      brief:'경기구역과 작업구역을 구분하고 연락체계를 정한다. 타구 접근 시 작업을 중지하고 대피한다.'
    },
    {
      matches:(event,source)=>event==='차량/중장비'||/지게차|카트|차량|중장비|굴삭기|로더|후진|충돌|부딪힘/.test(source),
      plan:'1. 사고 지점의 차량·장비 동선과 보행 동선을 분리하고 교차구간·사각지대에는 정지선, 표지, 반사경 등 필요한 통제수단을 보완한다.\n2. 후진·협소구간·시야불량 작업은 유도자 배치 또는 작업구역 출입통제를 적용하고 제한속도·정지·확인 절차를 준수한다.\n3. 운전자와 작업자에게 현장 동선 및 충돌예방 수칙을 TBM으로 재교육하고 동일 위험구간을 함께 점검한다.\n4. '+finish,
      brief:'차량과 보행자 동선을 분리하고 사각지대 표시를 보완한다. 후진 등 시야 불량 작업은 유도자 배치 또는 출입통제를 적용하고, 정지 절차를 TBM에서 재교육한다.'
    },
    {
      matches:(event,source)=>event==='넘어짐'||/미끄러|걸려|넘어짐|미끄럼|단차|바닥.{0,8}(젖|불량)/.test(source),
      plan:'1. 사고 장소와 동일 통행로의 미끄럼·단차·장애물·배수 상태를 즉시 점검하고 위험요인을 제거 또는 보수한다.\n2. 미끄럼 위험구간은 미끄럼방지 조치와 경고표지를 적용하고, 통행로 적치물 관리 기준을 정해 상시 확보한다.\n3. 작업 전 통행로 상태 확인과 적정 안전화를 포함한 넘어짐 예방수칙을 TBM으로 공유한다.\n4. '+finish,
      brief:'통행로의 미끄럼, 단차, 장애물을 제거하거나 보수한다. 미끄럼 방지와 경고표지를 적용하고 작업 전 통행로를 확인한다.'
    },
    {
      matches:(event,source)=>event==='추락'||/추락|고소작업|사다리|개구부|안전대/.test(source),
      plan:'1. 작업발판·사다리·개구부·난간 등 추락 위험설비를 점검하고 필요한 방호조치를 완료하기 전까지 해당 작업을 중지한다.\n2. 안전대 부착설비와 체결방법을 확인하고 고소작업 전 작업장소·설비·보호구 점검 절차를 적용한다.\n3. 동일 고소작업자에게 추락예방 작업방법과 금지사항을 TBM으로 재교육하고 작업 중 준수 여부를 확인한다.\n4. '+finish,
      brief:'추락 방호조치가 끝날 때까지 작업을 중지한다. 재개 전 발판과 난간, 안전대 부착설비와 체결방법을 확인한다.'
    },
    {
      matches:(event,source)=>event==='끼임'||/끼임|협착|말림|회전체|컨베이어/.test(source),
      plan:'1. 해당 설비를 즉시 정지·점검하고 방호덮개·인터록 등 위험점 방호상태를 보완한 뒤 안전확인 후 사용한다.\n2. 정비·청소·이물제거 시 전원 차단 및 재가동 방지 절차를 작업방법에 반영하고 손을 위험점에 넣는 작업을 금지한다.\n3. 동일 설비 작업자에게 끼임 예방 및 에너지 차단 절차를 재교육하고 관리감독자가 준수 여부를 확인한다.\n4. '+finish,
      brief:'설비를 정지해 방호덮개와 인터록을 점검한다. 정비 시 전원을 차단하고 재가동을 방지하며 위험점에 손을 넣지 않는다.'
    },
    {
      matches:(event,source)=>event==='베임/찔림'||/베임|찔림|절단|칼|날붙이|예초기|절삭/.test(source),
      plan:'1. 사용 공구·설비의 파손, 날, 덮개·방호장치 상태를 점검하고 불량품은 즉시 교체 또는 사용중지한다.\n2. 절단 방향, 손 위치, 보관·운반방법 등 안전 작업방법을 정하고 작업 특성에 맞는 보호구를 지급·착용한다.\n3. 동일 작업자에게 공구 취급 및 베임·찔림 예방수칙을 TBM으로 재교육한다.\n4. '+finish,
      brief:'공구와 방호장치를 점검하고 불량품은 교체하거나 사용을 중지한다. 절단 방향과 손 위치, 보호구 착용 수칙을 교육한다.'
    },
    {
      matches:(event,source)=>event==='감전'||/감전|누전|전기|활선|콘센트|전선/.test(source),
      plan:'1. 관련 전기설비의 전원을 차단하고 전선·플러그·접지·누전차단기 상태를 점검해 이상 설비는 수리 전까지 사용중지한다.\n2. 전기작업은 전원 차단과 무전압 확인 후 실시하도록 절차를 정하고 임의 활선작업을 금지한다.\n3. 동일 구역의 전기기기와 이동식 전기설비를 추가 점검하고 감전예방 수칙을 작업자에게 재교육한다.\n4. '+finish,
      brief:'전원을 차단하고 손상 설비는 수리 전까지 사용을 중지한다. 무전압 확인 후 작업하고 임의 활선작업을 금지한다.'
    },
    {
      matches:(event,source)=>event==='화재/폭발'||/화재|폭발|용접|용단|인화성|가연성|점화원/.test(source),
      plan:'1. 점화원과 가연·인화성 물질을 분리하고 누출·잔류물·주변 가연물을 제거한 뒤 안전상태를 확인한다.\n2. 화기작업은 작업 전 위험확인, 소화기 비치, 불티 비산방지, 필요 시 화재감시자 배치 등 통제절차를 적용한다.\n3. 관련 작업자에게 화재·폭발 예방과 비상조치 방법을 재교육하고 동일 위험구역을 추가 점검한다.\n4. '+finish,
      brief:'점화원과 가연물을 분리하고 누출물을 제거한다. 화기작업 전 소화기와 불티 차단 조치를 확인하고 필요 시 감시자를 배치한다.'
    },
    {
      matches:(event,source)=>event==='질식/중독'||/밀폐공간|산소농도|유해가스|질식|중독/.test(source),
      plan:'1. 해당 구역 출입을 통제하고 작업 전 산소 및 유해가스 농도를 측정해 안전기준 충족 여부를 확인한다.\n2. 필요한 환기, 감시인 배치, 출입관리 및 구조장비 등 밀폐공간 작업절차를 적용한다.\n3. 작업자와 감시인에게 질식·중독 예방 및 비상구조 절차를 재교육하고 작업 전 점검을 기록한다.\n4. '+finish,
      brief:'출입을 통제하고 작업 전 산소와 유해가스 농도를 측정한다. 환기, 감시인 배치, 구조장비 준비 절차를 적용한다.'
    },
    {
      matches:(event,source)=>event==='근골격'||/중량물|들기|운반|근골격|반복작업|부담작업/.test(source),
      plan:'1. 중량·반복 작업의 취급방법과 작업높이를 점검하고 운반구·리프트 등 보조장비 사용 또는 2인 작업을 적용한다.\n2. 불필요한 반복·비틀림·과도한 힘 사용을 줄이도록 작업순서와 작업방법을 조정한다.\n3. 작업자에게 올바른 취급자세와 근골격계 부담 예방수칙을 교육하고 동일 작업의 부담요인을 재점검한다.\n4. '+finish,
      brief:'작업높이와 취급방법을 조정하고 운반 보조장비나 2인 작업을 적용한다. 반복 동작과 과도한 힘을 줄인다.'
    },
    {
      matches:(event,source)=>event==='설비/시설 파손'||/파손|고장|설비|시설물/.test(source),
      plan:'1. 손상된 설비·시설은 사용을 중지하거나 접근을 통제하고 원상복구 또는 교체 후 안전상태를 확인한다.\n2. 동일 형식의 설비·시설을 추가 점검하고 점검주기와 이상 발견 시 보고·사용중지 기준을 보완한다.\n3. 관련 작업자에게 설비 이상 발견 시 조치절차와 임의 사용 금지사항을 공유한다.\n4. '+finish,
      brief:'손상 설비는 사용을 중지하거나 접근을 통제한다. 복구 후 안전을 확인하고 동일 설비의 점검 및 이상 보고 절차를 보완한다.'
    },
    {
      matches:(event,source)=>true,
      plan:'1. 사고 발생 장소와 동일·유사 작업의 위험요인을 즉시 점검하고 확인된 위험요인을 제거·보완한다.\n2. 해당 작업의 안전 작업방법, 작업구역 통제, 필요한 보호구 및 금지사항을 정리해 작업 전 TBM으로 공유한다.\n3. 동일 유형 작업을 추가 점검해 같은 위험요인이 남아 있지 않은지 확인한다.\n4. '+finish,
      brief:'사고 장소와 유사 작업의 위험요인을 점검해 제거하거나 보완한다. 안전작업 방법과 통제 수칙을 TBM에서 공유한다.'
    }
  ];
  function hazardDraft(i){
    const event=text(i?.eventType),source=incidentDraftSource(i);
    return hazardTemplates.find(t=>t.matches(event,source));
  }
  // Use a prepared short version only when the saved plan still matches the template.
  const planKey=v=>text(v).replace(/\s+/g,' ');
  const savedPlanBriefs=new Map(hazardTemplates.map(t=>[planKey(t.plan),t.brief]));
  window.enlSavedPlanBrief=raw=>savedPlanBriefs.get(planKey(raw));
  function autoPreventionDraft(i){
    const hazard=hazardDraft(i);
    const days=(i?.potentialMajor===true||String(i?.priority||'')==='urgent')?3:(String(i?.priority||'')==='important'||String(i?.category||'')==='person')?7:14;
    return {planDetail:hazard.plan,ownerName:suggestedOwner(i),dueDate:targetDate(days)};
  }

  let actionFilter={status:'',siteId:'',title:''};

  function statusText(i){
    if(historicalClosed(i))return '과거사고 이관종결';
    const c=i?.corrective||{},s=String(c.status||'');
    if(isFinalized(i)||s==='approved')return '재발방지조치 확인완료';
    if(s==='submitted')return window.ENLApprovalSheet.nextLabel(i)+' 대기';
    if(s==='planned')return '현장 재발방지조치 대기';
    if(s==='in_progress')return '재발방지조치 작성중';
    if(s==='rejected')return '재발방지조치 보완요청';
    return hasPlan(c)?'현장 재발방지조치 대기':'재발방지계획 수립대기';
  }
  function preventionBadge(i){
    if(historicalClosed(i)){const label='과거사고 이관종결';return typeof badge==='function'?badge('p-done',label):`<span class="field411-badge">${ex(label)}</span>`;}
    const c=i?.corrective||{},s=String(c.status||''),label=statusText(i);
    if(typeof badge!=='function')return `<span class="field411-badge">${ex(label)}</span>`;
    return badge(s==='approved'?'p-done':s==='rejected'?'p-rejected':s==='submitted'?'p-review':'p-normal',label);
  }

  function installGlobalLabels(){
    try{
      window.actionStatusName=v=>v==='planned'?'현장 재발방지조치 대기':v==='in_progress'?'재발방지조치 작성중':v==='submitted'?'조치결과 서명 대기':v==='rejected'?'재발방지조치 보완요청':v==='approved'?'재발방지조치 확인완료':'재발방지계획 수립대기';
      actionStatusName=window.actionStatusName;
    }catch(e){}
    try{window.actionBadge=i=>preventionBadge(i);actionBadge=window.actionBadge}catch(e){}
  }

  function ensureCss(){
    if(document.getElementById('prevention429Css'))return;
    const s=document.createElement('style');s.id='prevention429Css';s.textContent=`
      .prev429-list{display:grid;gap:10px}.prev429-card{border:1.5px solid #d7e3ec;border-radius:14px;background:#fff;padding:14px}.prev429-card.rejected{border-color:#e2b2b2;background:#fffafa}.prev429-top{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}.prev429-card h3{margin:9px 0 6px;color:#173b66;font-size:17px}.prev429-meta{display:flex;gap:6px;flex-wrap:wrap}.prev429-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-top:10px}.prev429-grid>div{padding:10px;border:1px solid #dfe8ef;border-radius:10px;background:#f7fafc;min-width:0}.prev429-grid b{display:block;font-size:10px;color:#667c8f;margin-bottom:4px}.prev429-grid span{display:block;color:#29475f;font-size:13px;line-height:1.45;white-space:pre-wrap;word-break:keep-all}.prev429-plan{grid-column:1/-1;border-color:#c7ddec!important;background:#f3f9fd!important}.prev429-action{grid-column:1/-1;border-color:#cfe2d7!important;background:#f5faf7!important}.prev429-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:11px}.prev429-actions button{min-height:42px;border:1px solid #b9cbd8;border-radius:9px;background:#fff;color:#264f6e;padding:0 13px;font-weight:900}.prev429-actions button.primary{border-color:#1e5d91;background:#1e5d91;color:#fff}.prev429-actions button:disabled{opacity:.55;cursor:not-allowed}.prev429-wait{margin-top:9px;padding:10px 11px;border-radius:10px;background:#fff8e9;border:1px solid #ead8a9;color:#71551d;font-size:12px;line-height:1.5}.prev429-reject{margin-top:9px;padding:10px 11px;border-radius:10px;background:#fff0f0;border:1px solid #e8bcbc;color:#8b3737;font-size:12px;line-height:1.5}.prev429-note{padding:10px 11px;border:1px solid #d4e3ed;border-radius:10px;background:#f5fafd;color:#3b607c;font-size:12px;line-height:1.55}.prev429-modal-section{margin-top:12px;border:1px solid #d9e5ed;border-radius:12px;background:#fff;overflow:hidden}.prev429-modal-section>h3{margin:0;padding:10px 12px;background:#eef6fb;color:#174d78;font-size:14px}.prev429-modal-body{padding:12px;display:grid;gap:9px}.prev429-kv{display:grid;grid-template-columns:115px minmax(0,1fr);gap:10px;line-height:1.5}.prev429-kv>b{font-size:12px;color:#577084}.prev429-kv>span{font-size:13px;color:#29465d;white-space:pre-wrap}.prev429-confirm{border:2px solid #b9d8c5;background:#f6fbf8}.prev429-confirm>h3{background:#eaf6ef;color:#286044}.prev429-flow{display:flex;gap:5px;flex-wrap:wrap;margin-top:9px}.prev429-flow span{display:inline-flex;align-items:center;min-height:27px;padding:0 8px;border-radius:999px;background:#eef4f8;color:#526d82;border:1px solid #d2e0ea;font-size:10px;font-weight:900}.prev429-flow span.on{background:#1e5d91;color:#fff;border-color:#1e5d91}.prev429-flow span.done{background:#eaf6ef;color:#2e6949;border-color:#bdd9c7}.prev429-nav-alert{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 6px;margin-left:6px;border-radius:999px;background:#cf3636;color:#fff!important;font-size:11px;font-weight:950;line-height:1;box-shadow:0 3px 8px rgba(174,44,44,.25)}.shell411-nav button.prev429-nav-attention{border-color:#cf4a4a!important;background:#fff4f4!important;color:#9b2e2e!important;box-shadow:0 0 0 2px rgba(207,54,54,.08)}.shell411-nav button.prev429-nav-attention.on{background:#a92d2d!important;color:#fff!important;border-color:#a92d2d!important}.shell411-nav button.prev429-nav-attention.on .prev429-nav-alert{background:#fff;color:#a92d2d!important}@media(max-width:620px){.prev429-grid{grid-template-columns:1fr}.prev429-plan,.prev429-action{grid-column:auto}.prev429-kv{grid-template-columns:1fr;gap:3px}.prev429-actions button{flex:1 1 145px}}
    `;document.head.appendChild(s);
  }

  // Readers receive the workflow state without the unpublished plan body.
  const planRecorded=c=>hasPlan(c)||['planned','in_progress','submitted','rejected','approved'].includes(c?.status);
  function flowHtml(i){
    const c=i?.corrective||{},accepted=reportAccepted(i),plan=planRecorded(c),fieldDone=['submitted','rejected','approved'].includes(String(c.status||'')),closed=isFinalized(i);
    const steps=[['접수완료',accepted],['재발방지계획',plan],['재발방지조치 등록',fieldDone],['작성 · 확인 · 검토',String(c.status||'')==='approved'],['경영진 결재',i.executiveApproval?.state==='approved'],['종결',closed]];
    let currentFound=false;
    return `<div class="prev429-flow">${steps.map(([label,done])=>{let cls=done?'done':'';if(!done&&!currentFound){cls='on';currentFound=true}return `<span class="${cls}">${ex(label)}</span>`}).join('')}</div>`;
  }

  function preventionPlanMissing(u=currentUser?.()){if(!isSafety(u))return 0;return [...(data?.incidents||[])].filter(i=>reportAccepted(i)&&!historicalClosed(i)&&String(i.status||'')==='approved'&&!hasPlan(i.corrective)).length}
  function patchPreventionNav(u=currentUser?.()){
    const btn=document.querySelector('.shell411-nav [data-shell-view="actions"]');if(!btn||!isSafety(u))return;
    // v4.4.43부터 안전관리자 액션 배지는 reader-experience에서 통합 계산한다.
    // 여기서는 메뉴명만 유지하고, 이전 계획대기 전용 숫자/강조는 제거한다.
    const existing=btn.querySelector('.prev429-nav-alert');if(existing)existing.remove();
    btn.classList.remove('prev429-nav-attention');
    window.enlRefreshSafetyActionBadges?.();
  }

  function reportUiRewrite(root=document){
    patchPreventionNav();
    root.querySelectorAll?.('.inc411-kv').forEach(row=>{const key=row.querySelector('b'),val=row.querySelector('span');if(!key)return;const k=text(key.textContent);if(k==='즉시 조치')key.textContent='사고조치 내용';if(k==='재발방지대책'){if(!val||['','-',LEGACY_SENTINEL].includes(text(val.textContent)))row.remove();else key.textContent='기존 재발방지대책(전환 전)'}});
    const approve=root.querySelector?.('#approveInc');if(approve&&text(approve.textContent)!=='사고 접수완료')approve.textContent='사고 접수완료';
    root.querySelectorAll?.('option[value="approved"]').forEach(o=>{if(text(o.textContent)==='승인')o.textContent='접수완료'});
    root.querySelectorAll?.('.field411-badge,.pill,.shell411-recent-status span,.inc411-card-tags span,.shell411-stat span,.shell411-site span').forEach(el=>{const t=text(el.textContent);if(t==='승인')el.textContent='접수완료';else if(t==='사고조치 검토대기')el.textContent='재발방지조치 확인대기';else if(t==='조치 미작성')el.textContent='계획 수립대기'});
    root.querySelectorAll?.('.field411-meta span,.field411-public-state .field411-badge,.field411-manager-note,.shell411-head p,.section-head p').forEach(el=>{
      const t=text(el.textContent),map={'조치 보고승인 대기':'재발방지 접수대기','조치 미작성':'재발방지계획 수립대기','조치 조치예정':'현장 재발방지조치 대기','조치 조치중':'재발방지조치 작성중','조치 검토대기':'재발방지조치 확인대기','조치 반려':'재발방지조치 보완요청','조치 승인완료':'재발방지조치 확인완료','사고보고와 사고조치의 검토상태를 각각 확인합니다.':'사고 접수부터 재발방지계획·현장조치·확인완료까지 진행상태를 확인합니다.','사고보고 상태와 사고조치 상태를 함께 표시합니다.':'사고 접수상태와 재발방지 진행상태를 함께 표시합니다.','조치 미작성은 사고보고가 승인·종결된 건 중 아직 사고조치가 작성되지 않은 건입니다.':'계획 수립대기는 사고 접수완료 후 아직 안전관리자가 재발방지계획을 등록하지 않은 건입니다.','사고보고와 사고조치는 각각 별도 상태로 관리됩니다. 사고보고 승인 후 사고조치를 작성하고, 제출된 조치는 안전관리자가 별도로 검토·승인합니다.':'사고 접수완료 후 안전관리자가 재발방지계획을 수립하고, 현장에서 조치결과를 등록하면 안전관리자가 확인 후 종결합니다.'};if(map[t])el.textContent=map[t];
    });
    root.querySelectorAll?.('h2,h3,p,small,button').forEach(el=>{const t=text(el.textContent);if(t==='승인 사고')el.textContent='접수완료 사고';else if(t==='승인 사고 조회')el.textContent='접수완료 사고 조회';else if(t==='승인 사고 현황')el.textContent='접수완료 사고 현황';else if(t==='승인 사고조치')el.textContent='확인완료 재발방지조치';else if(t==='사고조치 검토대기')el.textContent='재발방지조치 확인대기';else if(t==='조치 미작성')el.textContent='계획 수립대기';else if(t==='사고 조치')el.textContent='재발방지 관리';else if(t==='종결 사고조치')el.textContent='종결 재발방지조치';else if(t==='사고보고 승인')el.textContent='사고 접수완료';else if(t==='사고조치 승인')el.textContent='재발방지조치 확인완료';else if(t==='최종 조치')el.textContent='최종 재발방지조치'});
    root.querySelectorAll?.('[data-lifecycle-final]').forEach(section=>{const id=section.getAttribute('data-lifecycle-final'),i=(data?.incidents||[]).find(x=>String(x.id)===String(id)),c=i?.corrective||{},grid=section.querySelector('.lifecycle413-final-grid');if(grid&&text(c.planDetail)&&!grid.querySelector('[data-prevention-plan]')){const first=grid.children[0],div=document.createElement('div');div.dataset.preventionPlan='1';div.innerHTML=`<b>재발방지계획</b><span>${ex(c.planDetail)}</span>`;if(first?.nextSibling)grid.insertBefore(div,first.nextSibling);else grid.appendChild(div)}});
  }

  function eligibleForAction(u){
    let arr=[...(data?.incidents||[])].filter(reportAccepted);if(isField(u)){arr=arr.filter(i=>sameSite(i,u));if(!isSiteManager(u))arr=arr.filter(i=>isAuthor(i,u))}return arr.sort(isSafety(u)||isReader(u)?window.enlPreventionList.newestOccurrence:(a,b)=>new Date(b.occurredAt||0)-new Date(a.occurredAt||0));
  }

  // Keep the home total identical to the field action list and its access scope.
  window.enlFieldActionRecordCount=u=>eligibleForAction(u).length;

  function cardHtml(i,u){
    const c=i?.corrective||{},q=quick(i),rejected=String(c.status||'')==='rejected',plan=hasPlan(c),action=text(c.actionDetail),safety=isSafety(u),field=isField(u),reader=isReader(u);let button='상세 확인',disabled=false;
    if(safety){if(isFinalized(i))button='종결 내용 확인';else if(c.status==='submitted')button=window.ENLApprovalSheet.nextLabel(i)+' · 조치결과 보기';else if(!plan)button='재발방지계획 등록';else if(c.status==='rejected')button='보완조치 대기';else button='재발방지계획 확인·수정'}
    else if(field){if(!plan){button='안전관리자 계획 수립대기';disabled=true}else if(c.status==='submitted'){button=window.ENLApprovalSheet.nextLabel(i)+' · 조치결과 보기'}else if(c.status==='approved')button='확인완료 내용 보기';else if(c.status==='rejected')button='보완 후 다시 제출';else if(action)button='재발방지조치 수정·제출';else button='재발방지조치 등록'}else if(reader)button='사고보고서 보기';
    const work=safety||reader?window.enlSafetyWork?.(i):null,needed=work?.plan||work?.review;
    const restricted=reader&&c.status!=='approved'&&planRecorded(c);
    const owner=restricted?'열람 제한':(c.ownerName||'미지정')+' · '+(c.dueDate||'미지정');
    return `<article class="prev429-card ${needed?'task-required':''} ${rejected?'rejected':''}" data-prev-card="${ex(i.id)}"><div class="prev429-top"><div class="prev429-meta">${typeof categoryBadge==='function'?categoryBadge(i.category):''}${typeof statusBadge==='function'?statusBadge(i.status):''}${preventionBadge(i)}</div><span>${ex(q.when||'')}</span></div><h3>${ex(q.site||siteName(i.siteId))} · ${ex(q.headline||i.eventType||'사고')}</h3>${overview(i)}${flowHtml(i)}${rejected&&!restricted&&c.reviewNote?`<div class="prev429-reject"><b>안전관리자 보완요청</b><br>${ex(c.reviewNote)}</div>`:''}${!plan&&field?'<div class="prev429-wait">안전관리자가 사고 접수 후 재발방지계획을 수립하면 현장에서 조치내용을 등록할 수 있습니다.</div>':''}<div class="prev429-grid"><div><b>원인 분석</b><span>${ex(window.ENLIncidentCause.text(i))}</span></div><div><b>담당 / 완료목표</b><span>${ex(owner)}</span></div><div class="prev429-plan"><b>안전관리자 재발방지계획</b><span>${ex(restricted?'열람 제한':c.planDetail||'미등록')}</span></div><div class="prev429-action"><b>현장 재발방지조치</b><span>${ex(restricted?'열람 제한':c.actionDetail||'미등록')}</span></div></div><div class="prev429-actions">${needed?'<span class="task-chip">처리 필요</span>':''}<button type="button" class="primary" data-prev-open="${ex(i.id)}" ${disabled?'disabled':''}>${ex(button)}</button></div></article>`;
  }

  function filterMatches(i,status){const c=i?.corrective||{},s=String(c.status||'');if(!status)return true;if(status==='plan_missing')return !planRecorded(c);if(status==='planned')return planRecorded(c)&&(!s||s==='planned');return s===status}

  function renderUnifiedActions429(root,u){
    ensureCss();
    const hq=isSafety(u)||isReader(u),eligible=eligibleForAction(u);
    const base=hq?eligible.filter(i=>window.enlIncidentQueue(i)==='actions'):eligible,preset={...actionFilter};
    const heading=preset.title||(hq?'재발방지계획 및 조치':'재발방지조치');
    const description=hq?'사고보고가 승인된 건의 계획과 현장 조치 진행상태를 확인합니다.':'안전관리자가 수립한 재발방지계획에 따라 조치하고 결과를 등록합니다.';
    root.innerHTML=`<section class="panel"><div class="section-head"><div><div class="ey">RECURRENCE PREVENTION</div><h2>${ex(heading)}</h2><p>${ex(description)}</p></div></div><div class="toolbar"><div class="left">${isField(u)?'':window.enlPreventionList.siteSelect(base,preset.siteId)}<select id="prev429Status" aria-label="세부 진행상태"><option value="" ${!preset.status?'selected':''}>전체 세부 상태</option><option value="plan_missing" ${preset.status==='plan_missing'?'selected':''}>계획 수립대기</option><option value="planned" ${preset.status==='planned'?'selected':''}>재발방지조치 대기</option><option value="in_progress" ${preset.status==='in_progress'?'selected':''}>현장 작성중</option><option value="submitted" ${preset.status==='submitted'?'selected':''}>안전관리자 확인대기</option><option value="rejected" ${preset.status==='rejected'?'selected':''}>보완요청</option>${hq?'':`<option value="approved" ${preset.status==='approved'?'selected':''}>확인완료</option>`}</select></div></div>${hq?'<div data-prevention-stages></div><p role="status" data-prevention-count></p>':''}<div id="prev429List" class="prev429-list"></div></section>`;
    const siteSelect=root.querySelector('#prev429Site'),statusSelect=root.querySelector('#prev429Status');
    const stageGroup=root.querySelector('[data-prevention-stages]');
    let stage=preset.stage||'';
    const refresh=()=>{
      const site=siteSelect?.value||'',status=statusSelect?.value;
      const siteRows=site?base.filter(i=>String(i.siteId)===site):base;
      let rows=siteRows;
      if(stageGroup){
        stageGroup.innerHTML=window.enlPreventionList.stageButtons(siteRows,stage);
        if(stage)rows=rows.filter(i=>window.enlPreventionList.stageOf(i)===stage);
      }
      if(status)rows=rows.filter(i=>filterMatches(i,status));
      const count=root.querySelector('[data-prevention-count]');
      if(count)count.textContent=rows.length+'건 | 발생일 최신순';
      const list=root.querySelector('#prev429List');
      list.innerHTML=rows.map(i=>cardHtml(i,u)).join('')||'<div class="empty">표시할 재발방지 관리 건이 없습니다.</div>';
      list.querySelectorAll('[data-prev-open]').forEach(b=>{if(!b.disabled)b.onclick=()=>openCorrectiveModal429(b.dataset.prevOpen,u)});
    };
    const apply=()=>{
      actionFilter={status:statusSelect?.value||'',siteId:siteSelect?.value||'',stage,title:''};
      refresh();
    };
    if(stageGroup)stageGroup.onclick=event=>{
      const button=event.target.closest('[data-prevention-stage]');
      if(!button)return;
      stage=button.dataset.preventionStage;
      statusSelect.value='';
      apply();
      stageGroup.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    };
    siteSelect?.addEventListener('change',apply);
    statusSelect?.addEventListener('change',()=>{
      stage=({plan_missing:'plan_missing',planned:'action_progress',in_progress:'action_progress',rejected:'action_progress',submitted:'action_review'})[statusSelect.value]||'';
      apply();
    });
    refresh();reportUiRewrite(root);
  }

  function renderFieldActions429(root,u){
    ensureCss();const arr=eligibleForAction(u);root.innerHTML=`<section class="field411-screen"><section class="panel"><div class="field411-head"><div><div class="ey">RECURRENCE PREVENTION</div><h2>재발방지조치</h2><p>안전관리자가 수립한 재발방지계획을 확인하고 실제 실시한 조치와 증빙을 등록합니다.</p></div></div><div class="prev429-note">사고 최초보고 단계에서는 사고 직후 조치까지만 작성합니다. 재발방지계획은 사고 접수완료 후 안전관리자가 별도로 수립합니다.</div></section><div class="prev429-list">${arr.map(i=>cardHtml(i,u)).join('')||'<div class="field411-empty">사고가 접수완료된 뒤 안전관리자가 재발방지계획을 등록하면 이 화면에 표시됩니다.</div>'}</div></section>`;window.enlAddFieldBack?.(root,u);root.querySelectorAll('[data-prev-open]').forEach(b=>{if(!b.disabled)b.onclick=()=>openCorrectiveModal429(b.dataset.prevOpen,u)});reportUiRewrite(root);
  }

  function cumulative(i,options){return window.enlCumulativeReportHtml?.(i,{...options,presentation:'screen',includeOriginal:isSafety(currentUser())||isField(currentUser())})||overview(i);}
  const modalHead=(i,title)=>`<div class="modal-head"><div><h2>${ex(siteName(i.siteId))} · ${title}</h2><div style="margin-top:7px">${preventionBadge(i)}</div></div><button class="x" data-close>×</button></div>`;
  function historyHtml(c){
    const submissions=c.submissions||[],reviews=(c.reviewHistory||[]).filter(x=>/rejected|confirmed/.test(x.action||''));
    if(!submissions.length&&!reviews.length)return '';
    return `<details class="report410-history"><summary>이전 제출·보완 이력 (${submissions.length}회 제출)</summary>${submissions.map((x,n)=>`<section><h4>${n+1}차 제출 · ${ex(x.submittedBy||'')} · ${ex(x.submittedAt?fmt(x.submittedAt):'')}</h4><div style="white-space:pre-wrap">${ex(x.actionDetail||'')}</div><p>시행 ${ex(x.actionDate||'미입력')} / 완료 ${ex(x.actionCompletedDate||'미입력')}</p>${x.requestNote?`<p>반영한 보완요청: ${ex(x.requestNote)}</p>`:''}<div data-submission-files="${n}">${attachmentsHtml(x.afterPhotos||[])}</div></section>`).join('')}${reviews.map(x=>`<p><b>${/rejected/.test(x.action)?'보완요청':'최종확인'}</b> · ${ex(x.by||'')} · ${ex(x.at?fmt(x.at):'')}<br>${ex(x.note||'의견 없음')}</p>`).join('')}</details>`;
  }
  function mountDocument(i,target){
    const root=document.querySelector('#modalRoot .modal');if(!root)return;
    root.dataset.cumulativeIncident=i.id;
    window.enlLayoutReportTables?.(root);
    window.enlBindCumulativeReport?.(root,i);
    root.querySelectorAll('[data-submission-files]').forEach(el=>bindAttachments(el,i.corrective?.submissions?.[Number(el.dataset.submissionFiles)]?.afterPhotos||[]));
    if(target)window.enlScrollReportStage?.(root,target);
  }
  async function commitForm(form,i,u,onSuccess){
    if(form.dataset.saving==='1')return false;form.dataset.saving='1';
    i=window.enlStableSaveAttempt?.(form,i,['closedAt'])||i;
    const buttons=[...form.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
    try{if(!await window.enlCommitOrNotify(i))return false;onSuccess?.();closeModal();renderShell(u);return true;}
    finally{form.dataset.saving='0';buttons.forEach(b=>b.disabled=false);}
  }
  function openReadOnly(i,u){
    if(isReader(u)&&window.enlOpenIncidentReview)return window.enlOpenIncidentReview(i.id,false,u);
    openModal(modalHead(i,'사고 경위서')+(window.enlIncidentSummaryHtml?.(i,{includeOriginal:isSafety(u)||isField(u)})||overview(i))+historyHtml(i.corrective||{}));
    mountDocument(i,'[data-incident-summary]');
  }
  function openSafetyPlanModal(i,u){
    i=structuredClone(i);const c=i.corrective||{},plan=hasPlan(c);
    if(c.status==='approved'||isFinalized(i))return openReadOnly(i,u);
    if(c.status==='submitted'){
      openModal(modalHead(i,'재발방지조치 검토')+cumulative(i,{through:'D',highlight:'D'})+historyHtml(c)+
        `<form id="prev429ReviewForm" class="report410-stage report410-active-blue" data-report-stage="E"><h3>E. 안전관리자 검토</h3><label class="lbl"><span>확인의견 / 보완요청 사유</span><textarea id="prev429Review" rows="3" placeholder="보완이 필요한 항목과 사유를 구체적으로 입력해 주세요."></textarea></label><div class="modal-actions"><button type="button" class="btn-reject" id="prev429Reject">보완요청</button><button type="submit" class="btn-green" id="prev429Approve" disabled>검토 서명 대기</button></div></form>`);
      mountDocument(i,'[data-report-stage="D"]');const form=document.getElementById('prev429ReviewForm');
      form.onsubmit=e=>e.preventDefault();
      document.getElementById('prev429Reject').onclick=async()=>{
       const note=text(form.querySelector('#prev429Review').value);
       if(!note)return alert('보완요청 사유를 입력해 주세요.');
       if(i.officialRecord?.siteSigns?.length&&!confirm('보완 후 세 항목 모두 다시 서명해야 합니다. 보완을 요청할까요?'))return;
       const next=structuredClone(i);Object.assign(next.corrective,{status:'rejected',reviewNote:note});next.updatedAt=now();
       if(await commitForm(form,next,u))alert('보완을 요청했습니다. 재제출 후 서명을 다시 요청하세요.');
      };return;
    }
    const draft=autoPreventionDraft(i),initial=k=>Object.prototype.hasOwnProperty.call(c,k)?c[k]:draft[k];
    openModal(modalHead(i,`재발방지계획 ${plan?'수정':'작성'}`)+cumulative(i,{through:'B'})+
      `<form id="prev429PlanForm" class="report410-stage report410-active-blue" data-report-stage="C"><h3>C. 재발방지계획 <span class="incident-writer safety">안전관리자 작성</span></h3><p class="report410-current-note">${plan?'저장된 계획을 불러왔습니다. 변경할 내용만 수정해 주세요.':'기존 사고내용을 바탕으로 제안한 초안입니다. 확인한 사실에 맞게 수정해 주세요.'}</p><p class="prev429-note">원인분석은 위 승인자료에서 자동으로 연결됩니다. 변경이 필요하면 사고 조회의 「원인분석 정정」에서 사유와 함께 수정하세요.</p><label class="lbl"><span>재발방지계획 *</span><textarea id="prev429PlanDetail" rows="5" required>${ex(initial('planDetail'))}</textarea></label><div class="formgrid"><label class="lbl"><span>조치 담당자 *</span><input id="prev429Owner" value="${ex(initial('ownerName'))}" required></label><label class="lbl"><span>완료예정일 *</span><input id="prev429Due" type="date" value="${ex(initial('dueDate'))}" required></label></div><button type="submit" class="primary full">${plan?'재발방지계획 수정 저장':'재발방지계획 등록'}</button></form>`+
      (c.actionDetail?cumulative(i,{from:'D'})+historyHtml(c):''));
    mountDocument(i,'[data-report-stage="C"]');const form=document.getElementById('prev429PlanForm'),draftStore=window.ENLFormDrafts?.bind(form,u,'plan',i);
    form.onsubmit=async e=>{e.preventDefault();if(!form.reportValidity())return;const formDraft=await draftStore?.prepare();if(draftStore&&!formDraft)return;const next=structuredClone(i),out={...c};
      for(const [k,id] of [['planDetail','prev429PlanDetail'],['ownerName','prev429Owner'],['dueDate','prev429Due']])out[k]=text(form.querySelector('#'+id).value);
      if(!plan)out.status=text(c.actionDetail)?'in_progress':'planned';else if(!out.status||out.status==='none')out.status='planned';
      next._formDraft=formDraft;next.corrective=out;next.updatedAt=now();if(await commitForm(form,next,u,()=>draftStore?.clear()))alert(plan?'재발방지계획을 수정했습니다.':'재발방지계획을 등록했습니다.');
    };
  }
  // Do not invoke native validation bubbles: mobile browsers can leave them over later screens.
  function validateFieldAction(form,submitted){
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const fail=(input,message)=>{input?.classList.add('enl432-required-empty');input?.scrollIntoView({block:'center'});input?.focus({preventScroll:true});alert(message);return false;};
    for(const [id,label] of [['prev429ActionDate','실제 시행일'],['prev432CompletedDate','실제 조치 완료일']]){
      const input=form.querySelector('#'+id),value=text(input?.value);if(input)input.max=today;
      if(input?.validity.badInput)return fail(input,label+'을 올바른 날짜로 입력해 주세요.');
      if(value&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value+'T00:00:00Z'))))return fail(input,label+'을 올바른 날짜로 입력해 주세요.');
      if(value>today)return fail(input,label+'은 오늘 이후 날짜로 입력할 수 없습니다.');
      if(submitted&&!value)return fail(input,label+'을 입력해 주세요.');
    }
    const start=form.querySelector('#prev429ActionDate'),end=form.querySelector('#prev432CompletedDate');
    if(start?.value&&end?.value&&end.value<start.value)return fail(end,'실제 조치 완료일은 시행일보다 빠를 수 없습니다.');
    if(submitted){
      for(const input of form.querySelectorAll('[required]:not([disabled])')){
        if(!text(input.value))return fail(input,(input.closest('label')?.querySelector('span')?.textContent||'필수항목').replace(/\s*\*$/,'')+'을 입력해 주세요.');
      }
    }
    return true;
  }
  // The field workflow starts with the approved plan; the action form remains on the same page.
  function fieldPlanFirstHtml(i){
    const c=i.corrective||{};
    return `<section class="prev429-field-plan" data-report-stage="C" aria-labelledby="prev429FieldPlanTitle">
      <h3 id="prev429FieldPlanTitle" tabindex="-1"><span class="prev429-step-number">1</span> 재발방지계획 <span class="incident-writer safety">안전관리자 작성</span></h3>
      <p class="prev429-field-guide">아래 계획을 확인한 후 실제 조치내용을 작성해 주세요.</p>
      <div class="prev429-field-plan-text" data-prev429-plan-text>${ex(c.planDetail||'등록된 계획 내용 없음')}</div>
      <div class="prev429-field-plan-meta"><div><b>조치 담당자</b><span>${ex(c.ownerName||'미지정')}</span></div><div><b>완료예정일</b><span>${ex(c.dueDate||'미지정')}</span></div></div>
      <p class="prev429-field-plan-by">계획 수립: ${ex([c.planBy,c.planAt&&fmt(c.planAt)].filter(Boolean).join(' / ')||'미입력')}</p>
      <button type="button" class="primary prev429-plan-next" id="prev429GoAction">조치내용 작성하기 ↓</button>
    </section>
    <details class="report410-history prev429-field-context"><summary>사고 경위 및 원인분석 보기</summary>${cumulative(i,{through:'B'})}</details>`;
  }
  function bindFieldPlanNavigation(form){
    const modal=form.closest('.modal'),plan=modal?.querySelector('.prev429-field-plan');if(!modal||!plan)return;
    const moveTo=(target,heading,atTop=false)=>{
      heading?.focus({preventScroll:true});
      const head=modal.querySelector(':scope > .modal-head');
      modal.scrollTop=atTop?0:Math.max(0,modal.scrollTop+target.getBoundingClientRect().top-modal.getBoundingClientRect().top-(head?.getBoundingClientRect().height||0)-16);
    };
    modal.scrollTop=0;
    plan.querySelector('#prev429GoAction').onclick=()=>moveTo(form,form.querySelector('h3'));
    form.querySelector('#prev429BackPlan').onclick=()=>moveTo(plan,plan.querySelector('h3'),true);
  }

  function openFieldActionModal(i,u){
    i=structuredClone(i);const c=i.corrective||{},previousCost=i.reportDetails||{};
    if(!hasPlan(c))return alert('안전관리자가 재발방지계획을 등록한 뒤 조치할 수 있습니다.');
    if(c.status==='submitted'&&isSiteManager(u)){
      openModal(modalHead(i,'재발방지조치 결과 · 전자서명')+cumulative(i,{through:'D'})+historyHtml(c));
      mountDocument(i,'[data-report-stage="D"]');return;
    }
    if(!isSiteManager(u)||['submitted','approved'].includes(c.status)||isFinalized(i))return openReadOnly(i,u);
    actionPhotos=[...(c.afterPhotos||[])];
    openModal(modalHead(i,'재발방지조치 작성')+fieldPlanFirstHtml(i)+
      `<form id="prev429FieldForm" novalidate data-enl432-action="1" class="report410-stage report410-active-orange" data-report-stage="D"><div class="prev429-field-action-head"><h3 tabindex="-1"><span class="prev429-step-number">2</span> 조치 결과 <span class="incident-writer field">현장 작성</span></h3><button type="button" id="prev429BackPlan">↑ 계획 다시 보기</button></div><p class="report410-current-note">실제 실시한 조치와 증빙을 등록해 주세요.</p>${c.status==='rejected'?`<div class="prev429-reject"><b>보완요청 사항</b><p>${ex(c.reviewNote||'')}</p></div>`:''}<label class="lbl"><span>실제 실시한 재발방지조치 *</span><textarea id="prev429ActionDetail" rows="5" required>${ex(c.actionDetail||'')}</textarea></label><div class="formgrid"><label class="lbl"><span>실제 시행일 *</span><input id="prev429ActionDate" type="date" max="${targetDate(0)}" value="${ex(c.actionDate||'')}" required></label><label class="lbl"><span>실제 조치 완료일 *</span><input id="prev432CompletedDate" type="date" max="${targetDate(0)}" value="${ex(c.actionCompletedDate||c.completedDate||'')}" required></label><label class="lbl"><span>조치 담당자 *</span><input id="prev429ActionOwner" value="${ex(c.actionOwner||u.name||'')}" required></label></div><label class="lbl"><span>추가 확인사항</span><textarea id="prev429AdditionalNotes" rows="2">${ex(c.additionalNotes||'')}</textarea></label>${photoPickerHtml('action')}<div id="prev432EvidenceRequired" class="prev432-evidence-required"><b>조치 증빙 *</b><span>사진 또는 PDF 1개 이상 · <em data-prev432-count></em></span></div><details class="report410-history"><summary>사후 확인된 추가 비용</summary><div class="formgrid">${[['medicalCost','치료비'],['repairCost','수리비']].map(([k,label])=>`<label class="lbl"><span>${label} (원)</span><span class="won-entry"><input id="prev429Extra-${k}" data-won type="text" inputmode="numeric" ${previousCost[k]!=null&&previousCost[k]!==''&&!(Number(previousCost[k])===0&&previousCost[k+'Pending']===true)?'disabled':''} value="${ex(previousCost[k]??'')}"><small>원</small></span></label>`).join('')}</div></details><div class="modal-actions"><button type="button" class="btn-gray" id="prev429Draft">임시저장</button><button type="submit" class="btn-blue">안전관리자 확인요청</button></div></form>`+historyHtml(c));
    renderPhotoThumbs('action');bindPhotoButtons();mountDocument(i);
    const form=document.getElementById('prev429FieldForm');bindFieldPlanNavigation(form);
    const draftStore=window.ENLFormDrafts?.bind(form,u,'action',i);
    const save=async status=>{const formDraft=await draftStore?.prepare();if(draftStore&&!formDraft)return;if(!validateFieldAction(form,status==='submitted'))return;
      const detail=text(form.querySelector('#prev429ActionDetail').value);if(!detail)return alert('실제 조치내용을 입력해 주세요.');
      if(status==='submitted'&&!actionPhotos.length)return alert('사진 또는 PDF 증빙을 1개 이상 첨부해 주세요.');
      const next=structuredClone(i),out={...c,status,actionDetail:detail,afterPhotos:persistAttachments(actionPhotos)};
      for(const [k,id] of [['actionDate','prev429ActionDate'],['actionCompletedDate','prev432CompletedDate'],['actionOwner','prev429ActionOwner'],['additionalNotes','prev429AdditionalNotes']])out[k]=text(form.querySelector('#'+id).value);
      if(status==='submitted'&&out.actionCompletedDate>new Date(Date.now()+9*3600000).toISOString().slice(0,10))return alert('조치를 완료한 후 제출하세요. 미래 날짜는 임시저장만 할 수 있습니다.');
      if(status==='submitted'&&out.actionCompletedDate<out.actionDate)return alert('완료일은 시행일보다 빠를 수 없습니다.');
      for(const k of ['medicalCost','repairCost']){const input=form.querySelector('#prev429Extra-'+k);if(input.disabled||!text(input.value))continue;const amount=Number(input.value.replace(/,/g,''));if(!Number.isSafeInteger(amount)||amount<0)return alert('비용은 0원 이상의 정수로 입력해 주세요.');next.reportDetails={...next.reportDetails,[k]:amount};}
      next._formDraft=formDraft;next.corrective=out;next.updatedAt=now();if(await commitForm(form,next,u,()=>{draftStore?.clear();actionPhotos=[];}))alert(status==='submitted'?'조치결과를 제출했습니다. 안전관리자가 승인하면 서명 알림톡이 발송됩니다.':'재발방지조치를 임시저장했습니다.');
    };
    form.onsubmit=e=>{e.preventDefault();save('submitted')};document.getElementById('prev429Draft').onclick=()=>save('in_progress');
  }

  function openCorrectiveModal429(id,u=currentUser?.()){
    const i=(data?.incidents||[]).find(x=>String(x.id)===String(id));if(!i)return alert('사고기록을 찾지 못했습니다.');if(!reportAccepted(i))return alert('안전관리자가 사고 접수완료 처리한 뒤 재발방지 절차를 진행할 수 있습니다.');if(isField(u)&&!sameSite(i,u))return alert('소속 사업장의 사고만 확인할 수 있습니다.');if(isSafety(u))return openSafetyPlanModal(i,u);if(isField(u))return openFieldActionModal(i,u);return openReadOnly(i,u);
  }

  function installRoutes(){
    window.renderUnifiedActions=renderUnifiedActions429;window.enlRenderFieldActions=renderFieldActions429;window.openUnifiedCorrectiveModal=openCorrectiveModal429;window.enlResetActionFilter=()=>{actionFilter={status:'',siteId:'',title:''}};window.enlSetActionFilter=filter=>{actionFilter={status:filter?.status||'',siteId:filter?.siteId||'',title:filter?.title||''}};window.enlOpenActionQueue=(u,filter={})=>{const mapped=filter?.status==='submitted'?'submitted':filter?.status||'';window.enlSetActionFilter({...filter,status:mapped,title:filter?.title==='사고조치 검토대기'?'재발방지조치 확인대기':filter?.title||''});currentView='actions';renderShell(u||currentUser())};
  }
  let rewriteQueued=false;
  function scheduleRewrite(){
    if(rewriteQueued)return;
    rewriteQueued=true;
    requestAnimationFrame(()=>{
      rewriteQueued=false;
      reportUiRewrite(document);
    });
  }
  function wrapShell(){const base=window.renderShell;if(typeof base!=='function'||base.__prevention429)return;const wrapped=function(u){const out=base.call(this,u);installRoutes();scheduleRewrite();return out};wrapped.__prevention429=true;window.renderShell=wrapped;try{renderShell=wrapped}catch(e){}}

  ensureCss();installGlobalLabels();installRoutes();wrapShell();const observer=new MutationObserver(scheduleRewrite);observer.observe(document.body,{childList:true,subtree:true});reportUiRewrite(document);window.enlPreventionPlanMissingCount=preventionPlanMissing;window.enlPreventionFlowV429={version:VERSION,hasPlan,statusText,open:openCorrectiveModal429};window.ENL_PREVENTION_FLOW_VERSION=VERSION;
})();
