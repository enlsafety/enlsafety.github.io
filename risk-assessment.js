(() => {
  'use strict';
  // Site-scoped risk assessment workspaces.
  const roles=['field','safety','manager','executive'];
  const sortKo=new Intl.Collator('ko-KR',{numeric:true,sensitivity:'base'});
  const $=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if(text!==undefined&&text!==null)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const button=(text,run,cls)=>{
    const node=$('button',text,cls);node.type='button';node.onclick=run;return node;
  };
  // Keep the six existing API fields and the original eight printed sections.
  const regulation=[
    ["purpose","1. 목적·적용","이앤엘 본사와 전 사업장의 모든 작업에서 부상과 질병을 예방하기 위해 위험을 찾아 개선한다.\n도급인과 수급인은 각각 또는 함께 평가하고, 혼재작업의 위험과 조치 주체를 서로 확인한다."],
    ["roles","2. 역할과 책임","• 대표이사는 평가를 총괄하고 인력·예산을 지원하며 공통규정의 제정·개정을 승인한다.\n• 본사 안전관리자는 규정을 관리하고 평가자 교육, 현장 기술지원 및 개선 이행 점검을 맡는다.\n• 현장소장은 규정 적용을 확인한다. 관리감독자는 작업자와 위험을 찾아 개선하고 장비·설비는 전문가와 평가한다.\n• 현장 담당자는 사전 공지, 자료 수집, 결과 공유 및 기록을 맡고 작업자는 위험과 개선 의견을 제시한다."],
    ["scope","3. 평가대상","일상·비정기·비상작업 중 노출되거나 노출이 예상되는 모든 위험과 아차사고·재해 원인을 평가한다.\n코스·조경은 타구, 예초기 비산물, 전기톱 베임, 경사면 장비 전도, 폭염과 농약 노출을 확인한다.\n관수·정비는 잔압과 불시 가동, 물류는 지게차 충돌과 랙 붕괴, 연구실은 화학물질, 사무실은 반복동작을 살핀다."],
    ["when","4. 실시시기","• 최초평가는 사업장별 첫 작업을 시작하기 전에 전체 작업을 대상으로 실시한다.\n• 정기평가는 최초평가를 실시한 다음 연도부터 매년 1회 이상 실시한다. 이앤엘은 11~12월에 전체 작업을\n  재검토하고 설비 성능 저하, 안전보건 지식·경험의 변화와 기존 대책의 효과를 확인한다.\n• 수시평가는 시설·장비·약제·작업방법 변경이나 정비 등으로 기존에 파악하지 못한 위험이 생길 우려가 있거나\n  산업재해·중대산업사고가 발생하면 관련 작업 시작·재개 전에 해당 위험과 사고 원인에 대해 실시한다.\n  중대재해 시에는 근로자와 함께 해당 사업장 전체의 기존 평가 결과가 여전히 유효한지도 다시 확인한다."],
    ["process","5. 실시절차","① 작업순서·장비 설명서·물질안전보건자료를 확인한다. ② 작업자와 현장을 돌며 위험요인을 찾는다.\n③ 위험 수준과 허용 여부를 정한다. ④ 대책별 담당자·기한을 정해 실행한다. ⑤ 효과를 확인하고 공유한다.\n제거·대체 → 방호장치 등 공학적 조치 → 작업절차 변경 등 관리적 조치 → 보호구 순으로 대책을 검토한다."],
    ["level","6. 평가방법","현재 조치와 발생 가능성·피해 정도를 고려해 3단계로 판단한다. 상(사망·중대재해 우려 또는 안전조치 미흡)은\n즉시 개선하고, 중(휴업재해 우려 또는 일부 개선 필요)도 개선한다. 법정 조치를 갖추고 안전조치가 적정하며\n경미한 피해만 예상되는 ‘하’만 허용한다. 급박한 위험이 있으면 즉시 작업을 중지하고 대피한 뒤 안전을 확보한다."],
    ["people","7. 근로자 참여·결과 공유","실시 전 일정·방법을 게시하거나 앱으로 알린다. 해당 작업자는 순회점검으로 위험 파악, 수준 결정, 대책 수립과\n효과 확인에 참여한다. 직접 참여가 어려운 특별한 사정이 있으면 면담·설문 등으로 의견을 듣는다.\n근로자대표가 요구하면 일정·범위·방법을 협의해 참여시키고, 제시된 의견과 반영 결과를 기록한다."],
    ["share","결과 공유","평가 후 사업장 전 근로자에게 위험요인·등급·대책·이행 결과를 게시·교육 등으로 알린다. 신규·전환자 등\n미전달자에게는 작업 전에 알리고 중대재해 위험은 작업 전 안전점검회의(TBM)에서 반복 안내한다."],
    ["archive","8. 점검·기록 보존","현장소장은 개선이 지연되면 임시조치를 하고, 잔여 위험과 새 위험을 확인해 ‘하’가 될 때까지 추가 개선한다.\n평가일·대책 수립일·담당자·참여 근로자와 근로자대표·위험요인·등급·대책·이행 결과·공유 증빙을 통합앱에 기록한다.\n평가별 개선대책 수립을 마친 다음 날부터 3년 이상 보존한다. 법령·작업 변경 시 규정을 재검토한다."]
  ];
  const methodKeys=['purpose','scope','process','level'];
  const labelFor=k=>regulation.find(row=>row[0]===k)[1];
  function encodeRules(values){
    const {roles,when,people,share,archive}=values;
    const method=methodKeys.map(k=>labelFor(k)+'\n'+values[k]).join('\n\n');
    return {method,roles,when,people,share,archive};
  }
  function decodeRules(body){
    if(!body?.method?.startsWith(labelFor('purpose')+'\n'))return null;
    let rest=body.method;
    const values={...body};
    for(const [i,key] of methodKeys.entries()){
      const start=labelFor(key)+'\n';
      if(!rest.startsWith(start))return null;
      const next=methodKeys[i+1];
      const end=next?rest.indexOf('\n\n'+labelFor(next)+'\n'):rest.length;
      if(end<start.length)return null;
      values[key]=rest.slice(start.length,end);
      rest=rest.slice(end+2);
    }
    return values;
  }
  function ruleSections(values){
    return regulation.filter(([k])=>k!=='share').map(([k,title])=>[title,k==='people'?values.people+'\n'+values.share:values[k]]);
  }
  function printRules(values,stamp){
    const root=$('div'),table=$('table'),style=$('style','@page {size:A4 portrait;margin:12mm}');
    root.id='risk-print-page';root.className='rf-regulation';root.append(table);
    const row=(...cells)=>{
      const tr=$('tr');
      for(const [tag,text,n=1] of cells){
        const td=$(tag,text);td.colSpan=n;tr.append(td);
      }
      table.append(tr);
    };
    row(['th','위험성평가 실시규정',9]);
    row(['th','사업장명'],['td','이앤엘 전 사업장',2],['th','제정일'],['td','',2],['th','개정일'],['td','',2]);
    row(...['작성','검토지원','승인'].flatMap(t=>[['th',t],['td','(서명 / 인)',2]]));
    row(['td',stamp,9]);
    for(const [title,text] of ruleSections(values)){
      row(['th',title,9]);row(['td',text,9]);
    }
    row(['td','근거  |  산업안전보건법 제36조, 같은 법 시행규칙 제37조~제37조의4, 사업장 위험성평가에 관한 지침(고용노동부고시 제2026-73호)',9]);
    document.getElementById(root.id)?.remove();document.body.append(root);document.head.append(style);
    const cleanup=()=>{style.remove();root.remove()};
    window.addEventListener('afterprint',cleanup,{once:true});
    try{window.print()}catch(e){cleanup();throw e}
  }
  function ruleEditor(wrap,last,status,onChange,submit){
    const defaults=Object.fromEntries(regulation.map(([k,,v])=>[k,v]));
    const form=$('div',null,'risk-fields rf-reg-fields');
    const inputs=new Map();
    let structured=true;
    function fill(values){
      structured=!!values;form.replaceChildren();inputs.clear();
      const fields=structured?regulation:Object.entries(window.enlRiskFlow.rules);
      for(const [key,title] of fields){
        const label=$('label',structured&&key==='share'?'　결과 공유 방법':title);
        const area=$('textarea');
        area.value=(values||last.body)[key]||'';area.dataset.ruleField=key;
        area.oninput=onChange;area.maxLength=4000;
        area.rows=Math.max(3,area.value.split('\n').length+1);
        inputs.set(key,area);label.append(area);form.append(label);
      }
      print.hidden=!structured;
    }
    const read=()=>Object.fromEntries([...inputs].map(([k,v])=>[k,v.value.trim()]));
    const print=button('개정안 인쇄 / PDF',()=>printRules(read(),'2027. 1. 1. 기준 개정안  |  승인 후 적용'));
    const load=button('2027년 개정안 불러오기',()=>{
      if(!confirm('현재 입력 내용이 2027년 공통 개정안으로 바뀝니다. 불러올까요?'))return;
      fill(defaults);onChange();inputs.get('purpose').focus();
    });
    wrap.append($('h4','전 사업장 공통규정 '+(last?'개정':'작성')),
      $('p','2027년 1월 1일 기준 개정안을 검토하고 수정하세요. 사장 승인 전에는 현장에 적용되지 않습니다.','risk-guide'),
      load,form,print,button('사장 승인 요청',()=>{
        const missing=[...inputs.values()].find(x=>!x.value.trim());
        if(missing){status.textContent='비어 있는 항목을 작성해 주세요.';missing.focus();return}
        const values=read(),body=structured?encodeRules(values):values;
        if(Object.values(body).some(v=>v.length>4000)){
          status.textContent='목적·대상·절차·방법은 제목을 포함해 합계 4,000자까지 입력할 수 있습니다.';
          status.scrollIntoView({block:'center'});return;
        }
        if(structured&&methodKeys.some(k=>decodeRules(body)?.[k]!==values[k])){
          status.textContent='본문에 중복된 항목 제목이 있는지 확인해 주세요.';status.scrollIntoView({block:'center'});return;
        }
        submit(body);
      },'org-primary'));
    fill(last?decodeRules(last.body):defaults);
  }
  const commonSite={site_name:'본사 공통',site_id:null,common:true};
  const koreaTime=value=>new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
  function rulePad(ink,change){
    const pad=$('canvas',null,'rf-rule-ink');
    pad.width=1000;pad.height=460;
    pad.setAttribute('aria-label',change?'현장소장 자필서명 입력':'현장소장 자필서명');
    const ctx=pad.getContext('2d');
    ctx.lineWidth=6;ctx.strokeStyle='#123454';ctx.lineCap=ctx.lineJoin='round';
    function draw(){
      ctx.clearRect(0,0,1000,460);
      for(const line of ink){
        ctx.beginPath();ctx.moveTo(line[0],line[1]);
        for(let i=2;i<line.length;i+=2)ctx.lineTo(line[i],line[i+1]);
        ctx.stroke();
      }
    }
    draw();
    if(!change){pad.classList.add('readonly');return pad}
    let pointer=null,count=0;
    const point=e=>{
      if(e.pointerId!==pointer||count>=3500)return;
      const rect=pad.getBoundingClientRect();
      const x=Math.round((e.clientX-rect.left)*1000/rect.width),y=Math.round((e.clientY-rect.top)*460/rect.height);
      ink.at(-1).push(Math.max(0,Math.min(1000,x)),Math.max(0,Math.min(460,y)));count++;draw();
    };
    pad.onpointerdown=e=>{
      if(pointer!==null||e.button!==0||ink.length>=64||count>=3500)return;
      pad.setPointerCapture(e.pointerId);pointer=e.pointerId;ink.push([]);point(e);change();
    };
    pad.onpointermove=point;
    pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{if(pointer===e.pointerId)pointer=null};
    const zone=$('div',null,'rf-rule-pad');
    zone.append(pad,button('서명 지우기',()=>{pointer=null;ink.length=0;count=0;draw();change()}));
    return zone;
  }
  function collectRuleSignature(box,site,r,consent,change,act){
    const ink=[],agree=$('input'),terms=$('label',null,'rf-rule-consent'),help=$('p');
    agree.type='checkbox';agree.onchange=change;terms.append(agree,$('span',consent));
    const detail=$('textarea');detail.placeholder='현장 적용 방법이나 의견이 있다면 입력하세요 (선택)';detail.maxLength=1000;detail.oninput=change;
    box.append($('h4',site.site_name+' · 제'+r.revision+'판 전자서명'),detail,terms,rulePad(ink,change),help,
      button('현장소장 전자서명 제출',()=>{
        if(!agree.checked){help.textContent='내용을 읽고 전자서명에 동의해 주세요.';agree.focus();return}
        if(!ink.some(s=>s.length>=4)){help.textContent='서명란에 직접 서명해 주세요.';return}
        act(['ack',site.site_name+' 실시규정 제'+r.revision+'판에 전자서명'],{
          revision:r.revision,documentHash:r.document_hash,consent,ink,detail:detail.value.trim()||'실시규정 확인'
        });
      },'org-primary'));
  }
  function showRuleStatus(wrap,rows,active,admin,act,refresh,inspect){
    const box=$('details',null,'rf-box rf-rule-status'),signed=rows.filter(r=>r.confirmed_at).length;
    const names={folder:'평가 폴더 확인',missing:'현장소장 미등록',multiple:'소장 중복 등록',account:'계정 확인',phone:'휴대폰 번호 확인',
      queued:'발송 대기',sending:'발송 중',accepted:'발송 접수',failed:'발송 실패',blocked:'템플릿 확인',cancelled:'발송 취소',changed:'담당자 변경',unknown:'접수 여부 확인 필요'};
    const eligible=rows.filter(s=>s.eligibility==='ready').length;
    box.append($('summary',active?'제'+active.revision+'판 적용 · 서명 '+signed+' / '+rows.length+'곳':'승인 시 자동 발송 가능 '+eligible+' / '+rows.length+'곳'),
      $('p','전 사업장에 승인 즉시 적용됩니다. 발송 접수는 카카오톡 수신이나 서명 완료를 뜻하지 않습니다.'),button('현황 새로고침',refresh));
    for(const row of rows){
      const line=$('div',null,'rf-rule-site');
      const done=!!row.confirmed_at,ready=row.eligibility==='ready';
      const state=done?'서명 완료 · '+koreaTime(row.confirmed_at):!ready?names[row.eligibility]:names[row.delivery]||(active?'미발송':'발송 가능');
      line.append($('strong',row.site_name+(row.actor||row.recipient?' · '+(row.actor||row.recipient):'')),$('span',state));
      if(done){line.classList.add('signed');if(admin)line.append(button('서명 보기',()=>inspect(row)))}
      else if(!ready)line.classList.add('missing');
      else if(active&&admin&&(!row.delivery||['changed','failed','blocked','cancelled'].includes(row.delivery))){
        line.append(button('알림톡 발송',()=>act(['retry',row.site_name+' 현장소장에게 유료 알림톡 1건 발송'],{
          target:row.site_id,revision:active.revision,documentHash:active.document_hash,attempt:row.attempt||0,paid:true
        })));
      }
      box.append(line);
    }
    wrap.append(box);
  }
  function mount(host,user,api,sameUser){
    const admin=user.role==='safety';
    let panel,main,view,sites=[],candidates=[],selected=null,docOpen=false;
    let sequence=0,busy=false,enabled=false,listFlight,editor=null,selectedKind=null;
    let lastList=null,listedAt=0;
    function readList(force=false){
      if(!force&&lastList&&Date.now()-listedAt<30000)return Promise.resolve(lastList);
      if(force)listFlight=null;
      if(!listFlight){
        const flight=api({action:'platform_risk_list',manageFolders:admin,includeTasks:true}).then(result=>{
          if(listFlight!==flight)return listFlight||lastList||result;
          if(sameUser()&&enabled){
            lastList=result;listedAt=Date.now();sites=result.sites.sort((a,b)=>sortKo.compare(a.folder_name||a.site_name,b.folder_name||b.site_name));
            host.setRiskPending?.(sites.flatMap(s=>(s.pending||[]).map(r=>({...r,site:s.site_id,name:s.site_name}))));
            host.setTaskCount?.('risk',sites.reduce((n,s)=>n+(s.tasks||0),0));
            const active=sites.filter(s=>s.active!==false),E=window.enlDocumentEvidence;
            host.setDocumentApprovalState?.('risk',active.filter(s=>E.aggregate(Object.values(s.documentStates||{}))!=='approved').length,'위험성평가 작성 상태',active.length,'평가 완료',active.filter(s=>E.aggregate(Object.values(s.documentStates||{}))!=='empty').length);
            if(main?.querySelector('.org-site-grid'))drawSites();
            if(view)drawSummary();
          }
          return result;
        }).finally(()=>{if(listFlight===flight)listFlight=null;});
        listFlight=flight;
      }
      return listFlight;
    }
    const onScreen=()=>sameUser()&&host.dataset.workspace==='risk';
    const message=text=>{const node=$('p',text,'org-status');node.setAttribute('role','status');return node;};
    const canLeave=()=>!busy&&(!editor||editor.canLeave());
    function closeEditor(){editor?.destroy();editor=null;}
    function closeManager(){view?.closeManager();}
    function leave(){sequence++;closeEditor();closeManager();selected=null;docOpen=false;view=main=null;panel?.replaceChildren();}
    function catalog(item){
      enabled=roles.includes(user.role)&&!!item&&item.enabled!==false&&item.state!=='hidden'&&item.canEnter!==false&&(item.state==='live'||item.preview);
      if(enabled)readList().catch(()=>{});
      if(!enabled){lastList=null;host.setRiskPending?.([]);host.setTaskCount?.('risk',0);if(panel)panel.hidden=true;}
    }
    function selectedSite(){return sites.find(s=>s.site_id===selected);}
    function drawSummary(){view?.paintSummary(sites,selected,docOpen?selectedKind:null)}
    function drawSites(){
      view?.paintSites(sites);
      if(main&&(admin||user.role==='executive')&&!main.querySelector('.rf-rule-common')){
        main.prepend(button('본사 공통 실시규정 · 결재 및 서명 현황',()=>chooseType(commonSite,'rules'),'org-primary rf-rule-common'));
      }
    }
    function drawDocuments(site){view?.paintDocuments(site)}
    const F=window.enlRiskFlow;
    const phases={draft:'작성 중',chief:'현장소장 확인 대기',review:'안전관리자 검토 대기',president:'사장 최종결재 대기',final:'평가 완료'};
    const menu=[
      ['rules','실시규정','본사 공통규정과 현장 적용 확인'],
      ['initial','최초 위험성평가','첫 작업 시작 전까지'],
      ['regular','정기 위험성평가','최초평가 다음 연도부터 매년 1회 이상'],
      ['event','수시 위험성평가','사고·변경 등 관련 작업 시작 또는 재개 전'],
      ['fix','개선조치 관리','이행 기한과 잔여 위험 확인'],
      ['status','평가 현황','평가별 진행 단계와 결재 대기'],
      ['archive','평가 이력 및 증빙','확정 결과표·전자서명·인쇄']
    ];
    function describe(site){
     return menu.map(([key,title,schedule],i)=>{
      const state=site.documentStates?.[key],statusLabel=state?({approved:'완료',progress:'진행 중',empty:'미작성'})[state]:'';
      return {key,label:'0'+(i+1)+'. '+title,schedule,state,statusLabel,description:key==='rules'?site.ruleStatus||'규정 이력':statusLabel||({event:'사유별 등록',rules:'규정 이력',fix:'조치 현황',status:'진행 상황',archive:'최종본 조회'})[key]};
     });
    }
    function back(site){
     if(site.common)return button('← 사업장 목록',()=>choose(null,true),'org-back');
     return button('← 평가구분 선택',()=>{if(!canLeave())return;++sequence;closeEditor();docOpen=false;selectedKind=null;drawSummary();drawDocuments(selectedSite()||site);},'org-back');
    }
    function management(site,kind,data,seq){
     const title=menu.find(m=>m[0]===kind)[1],wrap=$('div',null,'risk-editor rf-board');
     wrap.append($('h3',(kind==='rules'&&user.role!=='field'?'본사 공통':site.site_name)+' / '+title));main.replaceChildren(back(site),wrap);
     if(kind==='rules'){
      let dirty=false;editor={canLeave:()=>!dirty||confirm('저장하지 않은 실시규정이 있습니다. 이동할까요?'),canSuspend:()=>!busy,destroy:()=>{}};
      const {rules,acks,chief,president}=data,last=rules[0],active=rules.find(r=>r.decision==='approve');
      const status=message('');wrap.append(status);
      const roster=data.roster||[],ready=roster.filter(s=>s.eligibility==='ready').length;
      const act=async(op,more={})=>{
       if(busy||seq!==sequence||!sameUser())return;
       if(op[0]==='retry'&&dirty&&!canLeave())return;
       const promptText=op[0]==='approve'?'제'+last.revision+'판을 전자결재할까요? 승인 즉시 전 사업장에 적용되며 현장소장에게 유료 알림톡이 자동 발송됩니다. 현재 발송 가능 '+ready+'곳, 정보 확인 필요 '+(roster.length-ready)+'곳입니다.':'현재 계정으로 '+op[1]+'할까요?';
       if(!confirm(promptText))return;
       busy=true;wrap.inert=true;
       try{
        await api({siteId:site.site_id,common:!!site.common,action:'platform_risk_rule_'+op[0],revision:last?.revision||0,...more});
        dirty=false;listedAt=0;busy=false;if(seq===sequence&&sameUser()){chooseType(site,kind);readList(true).catch(()=>{})}
       }catch{status.textContent='처리하지 못했습니다. 최신 규정과 권한을 확인해 주세요. 서명은 너무 짧으면 등록되지 않습니다.';status.scrollIntoView({block:'center'})}
       finally{busy=false;wrap.inert=false}
      };
      if(!active)wrap.append(message('승인된 공통규정이 없습니다. 안전관리자가 규정을 작성하고 사장이 승인하면 현장소장이 확인할 수 있습니다.'));
      if(admin||president){
       wrap.append(message('본사에서 한 번 작성한 규정은 사장 전자결재 후 전 사업장에 적용됩니다. 현장소장 서명은 적용 여부와 별도로 기록합니다.'));
       showRuleStatus(wrap,roster,active,admin,act,()=>chooseType(site,'rules'),row=>{
        const target=sites.find(s=>s.site_id===row.site_id);if(target)chooseType(target,'rules');
       });
      }
      for(const r of rules){
       const box=$('details',null,'rf-box'),ack=acks.find(a=>a.revision===r.revision);
       box.open=r===active||r===last;
       box.append($('summary','제'+r.revision+'판 · '+(r.decision==='approve'?r===active?'시행 중':'구판':r.decision==='return'?'반려':'사장 승인 대기')+' · '+r.author));
       box.append(message(new Date(r.created_at).toLocaleDateString('ko-KR')+(r.reviewer?' / '+r.reviewer+' 전자결재 '+koreaTime(r.reviewed_at):'')+(r.note?' / '+r.note:'')));
       const values=decodeRules(r.body);
       if(values){
        for(const [title,text] of ruleSections(values))box.append($('strong',title),$('p',text));
        box.append(button('실시규정 인쇄 / PDF',()=>printRules(values,'제'+r.revision+'판 · '+(r.decision==='approve'?r===active?'시행 중':'구판':r.decision==='return'?'반려':'사장 승인 대기'))));
       }else for(const [k,v] of Object.entries(F.rules))box.append($('strong',v),$('p',r.body[k]));
       if(!r.decision&&president)box.append(message('승인하면 전 사업장에 적용하고 현장소장에게 서명 요청 알림톡을 자동 발송합니다.'),
        button('공통규정 승인',()=>act(['approve','전 사업장 공통규정 승인'],{paid:true,documentHash:r.document_hash}),'org-primary'),
        button('반려',()=>{const note=prompt('반려 사유');if(note?.trim())act(['return','반려'],{note})}));
       if(ack){
        box.append(message(site.site_name+' · 현장 확인 · '+ack.actor+' / '+koreaTime(ack.confirmed_at)+' / '+ack.detail));
        if(ack.ink)box.append(rulePad(ack.ink));
       }else if(r===active&&chief&&site.active!==false){
        collectRuleSignature(box,site,r,data.consent,()=>dirty=true,act);
       }else if(r===active&&!site.common)box.append(message(site.site_name+' · 현장소장 서명 대기'));
       wrap.append(box);
      }
      if(admin&&(!last||last.decision)){
       ruleEditor(wrap,last,status,()=>dirty=true,body=>act(['submit','전 사업장 공통규정 상신'],{body}));
      }
      return;
     }
     const rows=data.rows.sort((x,y)=>Date.parse(y.saved_at)-Date.parse(x.saved_at));
     const books={course:'코스관리',landscape:'조경',office:'사무실',sprinkler:'스프링클러',pest:'방제'};
     const name=r=>[F.kinds[r.kind],books[r.template_id],r.day||'날짜 미입력',r.target||r.reason||''].filter(Boolean).join(' · ');
     const open=r=>openEditor(site,r.kind,r.period,r.template_id,null,kind);
     if(kind==='event'&&['safety','field'].includes(user.role)){
      wrap.append(button('수시평가 새로 작성',()=>chooseType(site,'event',crypto.randomUUID()),'org-primary'));
      const incidents=$('details',null,'rf-box');
      const pending=data.incidents.filter(i=>!rows.some(r=>r.incident===i.id));
      const live=pending.filter(i=>!i.past&&i.status!=='closed');
      incidents.open=!!live.length;
      incidents.append($('summary','사고보고 연계 검토 · 진행 중 '+live.length+'건'),message('대인·대물 구분만으로 산재 여부를 확정하지 않습니다. 산재 발생 시 관련 작업 재개 전에 실시하세요.'));
      const old=$('details');old.append($('summary','과거·종결 사고 참고'));
      for(const i of pending){
       const item=button([String(i.day||'').slice(0,10),i.category==='person'?'대인':'대물',i.event||'사고','연결하여 작성'].join(' · '),()=>chooseType(site,'event',crypto.randomUUID(),i),'rf-line');
       (live.includes(i)?incidents:old).append(item);
      }
      incidents.append(old);wrap.append(incidents,$('h4','수시평가 기록'));
     }
     const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
     let count=0;
     if(kind==='status')wrap.append(message('전체 '+rows.length+'건 / 완료 '+rows.filter(r=>r.state==='completed').length+'건 / 결재 대기 '+rows.filter(r=>['review','chief','president'].includes(r.phase)).length+'건'));
     for(const r of rows){
      if(kind==='event'&&r.kind!=='event')continue;
      if(kind==='fix'){
       for(const f of r.fixes||[]){
        const approved=f.done&&f.actual&&f.residual==='하'&&r.checked&&r.checkers&&r.checked>=f.done,late=!approved&&f.due&&f.due<today;
        const label=approved?'효과 확인 입력':late?'기한 초과':f.done?'효과 확인 필요':'조치 필요';
        wrap.append(button([label,name(r),f.number+'번 '+f.task,f.owner||'담당 미정',f.due||'기한 미정'].join(' / '),()=>open(r),'rf-line '+(late?'late':approved?'ready':'')));count++;
       }
      }else{
       const state=phases[r.phase]||(r.state==='completed'?'기존 완료본':'작성 중');
       wrap.append(button([state,name(r),'저장 '+r.revision+'차',r.delay?'일정 확인 필요':''].filter(Boolean).join(' / '),()=>open(r),'rf-line '+(r.state==='completed'?'ready':'')));count++;
      }
     }
     if(!count)wrap.append(message('등록된 내역이 없습니다.'));
    }
    function choose(siteId,force=false){
      if(!canLeave())return;
      ++sequence;closeEditor();closeManager();docOpen=false;selectedKind=null;
      selected=!force&&siteId===selected?null:siteId;
      drawSummary();
      const site=selectedSite();
      if(site)drawDocuments(site);else drawSites();
    }
    async function chooseType(site,kind,period,incident,direct=false,link=null){
      if(!canLeave())return;
      closeEditor();closeManager();selected=site.site_id;selectedKind=kind;docOpen=true;drawSummary();
      const year=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}).slice(0,4);
      const board=!F.kinds[kind]||kind==='event'&&!period;
      period=kind==='initial'?'initial':period||year;
      const seq=++sequence;main.replaceChildren(message('평가서 목록을 불러오는 중입니다.'));
      try{
        if(board){
          const data=await api({action:kind==='rules'?'platform_risk_rule_list':'platform_risk_overview',siteId:site.site_id,...(kind==='rules'?{common:!!site.common,link}:{})});
          if(sameUser()&&seq===sequence){
            management(site,kind,data,seq);
            if(direct&&host.returnToOrigin)main.firstChild.replaceWith(button('← 이전 화면',()=>{if(canLeave())host.returnToOrigin()},'org-back'));
          }
          return;
        }
        const result=await api({action:'platform_risk_documents',siteId:site.site_id,kind,period});
        if(!sameUser()||seq!==sequence)return;
        const head=$('div',null,'org-page-title');head.append($('h3',site.site_name+' / '+F.kinds[kind]+' 위험성평가'),message(menu.find(m=>m[0]===kind)[2]));
        main.replaceChildren(button('← 평가구분 선택',()=>{if(canLeave()){closeEditor();docOpen=false;selectedKind=null;drawSummary();drawDocuments(site);}},'org-back'),head);
        if(kind==='event'){
          const previous=button('← 수시평가 목록',()=>chooseType(site,'event'),'org-back');
          main.firstChild.replaceWith(previous);
          main.append(message(incident?'연결 사고 · '+incident.day+' / '+(incident.event||incident.category):'평가할 업무를 선택하세요.'));
        }
        if(kind==='regular'){
          const label=$('label','평가연도','risk-period'),select=$('select');select.dataset.riskYear='';
          const years=[...new Set([year,String(Number(year)+1),String(Number(year)-1),period,...result.years])].sort().reverse();
          for(const y of years)select.add(new Option(y+'년',y));select.value=period;
          select.onchange=()=>chooseType(site,kind,select.value);label.append(select);main.append(label);
        }
        const grid=$('div',null,'org-document-grid');
        for(const book of result.templates){
          const record=result.records.find(r=>r.template_id===book.id),card=button('',()=>openEditor(site,kind,period,book.id,incident),'org-document-card');card.dataset.riskTemplate=book.id;
          card.append($('strong',book.name),$('span',book.count+'개 기본 항목','org-status'),$('span',record?(phases[record.phase]||(record.state==='completed'?'완료':'작성 중'))+' / '+record.actor_name:'미작성','org-state '+(record?.state==='completed'?'approved':record?'progress':'pending')));grid.append(card);
        }
        main.append(grid,message('업무에 맞는 평가서를 선택해 작성하세요. 단계별로 내용을 입력하면 최종결재 후 기존 양식으로 출력할 수 있습니다.'));
      }catch(err){if(sameUser()&&seq===sequence)main.replaceChildren(message(link?'서명 요청을 열 수 없습니다. 대상 사업장 계정과 최신 규정을 확인하세요.':'목록을 불러오지 못했습니다.'),button('다시 불러오기',()=>chooseType(site,kind,period,incident,direct,link)),back(site));}
    }
    function openEditor(site,kind,period,templateId,incident,from){
      if(!canLeave())return;closeEditor();
      editor=window.enlRiskEditor(main,{site,kind,period,templateId,user,incident,phases,isCurrent:sameUser,onSaved:()=>{listedAt=0;readList(true).catch(()=>{});},onBack:()=>{
        if(from==='pending'&&host.returnToOrigin){host.returnToOrigin();return}
        closeEditor();
        chooseType(site,from||kind,from?undefined:period,incident);
      }},api);
    }
    function manage(action,mobile){
      view.manage(action,mobile,{site:selectedSite(),candidates,canLeave,
        async save(item,name){
          busy=true;
          try{
            await api({action:'platform_risk_folder_'+action,siteId:item.site_id,name,folderRevision:item.folder_revision});
            lastList=null;listFlight=null;
          }finally{busy=false}
          if(onScreen())await open(action==='delete'?null:item.site_id);
        }
      });
    }
    async function open(preferred){
      if(!panel){panel=$('section',null,'hub-tool-panel org-panel risk-panel');panel.dataset.listWorkspace='risk';host.append(panel);}
      panel.hidden=false;closeEditor();closeManager();selected=null;docOpen=false;selectedKind=null;
      const token=++sequence;
      view=window.enlDocumentWorkspace(panel,{title:'위험성평가',admin,onManage:manage,onFolder:choose,onDocument:chooseType,
        describe,state:site=>window.enlDocumentEvidence.aggregate(Object.values(site.documentStates||{})),
        decorate:(b,s,item)=>{b.dataset.riskKind=item.key},intro:'사업장을 선택하면 실시규정과 최초·정기·수시평가를 관리할 수 있습니다.'});
      ({main}=view);
      try{
        const result=await readList();
        if(!sameUser()||token!==sequence)return;
        sites=result.sites;
        candidates=Array.isArray(result.candidates)?result.candidates:[];
        selected=sites.find(s=>s.site_id===preferred)?.site_id||null;
        drawSummary();if(selected)drawDocuments(selectedSite());else drawSites();
      }catch(err){
        if(sameUser()&&token===sequence)main.replaceChildren(message('사업장 폴더를 불러오지 못했습니다. 연결을 확인해 주세요.'),button('다시 불러오기',()=>open(preferred)));
      }
    }
    const focus=()=>{
      if(!sameUser()){window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);return;}
      if(enabled&&!document.hidden&&(admin||user.role==='field'||user.role==='executive'))readList().catch(()=>{});
      if(onScreen()&&!busy&&!document.hidden&&!view?.managing&&!docOpen)open(selected).catch(()=>{});
    };
    window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
    return {catalog,canLeave,refresh:()=>enabled?readList(true):null,openPending(r){
      const site=r.common&&user.role!=='field'?commonSite:sites.find(s=>s.site_id===r.site);
      if(!site||!onScreen())return;
      if(r.kind==='rules')return chooseType(site,'rules',undefined,undefined,true,r.link);
      selected=site.site_id;docOpen=true;selectedKind=r.kind;drawSummary();openEditor(site,r.kind,r.period,r.template,null,'pending');
    },canSuspend:()=>!busy&&(!editor||editor.canSuspend()),leave,open};
  }
  window.enlRiskAssessment=mount;
})();
