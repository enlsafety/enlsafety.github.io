(() => {
  'use strict';
  const roles = ['worker','field','safety','manager','executive'];
  const ns = 'http://www.w3.org/2000/svg';
  const defaults = () => ({lead:'',supervisor:'',teams:['코스관리','스프링쿨러','서무','기타'].map(name => ({name,regular:0,daily:0}))});
  const documents={chart:'01. 조직도',appointment:'02. 관리감독자 임명장',certificate:'03. 관리감독자 교육수료증',evaluation:'04. 관리감독자 업무수행평가표'};
  const documentSchedules={chart:'인원 변동 시',appointment:'관리감독자 임명 시',certificate:'임명일 기준 매 1년 이내',evaluation:'매 반기 1회'};
  const selectPrompt='사업장 목록이나 좌측 폴더에서 조회할 내용을 선택하세요.';
  const stages={empty:'미작성',draft:'출력물 제출 전',pending:'안전관리자 확인 대기',approved:'반기 확인완료'};
  const periodName = p => p.slice(0,4)+'년 '+(p.endsWith('1')?'상반기':'하반기');
  const when = d => new Date(d).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function button(label, run, cls) {
    const b = el('button',label,cls); b.type='button'; b.onclick=run; return b;
  }
  function paper(chart, site, edit, template, unsaved=false) {
    const box=el('div',null,'org-paper'), img=new Image();
    img.src=template; img.alt='이앤엘 본사 및 사업장 안전보건 조직도 양식';
    const svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 595.5 841.63');svg.setAttribute('aria-label',site+' 조직도 입력 내용');
    box.append(img,svg);
    const measure=document.createElement('canvas').getContext('2d');
    function line(x,y,label,size,bold,width,key) {
      const t=document.createElementNS(ns,'text');
      const font='"NanumSquare","Malgun Gothic","Apple SD Gothic Neo","Noto Sans CJK KR",sans-serif';
      measure.font=(bold?'bold ':'')+size+'px '+font;
      const actual=Math.min(size,size*width/Math.max(1,measure.measureText(label).width));
      for(const [k,v] of Object.entries({x,y,'text-anchor':'middle','font-size':actual,'font-weight':bold?700:400,'font-family':font,fill:'#1F2724'})) t.setAttribute(k,v);
      t.textContent=label;
      if(edit && key)return;
      svg.append(t);
    }
    line(297.36,440,site.endsWith('사업장')?site:site+' 사업장',11.8,true,390);
    for(const [y,title,key] of [[497,'현장 책임자','lead'],[570,'관리감독자','supervisor']]){
      line(297.36,y,title,key==='lead'?11.5:12,true,244);
      line(297.36,y+16,chart[key]||'직책과 성명',12,false,251,key);
    }
    chart.teams.forEach((team,i)=>{
      const x=i%2?429.52:165.35, y=i<2?674:729.12;
      line(x,y,team.name||'업무명',14,true,210,'team'+i);
      line(x,y+18,'상용 '+(unsaved?'—':team.regular??'')+'명　　　 일용 '+(unsaved?'—':team.daily??'')+'명',14,false,215,'regular'+i);
    });
    if(edit){
      const field=(key,caption,x,y,width,height,value,limit,change,num=false)=>{
        const input=el('input',null,'org-inline');input.setAttribute('aria-label',caption);
        input.name=key;input.value=value;input.required=true;input.autocomplete='off';
        if(num){input.type='number';input.min=0;input.max=9999;input.step=1;input.inputMode='numeric';}
        else{input.pattern='.*\\S.*';input.maxLength=limit;input.placeholder=caption.includes('직책')?'직책과 성명':'업무명';}
        Object.assign(input.style,{left:(x-width/2)/595.5*100+'%',top:y/841.63*100+'%',width:width/595.5*100+'%',height:height/841.63*100+'%'});
        input.oninput=()=>{change(num?(input.value===''?null:input.valueAsNumber):input.value);edit()};
        box.append(input);
      };
      field('lead','현장 책임자 직책과 성명',297.36,499,220,21,chart.lead,32,v=>chart.lead=v);
      field('supervisor','관리감독자 직책과 성명',297.36,573,220,21,chart.supervisor,32,v=>chart.supervisor=v);
      chart.teams.forEach((team,i)=>{
        const x=i%2?429.52:165.35,y=i<2?658:713.12;
        field('team'+i,(i+1)+'번째 업무명',x,y,146,19,team.name,18,v=>team.name=v);
        for(const [key,label,center] of [['regular','상용',x-51],['daily','일용',x+55]]){
          line(center-20,y+34,label,11,false,29);
          field(key+i,(i+1)+'번째 업무 '+label+' 인원',center+13,y+20,39,20,team[key],0,v=>team[key]=v,true);
          line(center+41,y+34,'명',11,false,15);
        }
      });
    }
    return box;
  }
  function printChart(box,title) {
    const page=el('div'); page.id='org-print-page'; page.append(box.cloneNode(true));
    const rules=el('style','@page { size:A4 portrait; margin:0 }');
    const old=document.title;
    const cleanup=()=>{page.remove();rules.remove();document.title=old;window.removeEventListener('afterprint',cleanup);};
    document.getElementById('org-print-page')?.remove();
    document.body.append(page);document.head.append(rules);document.title=title;
    window.addEventListener('afterprint',cleanup,{once:true});
    // Preserve the print DOM until the system dialog closes (including Safari).
    try{window.print()}catch(err){cleanup();throw err}
  }
  function controller(host,u,api,sameUser) {
    let panel, sequence=0, listRequest=0, allowed=false, busy=false, dirty=false, pending=0, approvalPending=null, approvalTotal=0, approvalProgress=0, shownRevision, refreshTimer, shownPeriod, shownSite, shownDoc, template;
    let main,rail,railBody,folders=[],available=[],listingPeriod,managerForm;
    const admin=u.role==='safety',evidence=window.enlDocumentEvidence;
    const onScreen=()=>sameUser()&&host.dataset.workspace==='organization';
    function siteWork(site){return evidence.aggregate(['chart','appointment','certificate'].map(key=>documentState(site,key)));}
    function workState(site,state=siteWork(site)){
      return site.active===false?'':state==='approved'?'approved':state==='empty'?'pending':'progress';
    }
    function documentState(site,key){return site.documentStates?.[key]||(key==='chart'?site.state:'empty');}
    function incomplete(site){return ['chart','appointment','certificate'].some(key=>!evidence.complete(u.role,documentState(site,key)));}
    function documentBadge(node,site,key){
      if(key==='evaluation'||site.active===false)return;
      const state=documentState(site,key),approved=evidence.complete(u.role,state),label=key==='certificate'?(approved?'안전관리자 승인 완료':state==='pending'?'안전관리자 승인 대기':'교육수료증 미제출'):evidence.label(u.role,state),progress=!approved&&state!=='empty';
      const dot=el('span',approved?'✓':null,approved?'org-document-dot is-approved':progress?'org-document-dot is-progress':'org-document-dot');
      dot.setAttribute('role','img');dot.setAttribute('aria-label',label);dot.title=label;
      node.setAttribute('aria-description',label);node.append(dot);
    }
    function badges(){
      for(const node of host.querySelectorAll('[data-module="organization"],[data-hub="feature:organization"]')){
        if(node.closest('.hub-document-menus')){node.querySelector('.org-dot')?.remove();continue;}
        let dot=node.querySelector('.org-dot');
        if(!allowed||!pending){dot?.remove();continue}
        if(!dot){dot=el('span',null,'org-dot');node.append(dot)}
        dot.setAttribute('role','img');
        dot.setAttribute('aria-label','이번 반기 조직도 확인 미완료 '+pending+'개 사업장');dot.title=dot.getAttribute('aria-label');
      }
      if(allowed&&approvalPending!==null)host.setDocumentApprovalState?.('organization',approvalPending,(u.role==='field'?'안전보건 조직 서류 제출 필요 ':'안전보건 조직 서류 승인 미완료 ')+approvalPending+'개 사업장',approvalTotal,'반기 확인완료',approvalProgress);
    }
    const listFlights=new Map();
    async function readList(manageFolders=false,fresh=false){
      const token=++listRequest;
      const key=manageFolders===true;
      let flight=!fresh&&(listFlights.get(key)||(!key&&listFlights.get(true)));
      if(!flight){flight=api({action:'platform_org_list',manageFolders:key}).finally(()=>{if(listFlights.get(key)===flight)listFlights.delete(key);});listFlights.set(key,flight);}
      const result=await flight;
      if(token===listRequest && sameUser() && allowed){
        pending=result.sites.filter(site=>workState(site)==='pending').length;
        approvalTotal=result.sites.filter(site=>site.active!==false).length;
        approvalPending=result.sites.filter(site=>site.active!==false&&incomplete(site)).length;
        approvalProgress=result.sites.filter(site=>site.active!==false&&siteWork(site)!=='empty').length;
        badges();
      }
      return result;
    }
    function refresh(options={}){
      if(!allowed||!sameUser()||document.hidden)return;
      return readList(false,options.fresh===true).then(result=>{
        if(onScreen()&&railBody&&!managerForm&&!busy){
          folders=result.sites;listingPeriod=result.period;paintRail();
          if(!shownDoc){
            const selected=folders.find(s=>s.site_id===shownSite);
            if(selected)paintDocuments(selected);else{shownSite=null;paintSites();}
          }
        }
        const current=result.sites.find(s=>s.site_id===shownSite);
        if(onScreen()&&shownSite&&!current&&!busy&&!dirty){open();return;}
        if(onScreen()&&shownDoc==='chart'&&shownPeriod&&!dirty&&!busy&&(shownPeriod!==result.period || current && shownRevision!==undefined && (current.revision||0)!==shownRevision)){
          shownPeriod=null;
          folder(shownSite);
        }
      }).catch(()=>{});
    }
    function schedule(){
      clearTimeout(refreshTimer);
      if(!allowed||!sameUser())return;
      const now=new Date(), korea=new Date(now.getTime()+9*3600000);
      const rollover=Date.UTC(korea.getUTCFullYear(),korea.getUTCMonth()<6?6:12,1)-9*3600000;
      refreshTimer=setTimeout(()=>{refresh();schedule()},Math.min(300000,Math.max(250,rollover-now.getTime()+100)));
    }
    function catalog(m) {
      const wasAllowed=allowed;
      allowed=roles.includes(u.role)&&!!m&&m.enabled!==false&&m.state!=='hidden'&&m.canEnter!==false&&(m.state==='live'||m.preview);
      badges();
      if(allowed){if(!wasAllowed){refresh();schedule()}}else{pending=0;approvalPending=null;clearTimeout(refreshTimer);}
    }
    function canLeave(){return !busy&&(!dirty||confirm('저장하지 않은 서류 변경사항이 있어요. 화면을 이동할까요?'))}
    function leave(){sequence++;dirty=false;shownPeriod=null;shownSite=null;shownDoc=null;main=null;railBody=null;managerForm=null;panel?.replaceChildren()}
    function status(text){const p=el('p',text,'org-status');p.setAttribute('role','status');return p}
    function failure(err,retry,target=panel){
      target.replaceChildren(status('자료를 불러오지 못했습니다. 연결 상태를 확인해 주세요.'),button('다시 불러오기',retry));
    }
    function documentBack(site){
      return button('← 서류 목록으로',()=>selectFolder(site.site_id,true),'org-back');
    }
    function paintSites(){
      if(!main)return;
      const heading=el('div',null,'org-page-title');
      heading.append(el('h3','사업장 목록'),el('p','사업장을 선택하면 조직도, 임명장, 관리감독자 교육수료증, 업무수행평가표 메뉴로 이동합니다.','org-status'));
      const grid=el('div',null,'org-site-grid');
      const collator=new Intl.Collator('ko-KR',{numeric:true,sensitivity:'base'});
      for(const site of [...folders].sort((a,b)=>collator.compare(a.folder_name||a.site_name,b.folder_name||b.site_name))){
        const card=button('',()=>selectFolder(site.site_id,true),'org-site-card');
        const name=el('strong',site.folder_name||site.site_name);
        const condition=site.active===false?'종료':evidence.status(siteWork(site));
        const small=el('span',condition,'org-state '+workState(site));
        card.append(name,small);card.setAttribute('aria-label',(site.folder_name||site.site_name)+' 서류 메뉴 열기');
        grid.append(card);
      }
      main.replaceChildren(heading,grid);
      if(!folders.length)main.append(status('조회 가능한 사업장 폴더가 없습니다.'));
    }
    function paintDocuments(site){
      if(!main)return;
      const back=button('← 사업장 목록',()=>selectFolder(null,true),'org-back');
      const head=el('div',null,'org-page-title');
      head.append(el('h3',site.folder_name||site.site_name),
        el('p','조회할 서류를 선택하세요.','org-status'));
      const grid=el('div',null,'org-document-grid');
      const subtitles={chart:'안전보건 조직 및 인원 현황',appointment:'관리감독자별 임명장 작성, 출력 및 확인',certificate:'수료증 출력물 사진과 수료일 등록, 임명일 기준 교육기한 확인',evaluation:'업무수행평가표 메뉴 (작성 기능 준비 중)'};
      for(const [key,label] of Object.entries(documents)){
        const card=button('',key==='evaluation'?null:()=>selectDocument(site,key),'org-document-card');card.disabled=key==='evaluation';
        card.dataset.doc=key;
        const heading=el('div',null,'org-document-heading');
        heading.append(el('strong',label+(key==='evaluation'?' (구현중)':'')),el('span',documentSchedules[key],'org-document-schedule'));
        card.append(heading,el('span',subtitles[key],'org-status'));
        documentBadge(card,site,key);
        grid.append(card);
      }
      main.replaceChildren(back,head,grid);
    }
    function selectFolder(siteId,force=false){
      if(!canLeave())return;
      ++sequence;dirty=false;closeManager();
      shownSite=force?siteId:(shownSite===siteId?null:siteId);shownDoc=null;shownRevision=undefined;
      paintRail();
      const site=folders.find(s=>s.site_id===shownSite);
      if(site)paintDocuments(site);else paintSites();
    }
    function selectDocument(site,key){
      if(key==='evaluation')return;
      if(key==='chart'){folder(site.site_id);return;}
      if(!canLeave())return;
      ++sequence;dirty=false;closeManager();
      shownSite=site.site_id;shownDoc=key;shownRevision=undefined;
      paintRail();if(innerWidth<=750)rail.open=false;
      const back=documentBack(site);
      if(key==='appointment'){
        const content=el('div',null,'appt-content'),token=sequence;
        main.replaceChildren(back,el('h2',site.site_name+' / '+documents[key]),el('p',documentSchedules[key],'org-document-schedule'),content);
        window.enlSupervisorAppointment(content,u,api,site,{isCurrent:()=>onScreen()&&sequence===token,dirty:v=>dirty=v,busy:v=>busy=v,changed:refresh});
        return;
      }
      if(key==='certificate'){
        const content=el('div',null,'cert-content'),token=sequence;
        main.replaceChildren(back,el('h2',site.site_name+' / '+documents[key]),el('p',documentSchedules[key],'org-document-schedule'),content);
        window.enlSupervisorCertificates(content,u,api,site,{isCurrent:()=>onScreen()&&sequence===token,dirty:v=>dirty=v,busy:v=>busy=v,changed:refresh});
        return;
      }
      main.replaceChildren(back,el('h2',site.site_name+' / '+documents[key]),el('p',documentSchedules[key],'org-document-schedule'),status('해당 서류의 작성 기능은 준비 중입니다.'));
    }
    function paintRail(){
      if(!railBody)return;
      const count=folders.filter(s=>s.active!==false&&incomplete(s)).length;
      rail.querySelector('summary').textContent='사업장 폴더 ('+folders.length+')';
      rail.querySelector('.org-summary').textContent='서류 승인 미완료 '+count+'곳';
      const scroll=railBody.scrollTop;
      const focus=railBody.contains(document.activeElement)?document.activeElement.dataset:null;
      panel.querySelectorAll('[data-needs-site]').forEach(b=>{b.disabled=!admin||!shownSite});
      railBody.replaceChildren();
      for(const s of folders){
        const expanded=s.site_id===shownSite;
        const b=button('',()=>selectFolder(s.site_id),'org-folder');
        b.dataset.siteId=s.site_id;
        b.setAttribute('aria-expanded',String(expanded));
        const state=s.active===false?'종료':evidence.status(siteWork(s));
        b.append(el('span',s.folder_name||s.site_name),el('small',state,'org-state '+workState(s)));
        railBody.append(b);
        if(expanded){
          const children=el('div',null,'org-submenu');
          children.setAttribute('role','group');children.setAttribute('aria-label',s.folder_name||s.site_name);
          for(const [key,label] of Object.entries(documents)){
            const sub=button(label+(key==='evaluation'?' (구현중)':''),key==='evaluation'?null:()=>selectDocument(s,key));sub.disabled=key==='evaluation';
            sub.dataset.doc=key;sub.dataset.owner=s.site_id;sub.title=documentSchedules[key];
            documentBadge(sub,s,key);
            if(shownDoc===key)sub.setAttribute('aria-current','page');
            children.append(sub);
          }
          railBody.append(children);
        }
      }
      if(focus){
        const next=Array.from(railBody.querySelectorAll('button')).find(b=>focus.doc?
          b.dataset.doc===focus.doc&&b.dataset.owner===focus.owner:b.dataset.siteId===focus.siteId);
        next?.focus({preventScroll:true});
      }
      railBody.scrollTop=scroll;
    }
    function closeManager(){managerForm?.remove();managerForm=null;}
    async function manage(action,mobile=false){
      if(!admin||busy)return;
      closeManager();
      const site=folders.find(s=>s.site_id===shownSite);
      if(action!=='create'&&!site)return;
      const form=el('form',null,'org-manage');managerForm=form;
      const name=el('input'), sites=el('select'), note=status('');
      const submit=el('button',action==='delete'?'폴더 삭제':'저장','org-primary');
      submit.type='submit';name.required=true;name.maxLength=72;
      const label=(title,control)=>{const l=el('label',title);l.append(control);form.append(l)};
      if(action==='create'){
        label('연결할 사업장',sites);
        for(const s of available)sites.add(new Option(s.site_name,s.site_id));
        sites.onchange=()=>{name.value=sites.selectedOptions[0]?.text||''};sites.onchange();
      }
      if(action!=='delete'){
        label('폴더 이름',name);
        if(site&&action==='rename')name.value=site.folder_name||site.site_name;
      }else form.append(el('p','「'+(site.folder_name||site.site_name)+'」 폴더를 목록에서 삭제할까요? 같은 사업장의 폴더를 다시 만들면 저장 이력을 볼 수 있습니다.'));
      if(action==='create'&&!available.length){submit.disabled=true;note.textContent='등록된 모든 사업장에 폴더가 있습니다.';}
      form.append(submit,button('취소',closeManager),note);(mobile?panel.querySelector('.org-mobile-management .org-manage-tools'):rail.querySelector('.org-manage-tools')).after(form);
      form.onsubmit=async ev=>{
        ev.preventDefault();if(busy||!canLeave())return;
        const selected=action==='create'?available.find(s=>s.site_id===sites.value):site;
        if(!selected)return;
        busy=true;form.inert=true;
        try{
          await api({action:'platform_org_folder_'+action,siteId:selected.site_id,name:name.value,folderRevision:selected.folder_revision});
          listFlights.clear();dirty=false;busy=false;closeManager();if(onScreen())await open(action==='delete'?null:selected.site_id);
        }catch(err){note.textContent=err.message==='folder_changed'?'다른 사용자가 폴더를 변경했습니다. 메뉴를 다시 열어 주세요.':'폴더를 변경하지 못했습니다. 다시 시도해 주세요.';}
        finally{busy=false;form.inert=false;}
      };
    }
    async function open(preferred){
      if(!panel){panel=el('section',null,'hub-tool-panel org-panel');panel.dataset.listWorkspace='organization';host.append(panel)}
      panel.hidden=false;dirty=false;shownPeriod=null;shownSite=null;shownDoc=null;shownRevision=undefined;closeManager();
      const token=++sequence;
      const layout=el('div',null,'org-workspace');
      rail=el('details',null,'org-rail');rail.open=true;
      rail.append(el('summary','사업장 폴더'),el('p','','org-summary'));
      railBody=el('nav',null,'org-rail-list');railBody.setAttribute('aria-label','사업장별 서류');
      railBody.append(status('사업장 폴더를 불러오는 중입니다.'));
      rail.append(railBody);main=el('div',null,'org-main');main.append(status(selectPrompt));layout.append(rail,main);
      panel.replaceChildren(el('h2','안전보건조직'),layout);
      try{
        const result=await readList(admin);
        if(!sameUser()||token!==sequence)return;
        folders=result.sites;available=result.candidates||[];listingPeriod=shownPeriod=result.period;
        {
          const tools=el('div',null,'org-manage-tools');
          const mobile=el('details',null,'org-mobile-management'), mobileTools=el('div',null,'org-manage-tools');
          mobile.append(el('summary','폴더 관리'),mobileTools);
          layout.before(mobile);
          tools.setAttribute('role','group');tools.setAttribute('aria-label','사업장 폴더 관리');
          for(const [key,title,path] of [
            ['create','생성','M3 8h10M8 3v10'],
            ['rename','수정','m3 10-.5 3.5 3.5-.5 7.5-7.5-3-3L3 10Zm6-6 3 3'],
            ['delete','삭제','M2.5 4.5h11M6 4.5v-2h4v2m-6 0 .7 9h6.6l.7-9M7 7v4m2-4v4']
          ]){
            const b=button(title,()=>manage(key));b.setAttribute('aria-label','폴더 '+title);b.dataset.folderAction=key;
            const icon=document.createElementNS(ns,'svg'),stroke=document.createElementNS(ns,'path');
            icon.setAttribute('viewBox','0 0 16 16');icon.setAttribute('aria-hidden','true');stroke.setAttribute('d',path);
            icon.append(stroke);b.prepend(icon);tools.append(b);b.disabled=!admin;
            if(key!=='create')b.dataset.needsSite='';
            const mobileButton=button(title,()=>manage(key,true));
            mobileButton.setAttribute('aria-label','폴더 '+title);mobileButton.dataset.mobileFolderAction=key;
            if(key!=='create')mobileButton.dataset.needsSite='';
            mobileTools.append(mobileButton);mobileButton.disabled=!admin;
          }
          railBody.before(tools);
        }
        shownSite=folders.find(s=>s.site_id===preferred)?.site_id||null;
        paintRail();
        if(shownSite){const selected=folders.find(s=>s.site_id===shownSite);if(selected)paintDocuments(selected);else paintSites();}
        else paintSites();
      }catch(err){if(sameUser()&&token===sequence)failure(err,()=>open(),main)}
    }
    async function folder(siteId,version){
      if(!canLeave())return;
      dirty=false;closeManager();shownSite=siteId;shownDoc='chart';shownRevision=undefined;paintRail();if(innerWidth<=750)rail.open=false;const token=++sequence;
      const site=folders.find(s=>s.site_id===siteId);
      const loading=el('div',null,'org-chart-loading');
      if(site)main.replaceChildren(documentBack(site),loading);else main.replaceChildren(loading);
      loading.append(status('조직도를 불러오는 중입니다.'));
      try{
        const result=await api({action:'platform_org_open',siteId,revision:version,includeTemplate:!template});
        if(sameUser()&&token===sequence){
          if(result.template)template=result.template;
          renderFolder(result);
        }
      }catch(err){if(sameUser()&&token===sequence)failure(err,()=>folder(siteId,version),loading)}
    }
    function renderFolder({site,history,document:doc,period,state,confirmedPeriods=[]}){
      shownPeriod=period;shownSite=site.site_id;
      const latest=history[0],historic=!!doc&&doc.revision!==latest?.revision;
      shownRevision=latest?.revision||0;
      const writer=admin||u.role==='field'&&(site.active!==false||!!doc);
      const maySubmit=site.active!==false&&(admin||u.role==='field');
      const locked=state==='approved';
      const editable=writer&&!locked;
      const mayDelete=!!doc&&(admin||u.role==='field'&&!confirmedPeriods.includes(period)&&!confirmedPeriods.includes(doc.period));
      let chart=structuredClone(doc?.chart||defaults());
      const head=el('div',null,'org-head'),title=el('div'),tools=el('section',null,'org-actions org-workflow'),note=status('');
      tools.setAttribute('aria-label','조직도 진행 순서와 담당자');
      const flow=el('div',null,'org-flow-steps'),extra=el('div',null,'org-flow-extra'),guidance=el('p',null,'org-flow-guidance');
      guidance.setAttribute('role','status');
      const progress=el('ol',null,'org-chart-progress');
      progress.setAttribute('aria-label','마친 단계');
      const fieldGoal=el('p',null,'org-chart-field-goal');
      const upcoming=el('ol',null,'org-chart-upcoming');
      upcoming.setAttribute('aria-label','남은 단계');
      const stepNames=['현장 책임자 직책과 성명 입력','조직도 저장','출력','출력물 사진 제출','안전관리자 승인'];
      tools.append(el('h3','조직도 진행 순서 (총 '+stepNames.length+'단계)'),guidance,fieldGoal,progress,flow,upcoming);
      // Keep a print request distinct from an explicit paper-ready confirmation.
      const printKey='enl-org-print-ready:'+JSON.stringify([u.id||u.personnelId,u.role,site.site_id]);
      const printVersion=JSON.stringify([period,doc?.revision,doc?.saved_at]);
      let printStage='';
      if(doc&&!historic&&state==='draft'){
        try{
          const saved=sessionStorage.getItem(printKey);
          if(saved===printVersion)printStage='ready';
          if(saved==='requested:'+printVersion)printStage='requested';
        }catch{}
      }
      const actions=[];
      function actionCard(parent,control,heading,role,step,kind){
        const item=el('div',null,step?'org-flow-step':'org-flow-option');
        if(step)item.dataset.step=String(step);
        actions.push({item,control,step,heading});item.setAttribute('role','group');
        item.dataset.kind=kind;
        if(heading)item.append(el('strong',heading,'org-flow-heading'));
        if(control)item.append(control);
        item.append(el('span',role,'org-flow-role'));
        parent.append(item);return item;
      }
      title.append(el('h2',site.site_name+' 안전보건조직도'),el('span',periodName(period)+'　'+(site.active===false?'종료 사업장':stages[state]||'미작성'),'org-state '+workState(site,state)));

      head.append(title,extra);
      const back=documentBack(site);
      const view=el('div',null,'org-chart-view'),header=el('div',null,'org-chart-header'),details=el('div',null,'org-chart-detail');
      header.append(head);
      view.append(header,tools,details);main.replaceChildren(back,view);
      if(history.length){
        const label=el('label','저장 이력　','org-versions'),pick=el('select');label.append(pick);
        for(const v of history){
          const text=periodName(v.period)+' / '+when(v.saved_at)+' / '+v.actor_name+' / '+(v.review_event==='approve'?'최신화 승인':v.review_event==='reopen'?'최신화 수정':v.confirmed?'출력물 사진 제출':'저장')+' (v'+v.revision+')';
          pick.add(new Option(text,v.revision,false,v.revision===doc.revision));
        }
        pick.onchange=()=>{const rev=Number(pick.value);pick.value=doc.revision;folder(site.site_id,rev)};
        details.append(label);
      }

      const form=editable?el('form',null,'org-form'):null, preview=el('div',null,'org-preview');
      const change=()=>{dirty=true;update();note.textContent=''};
      const printedSite=doc?.site_name||site.site_name;
      const reload=()=>folder(site.site_id);
      let save,check,approve,reopen,print,copyPrint,remove,review,photoLoaded=false;
      const upload=el('input');upload.type='file';upload.accept='image/*';upload.hidden=true;
      tools.append(upload);
      upload.onchange=async()=>{
        const file=upload.files[0];upload.value='';
        if(!file||check.disabled)return;
        busy=true;update();if(form)form.inert=true;
        try{
          const photo=await evidence.prepare(file);
          busy=false;
          if(onScreen()&&upload.isConnected)await write('confirm',photo.base64);
        }catch(error){note.textContent=evidence.error(error);}
        finally{busy=false;if(form)form.inert=false;update();}
      };
      const completedRows=stepNames.map((name,index)=>{
        const row=el('li'),checkmark=el('span','✓','org-chart-check');
        checkmark.setAttribute('aria-hidden','true');
        row.append(checkmark,el('strong',(index+1)+'단계 '+name+' 완료'));
        progress.append(row);
        return row;
      });
      const upcomingRows=stepNames.slice(1).map((name,index)=>{
        const row=el('li',(index+2)+'단계 '+name);
        upcoming.append(row);
        return row;
      });
      function update(){
        // An edit restarts the sequence for the unsaved version only.
        const writing=!historic&&(!doc||dirty);
        const field=writing&&form?.querySelector('input:invalid');
        let completed;
        if(writing)completed=editable&&!field?1:0;
        else if(historic)completed=doc.review_event==='approve'?5:doc.confirmed&&doc.photo_revision?4:2;
        else if(locked)completed=5;
        else if(state==='pending')completed=4;
        else completed=printStage?3:2;
        const step=historic||completed===stepNames.length?0:completed+1;
        completedRows[2].querySelector('strong').textContent=printStage==='requested'&&completed===3?'3단계 출력 요청 완료':'3단계 출력 완료';
        completedRows.forEach((row,index)=>{row.hidden=index>=completed;});
        progress.hidden=completed===0;
        upcomingRows.forEach((row,index)=>{row.hidden=index+2<=step;});
        upcoming.hidden=!step||step===stepNames.length;
        fieldGoal.hidden=historic;
        fieldGoal.textContent=!step?'전체 5단계 완료':step===5?'현장 업무 완료. 안전관리자 승인 대기 중입니다.':'현장 업무는 4단계 사진 제출까지입니다.';

        if(save)save.disabled=busy||!editable||step!==2;
        if(check)check.disabled=busy||dirty||historic||!doc||!maySubmit||locked||state==='pending';
        if(check){upload.disabled=check.disabled;evidence.mark(check,!historic&&state==='approved','pending'===state?'제출 완료 / 승인 대기':state==='approved'?'제출 완료':'출력물 사진 제출');}
        if(approve)evidence.mark(approve,state==='approved','확인완료');
        if(approve)approve.disabled=busy||dirty||historic||!admin||state!=='pending'||!photoLoaded||!review?.checked;
        if(reopen)reopen.disabled=busy||!writer||historic||!locked;
        if(print)print.disabled=busy||dirty||!doc;
        if(remove)remove.disabled=busy||dirty||!mayDelete;
        for(const {item,control,step:actionStep,heading} of actions){
          if(!actionStep){item.hidden=control.disabled;continue;}
          item.hidden=actionStep!==step;
          if(!item.hidden)item.setAttribute('aria-current','step');
          else item.removeAttribute('aria-current');
          const canAct=actionStep<=2?editable:actionStep===3?!!doc:actionStep===4?maySubmit:admin;
          item.dataset.actionState=canAct?'required':'general';
          item.setAttribute('aria-label',heading+' / '+(canAct?'현재 단계':'담당자 처리 대기'));
          if(!control)continue;
          control.closest('.enl-document-drop')?.toggleAttribute('hidden',!canAct);
          control.hidden=!canAct;
        }
        if(copyPrint)copyPrint.hidden=!doc||dirty||step===3;
        const hint=(target,message)=>evidence.guide(view,guidance,busy?null:target,message);
        if(historic)return hint(null,'이전 저장본입니다.');
        if(locked&&!dirty)return hint(null,'이번 반기 확인완료');
        if(step===1){
          if(!editable)return hint(null,'현장 담당자 또는 안전관리자가 조직도를 작성할 차례입니다.');
          return hint(field,field.getAttribute('aria-label')+' 항목을 입력해 주세요.');
        }
        if(step===2)return hint(save,'직책과 성명, 업무별 인원을 확인한 뒤 조직도를 저장하세요.');
        if(step===3&&!maySubmit)return hint(null,'담당자의 조직도 출력과 사진 제출을 기다리고 있습니다.');
        if(step===3)return hint(print,'조직도를 출력하세요. 이미 출력했다면 사진 제출로 넘어가세요.');
        if(step===4)return maySubmit?hint(check,'현장에 게시한 출력물을 촬영해 제출하세요.'):
          hint(null,'현장 담당자 또는 안전관리자의 출력물 사진 제출을 기다리고 있습니다.');
        if(!admin)return hint(null,'안전관리자가 제출된 사진을 확인할 차례입니다.');
        if(!photoLoaded)return hint(details.querySelector('.enl-proof-thumb'),'제출된 사진을 열어 조직도와 대조하세요.');
        if(!review?.checked)return hint(review?.parentElement,'사진과 조직도가 일치하면 대조 확인란을 체크하세요.');
        hint(approve,'확인완료를 눌러 조직도를 승인하세요.');
      }
      async function write(op,photo){
        if(busy)return;
        const withChart=op==='save';
        if(withChart&&!form?.reportValidity())return;
        const prompts={
          approve:periodName(period)+' 조직도와 제출 서류 확인을 완료할까요?',
          reopen:'최신화 수정을 시작할까요? 사업장 표시가 빨간색으로 바뀌며 다시 확인과 승인을 받아야 합니다.'
        };
        if(prompts[op]&&!confirm(prompts[op]))return;
        busy=true;update();if(form)form.inert=true;note.textContent='처리 중입니다.';
        try{
          await api({action:'platform_org_'+op,siteId:site.site_id,folderRevision:site.folder_revision,period,
            revision:latest?.revision||0,...(withChart?{chart}:{}),...(photo?{photo}:{}),...(op==='approve'?{reviewedPhotoRevision:doc.photo_revision}:{})});
          busy=false;dirty=false;
          if(!onScreen())return;
          await folder(site.site_id);refresh();
          const message=panel.querySelector('.org-main .org-status');
          if(message)message.textContent={save:'조직도를 사업장 폴더에 저장했습니다.',confirm:admin?'출력물 사진을 제출했습니다. 사진과 조직도를 대조한 후 승인하세요.':'출력물 사진을 제출했습니다. 안전관리자 승인 대기 중입니다.',
            approve:'최신화를 승인했습니다. 조직도가 확정되었습니다.',reopen:'최신화 수정을 시작했습니다.'}[op];
        }catch(err){
          if(!onScreen())return;
          note.replaceChildren(el('span',['chart_changed','folder_changed','chart_locked','review_state_changed'].includes(err.message)?
            '조직도 상태가 변경되었습니다. 최신본을 확인해 주세요.':'처리 결과를 확인하지 못했습니다. 최신본을 확인해 주세요.'),button('최신본 불러오기',reload));
        }finally{busy=false;if(form)form.inert=false;update();}
      }
      reopen=button('최신화 수정',()=>write('reopen'));
      save=button('조직도 저장',()=>write('save'),'org-primary');
      check=button('게시 사진 제출',()=>upload.click());
      approve=button('확인완료',()=>write('approve'),'org-primary');
      function chartStep(number,control,role,kind){
        return actionCard(flow,control,number+'단계 '+stepNames[number-1],role,number,kind);
      }
      chartStep(1,null,'현장 / 안전관리자','input');
      chartStep(2,save,'현장 / 안전관리자','save');
      const submitStep=chartStep(4,check,'현장 담당자 / 안전관리자','submit');
      submitStep.tabIndex=-1;
      evidence.drop(upload,check);
      chartStep(5,approve,'안전관리자','approve');
      actionCard(extra,reopen,'','현장 / 안전관리자',null,'reopen');
      if(doc?.photo){
        const section=el('section',null,'org-evidence');
        const label=el('label');review=el('input');review.type='checkbox';
        review.checked=doc.review_event==='approve';review.disabled=!admin||historic||state!=='pending';review.onchange=update;
        label.append(review,' 조직도와 제출된 출력물 사진 내용을 대조했습니다.');
        const preview=evidence.preview(doc.photo,'제출된 조직도 출력물 사진',()=>{photoLoaded=true;update();});
        section.append(el('h3','제출된 출력물 사진'),preview,label);details.append(section);
      }
      const zoom=button('양식 확대',()=>{
        const large=preview.classList.toggle('org-zoomed');
        zoom.textContent=large?'전체 보기':'양식 확대';zoom.setAttribute('aria-pressed',String(large));
      },'org-zoom');
      zoom.setAttribute('aria-pressed','false');
      if(form){
        form.onsubmit=e=>{e.preventDefault();if(!save.disabled)write('save')};
        form.append(note,preview);details.append(form);
      }else details.append(note,preview);
      {
        remove=button('저장본 삭제',async()=>{
          if(busy||dirty||!confirm(site.site_name+'의 '+periodName(doc.period)+' 저장본 v'+doc.revision+'을 삭제할까요?'))return;
          busy=true;update();if(form)form.inert=true;
          try{
            await api({action:'platform_org_delete',siteId:site.site_id,folderRevision:site.folder_revision,
              revision:latest.revision,targetRevision:doc.revision,period});
            busy=false;
            if(onScreen()){await folder(site.site_id);refresh();}
          }catch(err){
            note.replaceChildren(el('span',err.message==='confirmed_delete_forbidden'?'반기 확인을 마친 자료는 안전관리자만 삭제할 수 있습니다.':'삭제하지 못했습니다. 최신본을 확인해 주세요.'),button('최신본 불러오기',reload));
          }finally{busy=false;if(form)form.inert=false;update();}
        });actionCard(extra,remove,'',confirmedPeriods.includes(period)||confirmedPeriods.includes(doc?.period)?'안전관리자':'현장 / 안전관리자',null,'delete');
      }
      {
        function showSubmission(stage){
          if(busy||dirty||historic||state!=='draft'||!doc||!onScreen()||!submitStep.isConnected)return;
          if(stage==='requested'&&printStage)return;
          printStage=stage;
          try{sessionStorage.setItem(printKey,stage==='ready'?printVersion:'requested:'+printVersion);}catch{}
          update();
          (check.disabled?submitStep:check).focus();
        }
        const printSaved=async()=>{
          if(dirty||busy)return;
          const sheet=preview.firstElementChild;
          try{
            await sheet.querySelector('img').decode();
            if(!onScreen()||!sheet.isConnected||busy||dirty)return;
            printChart(paper(doc.chart,printedSite,null,template),site.site_name+'_안전보건조직도_v'+doc.revision);
            showSubmission('requested');
          }
          catch{note.textContent='출력 양식을 불러오지 못했습니다. 다시 시도해 주세요.'}
        };
        print=button('출력하기',printSaved);
        copyPrint=button('저장본 출력',printSaved,'org-copy-print');header.append(copyPrint);
        const printStep=chartStep(3,print,'전체 사용자','print');
        printStep.append(el('small','인쇄창에서 실제 프린터를 선택해 종이로 출력하세요.','org-flow-role'));
        if(maySubmit){
          const next=button('이미 출력한 서류 사진 제출',()=>showSubmission('ready'),'org-next-submit');
          printStep.append(next);
        }
        flow.insertBefore(printStep,submitStep);
      }
      details.prepend(zoom);
      preview.append(paper(chart,printedSite,form?change:null,template,!doc));update();
    }
    const focus=()=>{if(sameUser()){refresh();schedule()}else{clearTimeout(refreshTimer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus)}};
    window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
    return {catalog,badges,open,leave,canLeave,canSuspend:()=>!busy};
  }
  window.enlOrganization=controller;
})();
