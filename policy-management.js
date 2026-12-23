(()=>{
'use strict';
const docs={policy:'01. 안전보건경영방침',objectives:'02. 안전보건경영목표'};
const steps={empty:'게시 확인 전',pending:'안전관리자 확인 대기',approved:'최신화 완료',rejected:'서류 재제출 요청'};
const make=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined&&txt!==null)n.textContent=txt;if(cls)n.className=cls;return n};
const btn=(txt,fn,cls)=>{const n=make('button',txt,cls);n.type='button';n.onclick=fn;return n};
const when=v=>v?new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.replace(/-/g,'. ') : '';
// Use the authenticated, unmodified PDF for both the preview and the A4 print.
function sourceBytes(source){
  return Uint8Array.from(atob(source.pdf),c=>c.charCodeAt(0));
}
function openSource(source,doc,download){
  const link=make('a'),url=URL.createObjectURL(new Blob([sourceBytes(source)],{type:'application/pdf'}));
  link.href=url;link.rel='noopener';link.target='_blank';
  if(download)link.download=docs[doc]+'.pdf';
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
async function previewPoster(source,doc,paper,print){
  let task;
  try{
    if(!source?.pdf)throw Error('poster_unavailable');
    const lib=await window.enlLoadDocumentPdf();
    if(!paper.isConnected)return;
    task=lib.getDocument({data:sourceBytes(source),isEvalSupported:false});
    const pdf=await task.promise,page=await pdf.getPage(1);
    if(!paper.isConnected)return;
    const viewport=page.getViewport({scale:3.5}),canvas=make('canvas');
    canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    canvas.setAttribute('role','img');canvas.setAttribute('aria-label',docs[doc]+' 원본 미리보기');
    await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
    if(!paper.isConnected)return;
    paper.replaceChildren(canvas);print.disabled=false;
  }catch{
    if(!paper.isConnected)return;
    if(!source?.pdf)return;
    paper.textContent='미리보기를 불러오지 못했습니다.';
    print.textContent='원본 PDF에서 인쇄';print.onclick=()=>openSource(source,doc,false);print.disabled=false;
  }finally{await task?.destroy();}
}
function printPoster(kind,settings,siteName,paper){
  const container=make('div',null,'policy-print-page');
  const canvas=paper.querySelector('canvas');
  if(!canvas)return;
  const copy=canvas.cloneNode(false),poster=make('div',null,'policy-poster');
  copy.getContext('2d').drawImage(canvas,0,0);poster.append(copy);container.append(poster);
  container.id='enl-policy-print-page';
  const style=make('style','@page{size:A4 portrait;margin:0}');
  const before=document.title;
  const cleanup=()=>{container.remove();style.remove();document.title=before;window.removeEventListener('afterprint',cleanup)};
  document.getElementById('enl-policy-print-page')?.remove();
  document.body.append(container);document.head.append(style);
  document.title=(siteName||'이앤엘')+' '+docs[kind]+' '+settings.year;
  window.addEventListener('afterprint',cleanup,{once:true});
  try{window.print()}catch(e){cleanup();throw e}
}
function mount(host,u,api,sameUser){
  const admin=u.role==='safety',field=u.role==='field',evidence=window.enlDocumentEvidence;
  const complete=state=>evidence.complete(u.role,state);
  const allComplete=s=>complete(s.policyState)&&complete(s.objectivesState);
  const aggregate=s=>evidence.aggregate([s.policyState,s.objectivesState]);
  let enabled=false,panel=null,main=null,view=null,candidates=[],settings=null,sites=[],siteId=null,kind=null,request=0,busy=false,needCount=0,approvalPending=null,approvalTotal=0,approvalProgress=0;
  const status=(message)=>make('p',message,'policy-message');
  const documentWork=(s,state)=>s.active&&state!=='approved';
  const hasWork=s=>documentWork(s,s.policyState)||documentWork(s,s.objectivesState);
  function badges(){
    for(const el of host.querySelectorAll('[data-module="policy"],[data-hub="feature:policy"]')){
      if(el.closest('.hub-document-menus')){el.querySelector('.policy-dot')?.remove();continue;}
      let dot=el.querySelector('.policy-dot');
      if(!enabled||!needCount){dot?.remove();continue;}
      if(!dot){dot=make('span',null,'policy-dot');el.append(dot)}
      dot.title=admin?'확인이 필요한 사업장 '+needCount+'개':'현장 최신화 미완료';
      dot.setAttribute('aria-label',dot.title);
    }
    if(enabled&&approvalPending!==null)host.setDocumentApprovalState?.('policy',approvalPending,(field?'안전보건 경영방침 및 목표 제출 필요 ':'안전보건 경영방침 및 목표 승인 미완료 ')+approvalPending+'개 사업장',approvalTotal,'반기 확인완료',approvalProgress);
  }
  let badgeRequest=0;
  let edition=null,editionSerial=0;
  const editionApi=(op,data={})=>api({action:'platform_policy_ceo_'+op,...data},30000);
  const docSigned=(e,d)=>e.roleStage==='president'?d.president_signed_at:d.signed_at;
  const editionState=e=>({president_ready:'사장 전자서명 요청 대기',president_requested:'사장 서명 '+e.rows.filter(d=>d.president_signed_at).length+'/2',
    ceo_ready:'사장 결재 완료 · 대표이사 요청 대기',ceo_requested:'대표이사 서명 '+e.rows.filter(d=>d.signed_at).length+'/2',signed:'서명 완료',published:'배포 완료'})[e.stage]||'상태 확인 필요';
  function setEdition(e){
    edition=e;
    const task=e&&(admin?e.own&&e.stage==='signed'||e.stage==='ceo_ready':e.canSign);
    host.setPolicyPending?.(!task?[]:admin?[{at:e.signed||e.presidentSigned,year:e.year,label:e.stage==='signed'?'전 사업장 배포 대기':'대표이사 전자서명 요청 대기'}]:
      e.rows.filter(d=>!docSigned(e,d)).map(d=>({at:e.roleStage==='president'?e.presidentRequested:e.requested,year:e.year,kind:d.kind,label:e.roleStage==='president'?'사장 전자서명':'대표이사 전자서명'})));
  }
  async function syncEdition(){
    if(!admin&&u.role!=='executive')return;
    const serial=++editionSerial;
    try{
      const r=await editionApi('summary');
      if(serial===editionSerial&&sameUser())setEdition(r.edition||null);
    }catch{/* List and evidence remain available if the signing service is offline. */}
  }
  function drawSites(){
    view.paintSites(sites);
    main.querySelector('.policy-common')?.remove();
    if(!edition)return;
    const e=edition;
    const first=btn('',()=>openEdition(),'org-primary policy-common');
    first.append(make('strong','01. '+e.year+'년 경영방침 및 목표 · 본사 공통 결재 및 서명 현황'),
      make('span',e.status==='signed'?'전 사업장 배포 대기':editionState(e)));
    if(e.status!=='published')first.setAttribute('aria-current','step');
    main.prepend(first);
  }
  async function openEdition(link,preferredKind){
    if(!main||!view||busy||!sameUser())return;
    if(!edition||(link&&link!==edition.id)){alert('현재 계정에서 확인 가능한 서명 요청이 없습니다.');return}
    const token=++request,editionId=edition.id;
    siteId=kind=null;view.closeManager();view.paintSummary(sites,null,'common');
    const page=make('section',null,'policy-edition org-chart-view');
    const heading=make('div',null,'org-chart-header'),title=make('h3','본사 공통 / '+edition.year+'년 경영방침 및 목표');
    const tabs=make('div',null,'pe-tabs'),grid=make('div',null,'pe-grid org-chart-detail'),notice=make('div',null,'pe-note');
    const workflow=make('div',null,'org-workflow');
    const progress=make('ol',null,'pe-progress');
    workflow.append(progress,notice);
    heading.append(title,tabs);
    notice.setAttribute('role','status');page.append(heading,workflow,grid);
    const nav=make('div',null,'policy-top-actions pe-nav');
    const back=btn('← 사업장 목록',()=>{if(!busy)chooseSite(null,true)},'org-back');
    nav.append(back,btn('새로고침',()=>!busy&&reload(true)));
    main.replaceChildren(nav,page);head();
    let seq=0,currentKind;
    const active=()=>token===request&&main?.contains(page)&&sameUser();
    const live=id=>id===seq&&active();
    async function run(fn){
      if(busy||!active())return;
      const previous=notice.textContent;
      busy=true;grid.inert=tabs.inert=nav.inert=true;
      try{
        const result=await fn();
        if(result===false&&active())notice.textContent=previous;
        else if(active()&&notice.getBoundingClientRect().top<100)page.scrollIntoView?.({block:'start'});
      }catch(err){
        if(active()){
          await show(currentKind);
          notice.textContent=err.message==='policy_hidden_sites'?'폴더 관리에서 숨긴 운영 사업장을 복원한 후 배포하세요.':'처리 결과를 확인하지 못했습니다. 새로고침 후 진행 상태를 확인하세요.';
        }
      }finally{busy=false;grid.inert=tabs.inert=nav.inert=false}
    }
    function requestControls(side,e,base){
      const guide=make('details'),example=make('pre');
      example.textContent='#{성명} #{직책}님, 안녕하십니까.\n\n이앤엘 안전보건경영방침 및 목표에 대한 전자결재를 요청드립니다.\n\n■ 적용연도: #{적용연도}년\n■ 시행일: #{시행일}\n■ 결재단계: #{결재단계}\n■ 요청자: #{요청자}\n\n아래 문서를 확인하신 후 전자서명을 부탁드립니다.\n\n1. 안전보건경영방침\n2. 안전보건경영목표\n\n감사합니다.';
      guide.append(make('summary','알림톡 템플릿 등록 문구'),make('strong','템플릿명'),make('pre',e.template),make('strong','본문'),example,make('strong','웹 링크 버튼 · 문서 확인 및 전자결재'),make('p','모바일과 PC에 같은 주소 입력'),make('pre',e.url));
      const states={approved:'검수 승인 확인',missing:'전용 템플릿을 찾지 못했습니다.',inspecting:'검수 승인 전입니다.',rejected:'검수 반려 상태입니다.',mismatch:'템플릿 문구, 변수 또는 서명 주소를 확인하세요.',ambiguous:'같은 이름의 템플릿이 여러 개입니다.',config:'발송 설정을 확인하세요.',unavailable:'승인 상태를 조회하지 못했습니다.'};
      for(const pre of guide.querySelectorAll('pre')){
        const copy=btn('복사',async()=>{
          try{await navigator.clipboard.writeText(pre.textContent);copy.textContent='복사 완료'}
          catch{window.getSelection()?.selectAllChildren(pre);copy.textContent='선택한 내용을 복사하세요'}
        });
        pre.after(copy);
      }
      const render=(stage)=>{
        const first=stage==='president',label=first?'사장':'대표이사',name=first?e.president:e.signer;
        const signed=first?!!e.presidentSigned||!e.presidentRequired:!!e.signed;
        const requested=first?!!e.presidentRequested:!!e.requested;
        const delivery=first?e.presidentDelivery:e.delivery;
        const retry=requested&&!signed&&delivery==='failed'&&(first?e.presidentOwn:e.own);
        const eligible=first?e.presidentEligible&&e.presidentRequired&&(e.stage==='president_ready'||e.stage==='president_requested'&&retry):
          e.stage==='ceo_ready'||e.stage==='ceo_requested'&&retry;
        const send=btn(label+(retry?' 알림톡 재요청':' 전자서명 요청'),()=>run(async()=>{
          if(!eligible)return false;
          if(!confirm(name+' '+label+'님께 경영방침과 목표 두 문서의 전자서명을 요청하시겠습니까? 유료 알림톡 1건이 발송됩니다.'))return false;
          notice.textContent='서명 요청을 준비하고 있습니다.';
          const check=await editionApi('check',{...base,stage});
          if(!active())return;
          const reason=r=>!r.ready?label+' 수신 번호를 확인하세요.':states[r.check?.state]||states.unavailable;
          if(!check.ready||check.check?.state!=='approved'||!check.check.id){
            notice.textContent='발송하지 않았습니다. '+reason(check);return;
          }
          const r=await editionApi(retry?'retry':'request',{...base,stage,paid:true,templateId:check.check.id,attempt:first?e.presidentAttempt:e.attempt});
          if(!active())return;
          await show(currentKind);
          if(r.check)notice.textContent='발송하지 않았습니다. '+(r.check.state==='approved'&&r.ready?'템플릿 정보가 변경되었습니다. 다시 요청하세요.':reason(r));
        }),'org-primary policy-main-action');
        send.dataset.policyRequest=stage;send.disabled=!eligible;
        const state=signed?'서명 완료':requested?({accepted:'알림톡 발송 접수 · 서명 대기',failed:'알림톡 접수 실패',sending:'알림톡 접수 확인 중',unknown:'접수 결과 미확인 · 솔라피 내역 확인 필요'})[delivery]||'서명 대기':
          !first&&e.presidentRequired&&!e.presidentSigned?'사장 서명 2건 완료 후 요청 가능':first&&!e.presidentEligible?'사장 계정 확인 필요':'요청 대기';
        const group=make('div',null,'pe-request-stage');
        group.append(make('p',(name?name+' ':'')+label+' · '+state),send);return group;
      };
      side.append(render('president'),render('ceo'),guide);
    }
    function signControls(side,paper,e,doc,k,base){
      const ink=[],hostPad=make('div'),mark=make('div',null,'pe-mark'),accept=make('input'),label=make('label');
      const first=e.roleStage==='president';
      mark.style.left=k==='policy'?'76.1%':'74.42%';mark.hidden=true;if(!first)paper.append(mark);
      accept.type='checkbox';label.append(accept,document.createTextNode(e.consent));
      const sign=btn((k==='policy'?'경영방침':'경영목표')+' 전자서명',()=>run(async()=>{
        if(sign.disabled||!confirm(docs[k].slice(4)+'에 본인 명의로 전자서명하시겠습니까?'))return false;
        notice.textContent='서명을 저장하고 있습니다.';
        await editionApi('sign',{...base,stage:e.roleStage,kind:k,hash:doc.hash,style:choice.style,ink,consent:e.consent});
        if(active()&&host.finishInbox?.('policy')){void syncEdition();return}
        await show(e.rows.find(d=>d.kind!==k&&!docSigned(e,d))?.kind||k);
      }),'org-primary policy-main-action');
      function refresh(){
        mark.hidden=!ink.length;
        if(ink.length)mark.replaceChildren(window.enlPen.preview(ink));
        sign.disabled=!accept.checked||!window.ENLSignature.validInk(ink);
      }
      side.append(hostPad,label,sign);
      const choice=window.enlPen.pad(hostPad,first?e.president:e.signer,ink,refresh,first?'사장':'대표이사');
      hostPad.addEventListener('pointermove',ev=>{if(ev.buttons)refresh()});
      hostPad.addEventListener('pointerup',refresh);accept.onchange=refresh;refresh();
    }
    async function show(k){
      if(!active())return;
      const id=++seq;currentKind=k;page.dataset.kind=k;grid.replaceChildren();notice.textContent='문서를 불러오고 있습니다.';
      try{
        const {edition:e,doc}=await editionApi('read',{kind:k,link:editionId});
        if(!live(id))return;
        if(!doc?.pdf||doc.hash!==e.rows.find(d=>d.kind===k)?.hash)throw Error();
        editionSerial++;setEdition(e);
        const stage=e.stage==='published'?3:e.stage==='signed'?2:e.stage==='ceo_requested'||e.stage==='ceo_ready'?1:0;
        progress.replaceChildren(...['사장 서명 '+e.rows.filter(d=>d.president_signed_at).length+'/2','대표이사 서명 '+e.rows.filter(d=>d.signed_at).length+'/2','전 사업장 배포'].map((name,i)=>{
          const step=make('li',(i<stage?'✓ ':i+1+'. ')+name,i<stage?'is-complete':'');
          if(i===stage)step.setAttribute('aria-current','step');
          return step;
        }));
        tabs.replaceChildren(...e.rows.map(d=>{
          const state=d.signed_at?' · 최종서명 완료':d.president_signed_at?' · 사장서명 완료':'';
          const b=btn((d.kind==='policy'?'경영방침':'경영목표')+state,()=>show(d.kind));
          b.setAttribute('aria-pressed',String(k===d.kind));return b;
        }));
        const side=make('section',null,'pe-side'),paper=make('div','PDF 준비 중','pe-paper');
        const pdf=btn('PDF 크게 보기',()=>openSource(doc,k,false));
        grid.append(paper,side);
        side.append(make('strong','문서 결재 현황'),make('p','시행일 '+date(e.date)),pdf);
        if(e.presidentRequired){
          side.append(make('p',(e.president||'사장')+(e.president?' 사장':'')+' · '+(doc.president_signed_at?'서명 완료 '+when(doc.president_signed_at):'서명 대기')+(e.presidentRequested?'\n'+e.presidentIssuer+' 요청 · '+when(e.presidentRequested):'')));
          if(doc.president_signed_at&&doc.president_ink?.length&&window.enlPen?.preview){
            const signature=make('div',null,'pe-review-signature');signature.append(window.enlPen.preview(doc.president_ink));side.append(signature);
          }
        }
        side.append(make('p',e.signer+' 대표이사 · '+(doc.signed_at?'서명 완료 '+when(doc.signed_at):'서명 대기')+(e.requested?'\n'+e.issuer+' 요청 · '+when(e.requested):'')));
        const delivery={accepted:'알림톡 발송 접수',failed:'알림톡 접수 실패',sending:'알림톡 접수 확인 중',unknown:'접수 결과 미확인 · 솔라피 발송 내역을 확인하세요.'};
        notice.textContent=e.published?'전 사업장 배포 완료 · '+when(e.published):e.stage==='signed'?'두 결재권자 서명 완료 · 전 사업장 배포 대기':
          admin?e.stage==='president_ready'?'사장님께 먼저 두 문서의 서명을 요청하세요.':e.stage==='ceo_ready'?'사장님 서명 완료 · 대표이사 전자서명 요청 버튼을 누르세요.':
          e.stage==='president_requested'?'사장 '+(delivery[e.presidentDelivery]||'서명 대기'):'대표이사 '+(delivery[e.delivery]||'서명 대기'):
          e.canSign?'두 문서를 각각 확인하고 본인 명의로 서명해 주세요.':'현재 서명 상태를 확인할 수 있습니다.';
        const base={id:e.id,hashes:e.hashes};
        if(admin&&e.stage&&e.stage!=='published')requestControls(side,e,base);
        if(admin&&e.status==='signed'&&e.own&&e.rows.every(d=>d.signed_at)){
          side.append(make('p','배포 즉시 전 사업장에 두 서명본이 공개됩니다. 기존 게시 증빙은 보존되며 새 게시 사진을 제출해야 합니다.'),
          btn('전 사업장 배포',()=>run(async()=>{
            if(!confirm('현재 운영 중인 '+approvalTotal+'개 사업장에 두 서명본을 즉시 배포하시겠습니까?'))return false;
            notice.textContent='서명본을 배포하고 있습니다.';
            await editionApi('publish',{...base,revision:settings.revision,confirm:true});
            if(active())await reload(false);
          }),'org-primary policy-main-action'));
        }
        await previewPoster(doc,k,paper,pdf);
        if(!live(id))return;
        if(!admin&&e.canSign&&!docSigned(e,doc)){
          if(paper.querySelector('canvas'))signControls(side,paper,e,doc,k,base);
          else side.append(btn('미리보기 다시 불러오기',()=>show(k)));
        }
      }catch{if(live(id)){notice.textContent='문서를 확인할 수 없습니다. 계정과 요청 상태를 확인하세요.';grid.replaceChildren(btn('다시 확인',()=>show(k)))}}
    }
    await show(preferredKind||edition.rows.find(d=>!docSigned(edition,d))?.kind||'policy');
  }
  async function refreshBadges(){
    if(!enabled||!sameUser())return;
    const id=++badgeRequest;
    try{
      const result=await api({action:'platform_policy_list'});
      if(id!==badgeRequest||!sameUser()||!enabled)return;
      approvalTotal=(result.sites||[]).filter(s=>s.active!==false).length;needCount=(result.sites||[]).filter(hasWork).length;approvalPending=(result.sites||[]).filter(s=>s.active!==false&&!allComplete(s)).length;approvalProgress=(result.sites||[]).filter(s=>s.active!==false&&aggregate(s)!=='empty').length;badges();
    }catch{/* Leave the last verified badge state unchanged during a transient outage. */}
  }
  function catalog(m){
    enabled=!!m&&m.enabled!==false&&m.state!=='hidden'&&m.canEnter!==false&&(m.state==='live'||m.preview);
    if(!enabled){needCount=0;approvalPending=null;approvalTotal=0;approvalProgress=0;}badges();if(enabled){refreshBadges();syncEdition()}else{editionSerial++;setEdition(null)}
  }
  function canLeave(){return !busy}
  function canSuspend(){return !busy}
  function leave(){request++;siteId=null;kind=null;main=null;view=null;panel?.replaceChildren();badges()}
  const current=()=>sites.find(s=>s.siteId===siteId);
  function describe(site){
    return Object.entries(docs).map(([key,label])=>{
      const state=site[key+'State'];
      return {key,label,schedule:settings.year+'년 · 시행일 '+date(settings.date),description:steps[state]||steps.empty,state};
    });
  }
  function paintSummary(){view.paintSummary(sites,siteId,kind)}
  function documentsPage(){
    if(!main||busy)return;
    chooseSite(siteId,true);
  }
  function chooseSite(id,force=false){
    if(busy||!view)return;
    request++;view.closeManager();
    siteId=force||siteId!==id?id:null;kind=null;paintSummary();
    if(current())view.paintDocuments(current());else drawSites();
    head();
  }
  function manage(action,mobile){
    view.manage(action,mobile,{site:current(),candidates,canLeave,
      async save(item,name){
        busy=true;
        try{
          await api({action:'platform_policy_folder_'+action,siteId:item.site_id,name,folderRevision:item.folder_revision});
          siteId=action==='delete'?null:item.site_id;kind=null;
          if(sameUser()&&main)await reload(true);
        }finally{busy=false}
      }
    });
  }
  async function reload(preserve=true){
    const seq=++request,oldSite=preserve?siteId:null,oldKind=preserve?kind:null;
    if(!main)return;
    const commonKind=preserve&&main.querySelector('.policy-edition')?.dataset.kind;
    view.closeManager();badgeRequest++;
    main.replaceChildren(status('사업장별 최신화 상태를 불러오는 중입니다.'));
    try{
      const [result]=await Promise.all([api({action:'platform_policy_list',manageFolders:admin}),syncEdition()]);
      if(seq!==request||!sameUser()||!main)return;
      sites=(result.sites||[]).map(s=>({...s,site_id:s.siteId,site_name:s.siteName,folder_name:s.folderName}));
      candidates=result.candidates||[];settings=result.settings;
      siteId=sites.some(s=>s.siteId===oldSite)?oldSite:null;kind=siteId?oldKind:null;
      approvalTotal=sites.filter(s=>s.active!==false).length;needCount=sites.filter(hasWork).length;approvalPending=sites.filter(s=>s.active!==false&&!allComplete(s)).length;approvalProgress=sites.filter(s=>s.active!==false&&aggregate(s)!=='empty').length;badges();head();paintSummary();
      if(commonKind&&edition)await openEdition(null,commonKind);
      else if(siteId&&kind)await chooseDocument(kind);
      else if(siteId)view.paintDocuments(current());else drawSites();
    }catch(e){if(seq===request&&main){main.replaceChildren(status('최신화 현황을 불러오지 못했습니다.'),btn('다시 불러오기',()=>reload(preserve)));}}
  }
  function head(){
    const h=panel?.querySelector('.policy-panel-head');if(!h)return;
    if(main?.querySelector('.policy-edition')){h.replaceChildren();return}
    h.replaceChildren(make('div',null,'policy-heading'));
    const name=h.firstChild;name.append(make('h2','안전보건경영방침 및 목표'),make('p','현장 게시본 '+settings?.year+'년 · 시행일 '+date(settings?.date),'policy-message'));
    const buttons=make('div',null,'policy-top-actions');
    buttons.append(btn('새로고침',()=>!busy&&reload(true)));
    if(admin&&edition?.status!=='published')buttons.append(btn('전체 수정',globalEdit,edition?'':'policy-main-action'));
    h.append(buttons);
  }
  function globalEdit(){
    if(!admin||!settings||busy)return;
    const dialog=make('dialog',null,'policy-global-dialog');
    const form=make('form');form.innerHTML='<h3>경영방침 및 목표 전체 수정</h3><p>전 사업장의 관리 연도와 시행일을 수정합니다. 게시용 PDF 원본에는 표시되지 않습니다.</p><label>관리 연도<input name="year" type="number" min="2000" max="2100" step="1" required></label><label>시행일<input name="date" type="date" required></label><p class="policy-dialog-warning">변경 내용을 저장하면 전 사업장의 최신화 확인이 초기화됩니다. 기존 게시 출력물 사진과 승인 이력은 보관됩니다. 날짜만 변경해도 재확인이 필요합니다.</p><div class="policy-dialog-actions"><button type="button" data-cancel>취소</button><button type="submit">전 사업장에 적용</button></div><p role="status"></p>';
    form.elements.year.value=settings.year;form.elements.date.value=settings.date;
    dialog.append(form);host.append(dialog);
    const note=form.querySelector('[role=status]'),submit=form.querySelector('[type=submit]');
    form.querySelector('[data-cancel]').onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();
    form.onsubmit=async e=>{
      e.preventDefault();if(busy)return;
      const year=Number(form.elements.year.value),dt=form.elements.date.value;
      if(edition&&year>=edition.year){note.textContent='새 연도는 사장 및 대표이사 순차결재 완료 후 전 사업장 배포로 적용하세요.';return}
      if(year===settings.year&&dt===settings.date){dialog.close();return;}
      if(!confirm(year+'년, 시행일 '+dt+'로 관리 정보를 바꾸고 모든 사업장의 최신화 확인을 다시 진행할까요?'))return;
      busy=true;submit.disabled=true;note.textContent='적용 중입니다.';
      try{
        await api({action:'platform_policy_global_update',year,date:dt,revision:settings.revision});
        dialog.close();await reload(true);
      }catch(err){note.textContent=err.message==='settings_changed'?'다른 관리자의 수정이 반영됐습니다. 닫은 뒤 최신 정보를 확인하세요.':'전 사업장 수정에 실패했습니다. 다시 확인해 주세요.';}
      finally{busy=false;submit.disabled=false;}
    };
    dialog.showModal();
  }
  async function chooseDocument(doc){
    const s=current();if(!s||!settings)return;
    view.closeManager();kind=doc;paintSummary();const seq=++request;
    main.replaceChildren(status('경영방침 및 목표 원본 양식을 불러오는 중입니다.'));
    try{
      const data=await api({action:'platform_policy_open',siteId:s.siteId,kind:doc,includePoster:true});
      if(seq!==request||!sameUser()||kind!==doc||siteId!==s.siteId||!main)return;
      settings=data.settings;head();renderDocument(data);
    }catch(err){if(seq===request&&main)main.replaceChildren(status('문서를 불러오지 못했습니다.'),btn('다시 불러오기',()=>chooseDocument(doc)));}
  }
  function renderDocument(data){
    const s=data.site,proof=data.proof,doc=data.kind,set=data.settings,st=proof?.state||'empty',locked=st==='approved'||st==='pending';
    const back=btn('← 서류 목록으로',documentsPage,'org-back');
    const heading=make('div',null,'policy-document-heading org-chart-header');
    const text=make('div');text.append(make('h3',s.siteName+' / '+docs[doc]),make('p',set.year+'년 · 시행일 '+date(set.date)+' · '+(steps[st]||steps.empty),'policy-message'));
    heading.append(text);
    const paper=make('div','게시용 PDF를 불러오는 중입니다.','policy-poster');
    const print=btn('출력하기',()=>printPoster(doc,set,s.siteName,paper),'org-primary');
    print.disabled=true;
    const upload=make('input');upload.type='file';upload.accept='image/*';upload.hidden=true;
    const instruction=st==='empty'?(field?'출력 후 현장 게시 출력물 사진을 제출하세요.':'현장 담당자의 게시 사진 제출 전입니다.'):
      st==='pending'?'안전관리자 확인 대기 중입니다.':
      st==='approved'?'최신화 확인이 완료됐습니다.':'사유 확인 후 게시 출력물 사진을 다시 제출하세요.';
    const note=status('');
    const submit=btn(st==='rejected'?'게시 출력물 사진 다시 제출':'게시 출력물 사진 제출',()=>upload.click(),'policy-main-action');
    submit.disabled=!field||!s.active||locked;
    upload.disabled=submit.disabled;
    evidence.mark(submit,st==='approved',st==='pending'?'제출 완료 / 승인 대기':st==='approved'?'제출 완료':st==='rejected'?'출력물 사진 다시 제출':'출력물 사진 제출');
    const approved=btn('확인완료',()=>{},'policy-main-action');approved.disabled=true;evidence.mark(approved,st==='approved','확인완료');
    const left=make('div',null,'policy-paper-panel org-chart-detail');
    left.append(paper);
    const right=make('section',null,'policy-review-panel org-workflow');
    right.setAttribute('aria-label','현장 게시 여부 확인');
    const flow=evidence.sequence(right,'현장 게시 확인',['출력 및 게시','서류 제출','확인'],'출력물을 현장에 게시한 뒤 사진을 제출하세요.');
    flow.flow.classList.add('policy-flow-steps');
    const fieldAction=field&&s.active&&!locked;
    const first=flow.card(1,'전체 사용자','print',print);
    const second=flow.card(2,'현장 담당자','submit',submit);
    evidence.drop(upload,submit);
    const third=flow.card(3,'안전관리자','approve',approved);
    first.dataset.actionState=second.dataset.actionState=fieldAction?'required':'not-needed';
    third.dataset.actionState=admin&&st==='pending'?'required':'not-needed';
    const actions=make('div',null,'policy-doc-actions');
    if(data.poster?.pdf)actions.append(btn('원본 PDF 저장',()=>openSource(data.poster,doc,true)));
    heading.append(actions);
    note.setAttribute('role','status');right.append(note);
    function stage(done){
      flow.show(done);
      if(done)actions.prepend(print);
      const target=fieldAction?(done?submit:print):null;
      evidence.guide(right,flow.guidance,target,target?(done?'게시한 출력물 사진을 제출하세요.':'원본을 출력해 현장에 게시하세요.'):instruction);

    }
    if(fieldAction)first.append(btn('게시 완료 · 사진 제출로 이동',()=>stage(1)));
    stage(st==='approved'?3:st==='pending'?2:0);
    if(!data.poster?.pdf)paper.replaceChildren(status('원본을 불러오지 못했습니다.'),btn('다시 시도',()=>{if(!busy)chooseDocument(doc)}));
    if(proof&&new Date(proof.submittedAt)<new Date(data.poster?.changed_at)){
      right.append(make('p','게시용 PDF 교체 전에 제출된 사진입니다. 기존 검토 이력을 유지합니다.','policy-dialog-warning'));
    }
    let proofPreview;
    if(proof){
      right.append(make('p','제출: '+proof.submittedBy+' / '+when(proof.submittedAt),'policy-help'));
      proofPreview=evidence.preview(proof.photo,s.siteName+' '+docs[doc]+' 제출 출력물 사진');
      proofPreview.classList.add('policy-proof-open');proofPreview.querySelector('img')?.classList.add('policy-proof-photo');
      right.append(proofPreview);
      if(proof.reviewedAt)right.append(status('검토: '+proof.reviewedBy+' / '+when(proof.reviewedAt)));
      if(proof.reviewNote)right.append(status('재제출 사유: '+proof.reviewNote));
    }
    if(admin&&st==='pending'&&proof){
      const label=make('label',null,'policy-check-photo'),check=make('input');check.type='checkbox';
      let proofLoaded=proofPreview?.dataset.loaded==='true';
      const updateReview=()=>{check.disabled=busy||!proofLoaded;approved.disabled=busy||!proofLoaded||!check.checked;};
      proofPreview?.addEventListener('evidence-ready',()=>{proofLoaded=true;updateReview();});
      label.append(check,' 게시용 원본의 내용과 현장 게시 상태를 사진으로 확인했습니다.');
      approved.onclick=()=>decide('approved');
      check.onchange=updateReview;updateReview();
      const reject=btn('재제출 요청',()=>decide('rejected'));
      right.append(label,reject);
      async function decide(decision){
        if(busy||decision==='approved'&&(!check.checked||!proofLoaded))return;
        let msg='';
        if(decision==='rejected'){
          const input=prompt('서류 재제출을 요청하는 사유를 입력해 주세요. (300자 이내)','');
          if(input===null)return;
          msg=input.trim();
          if(!msg||msg.length>300){alert('재제출 사유를 1~300자로 입력해 주세요.');return;}
        }else if(!confirm('실제 게시 출력물 사진과 '+docs[doc]+' 내용을 확인완료 처리할까요?'))return;
        busy=true;approved.disabled=reject.disabled=true;note.textContent='처리 중입니다.';
        try{
          await api({action:'platform_policy_decide',siteId:s.siteId,kind:doc,revision:set.revision,evidenceId:proof.id,decision,note:msg});
          await reload(true);
        }catch(err){note.textContent=['review_state_changed','settings_changed'].includes(err.message)?'다른 변경사항이 있습니다. 새로고침 후 확인해 주세요.':'확인 처리에 실패했습니다. 다시 시도해 주세요.';}
        finally{busy=false;updateReview();reject.disabled=false;}
      }
    }
    upload.onchange=async()=>{
      const file=upload.files?.[0];upload.value='';
      if(!file||busy||!field||!s.active||locked)return;
      busy=true;submit.disabled=upload.disabled=true;note.textContent='파일을 준비하고 제출하는 중입니다.';
      try{
        const image=await evidence.prepare(file);
        await api({action:'platform_policy_submit',siteId:s.siteId,kind:doc,revision:set.revision,photo:image.base64});
        await reload(true);
      }catch(err){note.textContent=['settings_changed','review_state_changed'].includes(err.message)?'상태가 변경됐습니다. 최신본을 새로고침해 주세요.':'파일을 제출하지 못했습니다. '+evidence.error(err);}
      finally{busy=false;submit.disabled=upload.disabled=!field||!s.active||locked;}
    };
    const layout=make('div',null,'policy-document-layout org-chart-view');layout.append(right,heading,left);
    main.replaceChildren(back,layout);
    previewPoster(data.poster,doc,paper,print);
  }
  async function open(preferred){
    if(!panel){panel=make('section',null,'hub-tool-panel policy-panel');panel.dataset.listWorkspace='policy';host.append(panel);}
    panel.hidden=false;panel.replaceChildren();
    view=window.enlDocumentWorkspace(panel,{title:make('div',null,'policy-panel-head'),admin,onManage:manage,
      onFolder:chooseSite,onDocument:(_,key)=>{if(!busy)chooseDocument(key)},describe,state:aggregate,
      intro:'사업장을 선택하면 경영방침과 목표를 출력하고 게시 사진을 제출·확인할 수 있습니다.',
      decorate:b=>b.classList.add('policy-document-card')});
    main=view.main;
    siteId=preferred||null;kind=null;await reload(!!preferred);
  }
  return {open,openEdition,syncEdition,catalog,leave,canLeave,canSuspend,badges};
}
window.enlPolicyManagement=mount;
})();
