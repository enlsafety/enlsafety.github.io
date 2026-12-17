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
    if(!enabled){needCount=0;approvalPending=null;approvalTotal=0;approvalProgress=0;}badges();if(enabled)refreshBadges();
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
  function rail(){view.paintRail(sites,siteId,kind)}
  function documentsPage(){
    if(!main||busy)return;
    chooseSite(siteId,true);
  }
  function chooseSite(id,force=false){
    if(busy||!view)return;
    request++;view.closeManager();
    siteId=force||siteId!==id?id:null;kind=null;rail();
    if(current())view.paintDocuments(current());else view.paintSites(sites);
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
    view.closeManager();badgeRequest++;
    main.replaceChildren(status('사업장별 최신화 상태를 불러오는 중입니다.'));
    try{
      const result=await api({action:'platform_policy_list',manageFolders:admin});
      if(seq!==request||!sameUser()||!main)return;
      sites=(result.sites||[]).map(s=>({...s,site_id:s.siteId,site_name:s.siteName,folder_name:s.folderName}));
      candidates=result.candidates||[];settings=result.settings;
      siteId=sites.some(s=>s.siteId===oldSite)?oldSite:null;kind=siteId?oldKind:null;
      approvalTotal=sites.filter(s=>s.active!==false).length;needCount=sites.filter(hasWork).length;approvalPending=sites.filter(s=>s.active!==false&&!allComplete(s)).length;approvalProgress=sites.filter(s=>s.active!==false&&aggregate(s)!=='empty').length;badges();head();rail();
      if(siteId&&kind)await chooseDocument(kind);
      else if(siteId)view.paintDocuments(current());else view.paintSites(sites);
    }catch(e){if(seq===request&&main){main.replaceChildren(status('최신화 현황을 불러오지 못했습니다.'),btn('다시 불러오기',()=>reload(preserve)));}}
  }
  function head(){
    const h=panel?.querySelector('.policy-panel-head');if(!h)return;
    h.replaceChildren(make('div',null,'policy-heading'));
    const name=h.firstChild;name.append(make('h2','안전보건경영방침 및 목표'),make('p',settings?.year+'년 · 시행일 '+date(settings?.date),'policy-message'));
    const buttons=make('div',null,'policy-top-actions');
    buttons.append(btn('새로고침',()=>!busy&&reload(true)));
    if(admin)buttons.append(btn('전체 수정',globalEdit,'policy-main-action'));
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
    view.closeManager();kind=doc;rail();const seq=++request;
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
      decorate:(b,s,item,compact)=>b.classList.add(compact?'policy-rail-child':'policy-document-card')});
    main=view.main;view.rail.classList.add('policy-rail');
    siteId=preferred||null;kind=null;await reload(!!preferred);
  }
  return {open,catalog,leave,canLeave,canSuspend,badges};
}
window.enlPolicyManagement=mount;
})();
