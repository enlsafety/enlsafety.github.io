(() => {
  'use strict';
  // Site-scoped initial and annual evaluation workspaces.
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
    let panel,rail,railBody,main,view,sites=[],candidates=[],selected=null,docOpen=false;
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
            host.setTaskCount?.('risk',sites.reduce((n,s)=>n+(s.tasks||0),0));
            const active=sites.filter(s=>s.active!==false),E=window.enlDocumentEvidence;
            host.setDocumentApprovalState?.('risk',active.filter(s=>E.aggregate(Object.values(s.documentStates||{}))!=='approved').length,'위험성평가 작성 상태',active.length,'반기 확인완료',active.filter(s=>E.aggregate(Object.values(s.documentStates||{}))!=='empty').length);
            if(main?.querySelector('.org-site-grid'))drawSites();
            if(railBody)drawRail();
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
    function leave(){sequence++;closeEditor();closeManager();selected=null;docOpen=false;view=main=railBody=null;panel?.replaceChildren();}
    function catalog(item){
      enabled=roles.includes(user.role)&&!!item&&item.enabled!==false&&item.state!=='hidden'&&item.canEnter!==false&&(item.state==='live'||item.preview);
      if(enabled)readList().catch(()=>{});
      if(!enabled){lastList=null;host.setTaskCount?.('risk',0);if(panel)panel.hidden=true;}
    }
    function selectedSite(){return sites.find(s=>s.site_id===selected);}
    function drawRail(){view?.paintRail(sites,selected,docOpen?selectedKind:null)}
    function drawSites(){view?.paintSites(sites)}
    function drawDocuments(site){view?.paintDocuments(site)}
    function describe(site){
      return [['initial','01. 최초 위험성평가','사업장 오픈 전 완료 필수'],['regular','02. 정기 위험성평가','매년 1회 실시']].map(([key,label,schedule])=>{
        const state=site.documentStates?.[key]||'empty';
        return {key,label,schedule,state,description:window.enlDocumentEvidence.status(state)};
      });
    }
    function choose(siteId){
      if(!canLeave())return;
      ++sequence;closeEditor();closeManager();docOpen=false;selectedKind=null;
      selected=siteId===selected?null:siteId;
      drawRail();
      const site=selectedSite();
      if(site)drawDocuments(site);else drawSites();
    }
    async function chooseType(site,kind,period){
      if(!canLeave())return;
      closeEditor();closeManager();selected=site.site_id;selectedKind=kind;docOpen=true;drawRail();
      if(innerWidth<=750)rail.open=false;
      const year=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}).slice(0,4);
      period=kind==='initial'?'initial':period||year;
      const seq=++sequence;main.replaceChildren(message('평가서 목록을 불러오는 중입니다.'));
      try{
        const result=await api({action:'platform_risk_documents',siteId:site.site_id,kind,period});
        if(!sameUser()||seq!==sequence)return;
        const head=$('div',null,'org-page-title');head.append($('h3',site.site_name+' / '+(kind==='initial'?'최초 위험성평가':'정기 위험성평가')),message(kind==='initial'?'사업장 오픈 전 완료 필수':'매년 1회 실시'));
        main.replaceChildren(button('← 평가구분 선택',()=>{if(canLeave()){closeEditor();docOpen=false;selectedKind=null;drawRail();drawDocuments(site);}},'org-back'),head);
        if(kind==='regular'){
          const label=$('label','평가연도','risk-period'),select=$('select');select.dataset.riskYear='';
          const years=[...new Set([year,String(Number(year)+1),String(Number(year)-1),period,...result.years])].sort().reverse();
          for(const y of years)select.add(new Option(y+'년',y));select.value=period;
          select.onchange=()=>chooseType(site,kind,select.value);label.append(select);main.append(label);
        }
        const grid=$('div',null,'org-document-grid');
        for(const book of result.templates){
          const record=result.records.find(r=>r.template_id===book.id),card=button('',()=>openEditor(site,kind,period,book.id),'org-document-card');card.dataset.riskTemplate=book.id;
          card.append($('strong',book.name),$('span',book.count+'개 기본 항목','org-status'),$('span',record?(record.approved?'반기 확인완료':'작성중')+' / '+record.actor_name:'미작성','org-state '+(record?.approved?'approved':record?'progress':'pending')));grid.append(card);
        }
        main.append(grid,message('업무에 맞는 평가서를 선택해 작성하세요. 고정 양식의 빨간 입력칸에 작성하세요. 해당하지 않는 작업은 사유를 남겨 제외할 수 있습니다.'));
      }catch(err){if(sameUser()&&seq===sequence)main.replaceChildren(message('평가서 목록을 불러오지 못했습니다.'),button('다시 불러오기',()=>chooseType(site,kind,period)),button('평가구분 선택',()=>drawDocuments(site)));}
    }
    function openEditor(site,kind,period,templateId){
      if(!canLeave())return;closeEditor();
      editor=window.enlRiskEditor(main,{site,kind,period,templateId,user,isCurrent:sameUser,onSaved:()=>{listedAt=0;readList(true).catch(()=>{});},onBack:()=>{closeEditor();chooseType(site,kind,period);}},api);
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
        decorate:(b,s,item,compact)=>{if(!compact)b.dataset.riskKind=item.key},intro:'사업장을 선택하면 최초·정기 위험성평가 메뉴로 이동합니다.'});
      ({rail,main,railBody}=view);
      try{
        const result=await readList();
        if(!sameUser()||token!==sequence)return;
        sites=result.sites;
        candidates=Array.isArray(result.candidates)?result.candidates:[];
        selected=sites.find(s=>s.site_id===preferred)?.site_id||null;
        drawRail();if(selected)drawDocuments(selectedSite());else drawSites();
      }catch(err){
        if(sameUser()&&token===sequence)main.replaceChildren(message('사업장 폴더를 불러오지 못했습니다. 연결을 확인해 주세요.'),button('다시 불러오기',()=>open(preferred)));
      }
    }
    const focus=()=>{
      if(!sameUser()){window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);return;}
      if(enabled&&!document.hidden&&(admin||user.role==='field'))readList().catch(()=>{});
      if(onScreen()&&!busy&&!document.hidden&&!view?.managing&&!docOpen)open(selected).catch(()=>{});
    };
    window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
    return {catalog,canLeave,canSuspend:()=>!busy&&(!editor||editor.canSuspend()),leave,open};
  }
  window.enlRiskAssessment=mount;
})();
