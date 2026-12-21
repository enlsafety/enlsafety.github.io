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
    function drawSites(){view?.paintSites(sites)}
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
     return button('← 평가구분 선택',()=>{if(!canLeave())return;++sequence;closeEditor();docOpen=false;selectedKind=null;drawSummary();drawDocuments(selectedSite()||site);},'org-back');
    }
    function management(site,kind,data,seq){
     const title=menu.find(m=>m[0]===kind)[1],wrap=$('div',null,'risk-editor rf-board');
     wrap.append($('h3',site.site_name+' / '+title));main.replaceChildren(back(site),wrap);
     if(kind==='rules'){
      let dirty=false;editor={canLeave:()=>!dirty||confirm('저장하지 않은 실시규정이 있습니다. 이동할까요?'),canSuspend:()=>!busy,destroy:()=>{}};
      const {rules,acks,chief,president}=data,last=rules[0],active=rules.find(r=>r.decision==='approve');
      const status=message('');wrap.append(status);
      const act=async(op,more={})=>{
       if(busy||seq!==sequence||!sameUser()||!confirm('현재 계정으로 '+op[1]+'할까요?'))return;
       busy=true;wrap.inert=true;
       try{
        await api({siteId:site.site_id,action:'platform_risk_rule_'+op[0],revision:last?.revision||0,...more});
        dirty=false;listedAt=0;busy=false;if(seq===sequence&&sameUser()){chooseType(site,kind);readList(true).catch(()=>{})}
       }catch{status.textContent='처리하지 못했습니다. 필수 항목과 최신 규정 상태를 확인하세요.';status.scrollIntoView({block:'center'})}
       finally{busy=false;wrap.inert=false}
      };
      if(!active)wrap.append(message('승인된 공통규정이 없습니다. 안전관리자가 규정을 작성하고 사장이 승인하면 현장소장이 확인할 수 있습니다.'));
      for(const r of rules){
       const box=$('details',null,'rf-box'),ack=acks.find(a=>a.revision===r.revision);
       box.open=r===active||r===last;
       box.append($('summary','제'+r.revision+'판 · '+(r.decision==='approve'?r===active?'시행 중':'구판':r.decision==='return'?'반려':'사장 승인 대기')+' · '+r.author));
       box.append(message(new Date(r.created_at).toLocaleDateString('ko-KR')+(r.reviewer?' / '+r.reviewer+' '+new Date(r.reviewed_at).toLocaleString('ko-KR'):'')+(r.note?' / '+r.note:'')));
       for(const [k,v] of Object.entries(F.rules))box.append($('strong',v),$('p',r.body[k]));
       if(!r.decision&&president)box.append(button('공통규정 승인',()=>act(['approve','전 사업장 공통규정 승인']),'org-primary'),button('반려',()=>{const note=prompt('반려 사유');if(note?.trim())act(['return','반려'],{note})}));
       if(ack)box.append(message('현장 확인 · '+ack.actor+' / '+new Date(ack.confirmed_at).toLocaleString('ko-KR')+' / '+ack.detail));
       else if(r===active&&chief){
        const detail=$('textarea');detail.placeholder='현장 담당자·적용 방법 및 교육 내용';detail.maxLength=1000;detail.oninput=()=>dirty=true;
        box.append(detail,button('현장소장 적용 확인',()=>{if(detail.value.trim())act(['ack','현장 적용 확인'],{revision:r.revision,detail:detail.value.trim()});else detail.focus()},'org-primary'));
       }else if(r===active)box.append(message('현장소장 적용 확인 대기'));
       wrap.append(box);
      }
      if(admin&&(!last||last.decision)){
       const inputs={},box=$('div',null,'risk-fields');wrap.append($('h4','전 사업장 공통규정 '+(last?'개정':'작성')),box);
       for(const [k,v] of Object.entries(F.rules)){
        const label=$('label',v),area=$('textarea');area.rows=3;area.maxLength=4000;area.value=last?.body[k]||'';area.oninput=()=>dirty=true;
        inputs[k]=area;label.append(area);box.append(label);
       }
       wrap.append(button('사장 승인 요청',()=>{
        const missing=Object.values(inputs).find(a=>!a.value.trim());if(missing){missing.focus();return}
        act(['submit','전 사업장 공통규정 상신'],{body:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]))})
       },'org-primary'));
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
    async function chooseType(site,kind,period,incident,direct=false){
      if(!canLeave())return;
      closeEditor();closeManager();selected=site.site_id;selectedKind=kind;docOpen=true;drawSummary();
      const year=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}).slice(0,4);
      const board=!F.kinds[kind]||kind==='event'&&!period;
      period=kind==='initial'?'initial':period||year;
      const seq=++sequence;main.replaceChildren(message('평가서 목록을 불러오는 중입니다.'));
      try{
        if(board){
          const data=await api({action:kind==='rules'?'platform_risk_rule_list':'platform_risk_overview',siteId:site.site_id});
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
      }catch(err){if(sameUser()&&seq===sequence)main.replaceChildren(message('평가서 목록을 불러오지 못했습니다.'),button('다시 불러오기',()=>chooseType(site,kind,period)),button('평가구분 선택',()=>drawDocuments(site)));}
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
      const site=sites.find(s=>s.site_id===r.site);
      if(!site||!onScreen())return;
      if(r.kind==='rules')return chooseType(site,'rules',undefined,undefined,true);
      selected=site.site_id;docOpen=true;selectedKind=r.kind;drawSummary();openEditor(site,r.kind,r.period,r.template,null,'pending');
    },canSuspend:()=>!busy&&(!editor||editor.canSuspend()),leave,open};
  }
  window.enlRiskAssessment=mount;
})();
