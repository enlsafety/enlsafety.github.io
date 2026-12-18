/* Server-authenticated executive closure; historical acknowledgements remain read-only. */
(function(){
 'use strict';// 4.8.0-executive-closure
 let queued=false;
 const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const time=v=>v?new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}):'-';
 const actor=()=>{const u=currentUser();return {id:u.id||u.personnelId,role:u.role,siteId:u.siteId||''}};
 const policy=()=>window.ENLExecutiveApproval;
 const stageLabel=a=>policy().describe(a).stage==='president'?'사장 최종결재대기':'경영진 결재 진행 중';
 const signatures=(i,reads)=>window.ENLApprovalSheet?.render(i,[],reads===undefined?window.enlPeekIncidentReaders?.(i.id):reads)||'';
 const error=err=>err?.message==='approval_turn_not_ready'?'아직 결재 차례가 아닙니다. 사장 최종결재는 다른 경영진의 결재가 모두 완료된 후 가능합니다.':err?.message==='president_approver_required'?'최종결재 사장 계정 설정을 확인해 주세요.':String(err?.message||'').includes('conflict')?'결재 단계가 변경되었습니다. 사고를 다시 열고 확인해 주세요.':String(err?.message||'').includes('auth')?'다시 로그인한 뒤 처리해 주세요.':'처리를 완료하지 못했습니다. 사고를 다시 열어 상태를 확인해 주세요.';
 let readRequest=0;
 async function refreshReads(modal,id,force=false){
  const slot=modal?.querySelector('[data-hq-readers]'),viewer=currentUser?.();
  if(!slot||!viewer||!window.enlIncidentReaderList)return;
  const request=++readRequest;
  const readers=await window.enlIncidentReaderList(id,{force}).catch(()=>null);
  if(request!==readRequest||!slot.isConnected||(viewer.id!==currentUser()?.id||viewer.role!==currentUser()?.role))return;
  slot.innerHTML=window.ENLApprovalSheet.renderReaders(readers);
 }
 function refreshOpenReads(event){
  const modal=document.querySelector('#modalRoot .modal');
  const id=modal?.dataset.incidentView||modal?.dataset.cumulativeIncident||modal?.dataset.wf440Incident;
  if(id&&(!event?.detail?.incidentId||String(event.detail.incidentId)===String(id)))refreshReads(modal,id,true);
 }
 window.addEventListener('enl-report-view-saved',refreshOpenReads);
 window.addEventListener('online',refreshOpenReads);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshOpenReads()});
 // Begin the authorized read on intent, before the detail dialog is constructed.
 function prefetchReads(event){
  const row=event.target.closest?.('[data-inc-id],[data-safety-inc],[data-reader-open],[data-stats-inc],[data-lifecycle-open],[data-prev-open],[data-exec-open]');
  if(!row||!currentUser?.()||!window.enlIncidentReaderList)return;
  const d=row.dataset,id=d.incId||d.safetyInc||d.readerOpen||d.statsInc||d.lifecycleOpen||d.prevOpen||d.execOpen;
  if(id)window.enlIncidentReaderList(id).catch(()=>{});
 }
 document.addEventListener('pointerover',prefetchReads,{passive:true});
 document.addEventListener('focusin',prefetchReads);
 function needsTransferNotice(i){
  const historical=!!i.pastReport||i.historicalImport?.enabled===true||['historical_manual','historical_transfer'].includes(i.recordMode)||i.historicalTransfer?.mode==='historical_transfer';
  const c=i.corrective||{},plan=!!(String(c.planDetail||'').trim()||c.planAt);
  const action=!!c.submittedAt||!!String(c.actionDetail||'').trim()&&['submitted','rejected','approved','in_progress','completed'].includes(c.status);
  return historical&&!i.bulkInvalidation?.active&&!(plan&&action);
 }
 function showTransferNotice(modal,i){
  const existing=modal.querySelector('[data-transfer-notice]');
  if(!needsTransferNotice(i)){existing?.close();existing?.remove();return;}
  if(modal.dataset.transferNoticeSeen===String(i.id))return;
  modal.dataset.transferNoticeSeen=String(i.id);
  const notice=document.createElement('dialog');notice.dataset.transferNotice='';notice.className='enl-transfer-notice';
  notice.setAttribute('aria-labelledby','enlTransferNoticeTitle');
  notice.innerHTML='<h3 id="enlTransferNoticeTitle">과거사고 이관 안내</h3><p>이 사고는 기 결재 완료 후 이관된 사고내용입니다.</p><button type="button" class="primary">확인</button>';
  const previous=document.activeElement,dismiss=()=>{notice.close();notice.remove();if(previous?.isConnected)previous.focus();};
  notice.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dismiss();}},true);
  notice.addEventListener('cancel',event=>{event.preventDefault();dismiss();});notice.querySelector('button').onclick=dismiss;
  modal.appendChild(notice);notice.showModal();
 }
 function recallControl(i){
  const container=document.createElement('details');
  container.innerHTML='<summary>결재 회수</summary><form data-approval-recall><p>재발방지조치 확인 단계로 돌아갑니다. 재상신하면 경영진이 새로 결재합니다.</p><label>회수 사유 <input name="reason" required maxlength="1000" autocomplete="off"></label><button type="submit" class="secondary">결재 회수하기</button><p role="status"></p></form>';
  const form=container.querySelector('form'),button=form.querySelector('button'),message=form.querySelector('[role="status"]');
  form.onsubmit=async event=>{
   event.preventDefault();
   const note=form.elements.reason.value.trim();
   if(!note){message.textContent='회수 사유를 입력해 주세요.';form.elements.reason.focus();return;}
   if(button.disabled||!confirm('이 사고의 결재를 회수할까요?'))return;
   const viewer=actor();button.disabled=true;
   try{
    const result=await window.enlIncidentApi({action:'approval_recall',actor:viewer,incidentId:i.id,expectedVersion:i._syncVersion,approvalRound:i.executiveApproval.round,note});
    if(currentUser()?.id!==viewer.id||currentUser()?.role!==viewer.role)return;
    window.enlAcceptSavedIncident(result.incident);closeModal();renderShell(currentUser());
    alert('결재를 회수했습니다. 재발방지계획 및 조치에서 다시 확인할 수 있습니다.');
   }catch(err){message.textContent=error(err);}
   finally{button.disabled=false;}
  };
  return container;
 }
 const duties={author:'작성',both:'작성·확인',chief:'확인',safety:'검토',executive:'경영진',president:'최종결재'};
 const states={waiting:'순서 대기',queued:'발송 대기',sending:'요청 중',accepted:'솔라피 접수',failed:'접수 실패',unknown:'접수 여부 확인 필요',blocked:'발송 보류',invalid:'연락처 확인',cancelled:'요청 종료'};
 function setupKey(box){
  const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='간편로그인 등록 · 관리';
  b.onclick=()=>window.enlPasskeys.manage(currentUser());box.append(b);
 }
 function talkLog(box,i){
  const view=document.createElement('details');
  view.className='talk-panel';
  view.innerHTML='<summary>서명 알림톡 발송 현황</summary><div role="status"></div><button type="button" class="secondary">새로고침</button><small>솔라피 접수는 휴대폰 수신 완료를 보장하지 않습니다.</small>';
  box.append(view);
  const output=view.querySelector('div'),b=view.querySelector('button');
  async function load(){
   if(b.disabled)return;
   b.disabled=true;
   try{
    const {jobs}=await window.enlIncidentApi({action:'talk_log',actor:actor(),incidentId:i.id,expectedVersion:i._syncVersion});
    output.innerHTML=jobs.map(j=>'<div class="talk-person"><span>'+duties[j.stage]+' · '+e(j.recipient)+'</span><strong>'+e(states[j.state])+'</strong></div>').join('');
   }catch{output.textContent='사고를 다시 열어 최신 발송 내역을 확인하세요.'}
   finally{b.disabled=false}
  }
  b.onclick=load;view.ontoggle=()=>{if(view.open)load()};
 }
 function startTalk(box,i,msg,review,button,note){
  if(!review){
   msg.textContent='조치 승인 대기 · 재발방지조치 검토 화면에서 서명을 요청하세요.';
   return;
  }
  msg.remove();
  review.dataset.talkReview='';
  button.textContent='조치 승인 및 서명 요청';
  button.disabled=false;
  const viewer=actor(),base={actor:viewer,incidentId:i.id,expectedVersion:i._syncVersion};
  review.onsubmit=event=>{
   event.preventDefault();
   if(button.disabled||box.querySelector('.enl-talk-confirm[open]'))return;
   const opinion=note?.value.trim()||'';
   if(opinion.length>2000)return alert('검토 의견은 2,000자까지 입력하세요.');
   const dialog=document.createElement('dialog');
   dialog.className='enl-talk-confirm';
   dialog.setAttribute('aria-labelledby','enlTalkTitle');
   const site=window.ENLContracts?.site(i.siteId)?.site_name||window.siteById?.(i.siteId)?.name||window.ENL_SITE_DIRECTORY?.find(x=>x.id===i.siteId)?.name||i.siteId;
   dialog.innerHTML='<header><small>'+e(site)+' · 재발방지조치</small><h2 id="enlTalkTitle">전자서명을 요청하시겠습니까?</h2></header>'+
    '<div class="talk-body"><div data-recipients></div><div role="status"></div></div>'+
    '<div class="talk-actions"><button type="button" data-talk-cancel autofocus>취소</button></div>';
   box.append(dialog);
   const result=dialog.querySelector('[data-recipients]'),status=dialog.querySelector('[role=status]');
   const actions=dialog.querySelector('.talk-actions'),cancel=actions.firstElementChild;
   const live=()=>dialog.isConnected&&dialog.open&&review.isConnected&&currentUser()?.id===viewer.id&&currentUser()?.role===viewer.role;
   let saving=false;
   dialog.oncancel=ev=>{if(saving)ev.preventDefault()};
   dialog.onclose=()=>dialog.remove();
   cancel.onclick=()=>{if(!saving)dialog.close()};
   dialog.showModal();
   function lock(value){
    saving=value;
    dialog.querySelectorAll('button,input,select').forEach(el=>el.disabled=value);
   }
   async function preview(clerk){
    if(!live()||saving)return;
    actions.querySelector('[data-talk-start]')?.remove();
    result.replaceChildren();
    status.textContent='수신자 확인 중…';
    try{
     const {targets,clerks,duplicate,stamp}=await window.enlIncidentApi({...base,action:'talk_preview',clerk});
     if(!live())return;
     const first=targets.filter(u=>!['executive','president'].includes(u.stage));
     const exec=targets.filter(u=>u.stage==='executive'),last=targets.filter(u=>u.stage==='president');
     if(!stamp||![2,3].includes(first.length)||exec.length!==4||last.length!==1)throw Error('talk_roster');
     const choice=first.find(u=>u.stage==='author')?.key;
     const plan={...base,clerk:choice,stamp};
     const missing=targets.filter(u=>!u.valid);
     const person=u=>e(u.name)+' '+e(u.position);
     const row=u=>'<div class="talk-person"><span>'+duties[u.stage]+'</span><b>'+person(u)+'</b></div>';
     result.innerHTML=(clerks.length>1?'<label>작성 담당 서무<select>'+clerks.map(c=>'<option value="'+e(c.key)+'" '+(c.key===choice?'selected':'')+'>'+e(c.name)+'</option>').join('')+'</select></label>':'')+
      '<section><strong>지금 발송 · '+first.length+'명</strong>'+first.map(row).join('')+'</section>'+
      '<details><summary>서명 완료 후 자동 발송</summary>'+exec.concat(last).map(row).join('')+'</details>'+
      '<div class="talk-sequence">경영진 '+exec.length+'명 전원 승인 후 사장 최종결재</div>'+
      '<small>유료 알림톡 최대 '+targets.length+'건 · 검토 서명은 휴대폰에서 진행하세요.</small>'+
      missing.map((u,n)=>'<div class="talk-missing">'+person(u)+' · 번호 미등록'+(u.key.startsWith('hq:')?
       '<div><input type="tel" inputmode="tel" aria-label="'+e(u.name)+' 휴대폰 번호" placeholder="010-0000-0000" maxlength="13"><button type="button" data-contact="'+n+'">번호 저장</button></div>':'<br>근무자 등록에서 번호를 확인하세요.')+'</div>').join('');
     status.textContent=duplicate?'중복된 휴대폰 번호가 있어 발송할 수 없습니다. 근무자 등록에서 확인하세요.':'';
     const select=result.querySelector('select');
     if(select){select.onchange=()=>preview(select.value);if(clerk)select.focus({preventScroll:true})}
     result.querySelectorAll('[data-contact]').forEach(b=>b.onclick=async()=>{
      if(!live()||saving)return;
      const u=missing[Number(b.dataset.contact)],phone=b.previousElementSibling.value.replace(/[- ]/g,'');
      if(!/^010[0-9]{8}$/.test(phone))return alert('010으로 시작하는 11자리 휴대폰 번호를 입력하세요.');
      if(!confirm(u.name+' '+u.position+' 님의 사고 서명 알림톡 번호로 '+phone+'을 저장할까요? 이후 사고에도 사용됩니다.'))return;
      lock(true);
      try{await window.enlIncidentApi({...plan,action:'talk_contact',key:u.key,phone,confirm:true},20000)}
      catch{status.textContent='번호를 저장하지 못했습니다. 취소 후 수신자를 다시 확인하세요.';return}
      finally{lock(false)}
      await preview(choice);
     });
     if(duplicate||missing.length)return;
     const send=document.createElement('button');
     send.type='button';send.dataset.talkStart='';send.textContent='발송';
     actions.append(send);
     send.onclick=async()=>{
      if(!live()||saving||!send.isConnected)return;
      lock(true);send.textContent='발송 요청 중…';
      let saved;
      try{
       saved=await window.enlIncidentApi({...plan,action:'talk_start',count:targets.length,note:opinion,confirmPaid:true,confirmApproval:true},20000);
      }catch{
       send.remove();cancel.disabled=false;saving=false;cancel.textContent='닫기';
       status.textContent='발송 결과를 확인하지 못했습니다. 사고를 다시 열어 발송 현황과 수신자를 확인하세요.';
       status.scrollIntoView({block:'nearest'});return;
      }
      if(!live())return;
      dialog.close();
      window.enlAcceptSavedIncident(saved.incident);closeModal();renderShell(currentUser());
      alert('서명 알림톡 '+first.length+'건을 발송 대기열에 등록했습니다. 발송 현황에서 접수 결과를 확인하세요.');
      window.openUnifiedCorrectiveModal(i.id,currentUser());
     };
    }catch{
     status.textContent='수신자를 불러오지 못했습니다. 현장소장과 경영진 계정, 최신 조치 상태를 확인하세요.';
    }
   }
   preview();
  };
 }
 function openTalkLink(){
  const key='enl.incident.sign',match=location.hash.match(/^#incident-sign=([a-f0-9-]{36})$/);
  let token=match?.[1];
  try{
   if(token)sessionStorage.setItem(key,token);
   else token=sessionStorage.getItem(key);
  }catch{}
  if(!token)return;
  if(match&&/KAKAOTALK/i.test(navigator.userAgent))alert('패스키 서명은 카카오톡 메뉴에서 기본 브라우저로 열어 진행해 주세요. 본인 계정으로 로그인하면 해당 사고가 열립니다.');
  const timer=setInterval(async()=>{
   if(!document.querySelector('#userChip')||!window.enlIncidentApi||!window.openUnifiedCorrectiveModal||!currentUser?.())return;
   clearInterval(timer);
   const viewer=actor();
   try{
    const r=await window.enlIncidentApi({action:'talk_open',actor:viewer,token});
    await window.enlIncidentPullNow(false);
    if(currentUser()?.id!==viewer.id||currentUser()?.role!==viewer.role)return;
    if(!data.incidents.some(i=>i.id===r.id))throw Error();
    if(r.executive)window.enlOpenIncidentReview(r.id,false,currentUser());
    else window.openUnifiedCorrectiveModal(r.id,currentUser());
   }catch{alert('서명 요청을 열 수 없습니다. 수신자 본인 계정과 연결 상태를 확인하세요. 이미 처리·회수된 요청이나 7일이 지난 링크는 사용할 수 없습니다.')}
   finally{
    try{sessionStorage.removeItem(key)}catch{}
    if(match&&!/KAKAOTALK/i.test(navigator.userAgent)&&location.hash===match[0])history.replaceState(history.state,'',location.pathname+location.search);
   }
  },500);
 }
 openTalkLink();
 async function mountClosing(modal,box,i,u){
  if(i.status!=='approved'||i.corrective?.status!=='submitted'||!['field','safety'].includes(u.role))return;
  const viewer=actor(),version=i._syncVersion,id=i.id;
  const live=()=>box.isConnected&&viewer.id===actor().id&&viewer.role===actor().role;
  const msg=document.createElement('p');msg.className='closing-stage';msg.setAttribute('role','status');msg.textContent='서명 순서를 확인하고 있습니다.';box.append(msg);
  const review=modal.querySelector('#prev429ReviewForm');
  const button=review?.querySelector('#prev429Approve')||document.createElement('button');
  button.disabled=true;
  let route;
  try{({route}=await window.enlIncidentApi({action:'closing_status',actor:viewer,incidentId:id,expectedVersion:version}))}
  catch(err){if(live())msg.textContent='최신 서명 순서를 확인하지 못했습니다. 화면을 닫고 새로고침해 주세요.';return}
  if(!live()||!route)return;
  const {stage,canSign,hasChief,ready,substitute}=route;
  const duty=stage==='author'?(substitute?'현장소장 대행':'서무'):stage==='chief'?'현장소장':'안전관리자';
  const label={author:'작성',chief:'확인',safety:'검토'}[stage];
  const note=review?.querySelector('#prev429Review');
  if(!ready||!hasChief){
   msg.textContent=!ready?'조치 완료일과 증빙을 확인하세요. 빠진 항목은 안전관리자가 보완 요청할 수 있습니다.':'현장소장 계정이 지정되어야 서명을 시작할 수 있습니다.';
   return;
  }
  if(route.waiting){
   if(u.role==='safety')startTalk(box,i,msg,review,button,note);
   else msg.textContent='조치 제출 완료 · 안전관리자 승인 대기';
   return;
  }
  if(note&&!note.value)note.value=i.officialRecord?.signRequest?.approvalNote||'';
  if(!canSign){
   msg.textContent='작성·확인·검토 중 '+window.ENLApprovalSheet.activeMarks(i).length+'건 서명 완료 · 나머지 서명을 기다립니다.';
   if(review)button.hidden=true;
   return;
  }
  setupKey(box);
  msg.textContent=label+' 서명 대기 · '+duty;

  const text={author:'사고보고와 조치결과를 작성자로서 확인했습니다.',chief:'현장소장으로서 사고 내용과 재발방지조치 이행을 확인했습니다.',safety:'안전관리자로서 재발방지조치의 적정성을 검토했습니다. 작성·확인·검토 서명이 모두 완료되면 경영진에게 자동 발송합니다.'}[stage];
  msg.textContent='내 서명 차례 · '+label+' ('+duty+')';
  if(!review){
   button.type='button';button.className='primary';button.dataset.closingSign=stage;
   box.appendChild(button);
  }
  button.textContent=label+' 전자서명';
  button.disabled=false;
  const submit=async event=>{
   event?.preventDefault();
   if(button.disabled||!live())return;
   if(stage==='safety'&&!review){window.openUnifiedCorrectiveModal(id,currentUser());return}
   const opinion=note?.value.trim()||'';
   if(opinion.length>2000)return alert('검토 의견은 2,000자까지 입력하세요.');
   if(!confirm(text+'\n\n'+(substitute&&stage==='author'?'서무가 없어 소장이 작성합니다. 작성 후 확인 서명을 별도로 진행하세요.\n':'')+u.name+' 님의 패스키로 '+label+' 서명을 진행할까요?'))return;
   const controls=[button,note,review?.querySelector('#prev429Reject')].filter(Boolean);
   controls.forEach(b=>b.disabled=true);
   let ticket;
   try{
    ticket=await window.enlPasskeys.sign(u,{kind:'closing',id,version,stage,note:opinion});
    if(!live()||!ticket)return;
    const result=await window.enlIncidentApi({action:'closing_sign',actor:viewer,incidentId:id,expectedVersion:version,stage,note:opinion,passkeyTicket:ticket},20000);
    if(!live())return;
    window.enlAcceptSavedIncident(result.incident);closeModal();renderShell(currentUser());
    if(stage==='author'&&substitute){alert('작성 서명을 저장했습니다. 조치 이행 내용을 확인한 뒤 확인란에 별도로 서명해 주세요.');window.openUnifiedCorrectiveModal(id,currentUser())}
    else alert(result.incident.executiveApproval?.state==='pending'?'세 서명이 완료되어 경영진 4명에게 결재를 요청했습니다.':'서명을 저장했습니다. 나머지 서명이 완료되면 경영진에게 자동 발송됩니다.');
   }catch(err){
    if(live())alert(!ticket?window.enlPasskeys.message(err):'서명 결과를 확인하지 못했습니다. 새로고침 후 최신 문서와 결재 순서를 확인하세요.');
   }finally{controls.forEach(b=>b.disabled=false)}
  };
  if(review)review.onsubmit=submit;else button.onclick=submit;
 }
 async function decide(i,decision,button){
  const note=decision==='reject'?prompt('반려 사유를 입력해 주세요.'):'';if(decision==='reject'&&!note?.trim())return;
  if(!confirm(decision==='approve'?'사고보고와 재발방지조치를 확인하고 결재할까요?':'반려하고 안전관리자에게 재검토를 요청할까요?'))return;
  button.disabled=true;const requestActor=actor();
  try{
    let passkeyTicket;
    try{passkeyTicket=await window.enlPasskeys.sign(currentUser(),{id:i.id,version:i._syncVersion,round:i.executiveApproval.round,decision,note:note||''})}
    catch(e){alert(window.enlPasskeys.message(e));return}
    if(currentUser()?.id!==requestActor.id||!button.isConnected)return;
    const r=await window.enlIncidentApi({action:'executive_decide',passkeyTicket,incidentId:i.id,expectedVersion:i._syncVersion,approvalRound:i.executiveApproval.round,actor:requestActor,decision,note:note||''});if(currentUser()?.id!==requestActor.id)return;window.enlAcceptSavedIncident(r.incident);closeModal();renderShell(currentUser());alert(r.incident.status==='closed'?'사장 최종결재가 완료되어 종결되었습니다. 문서번호: '+r.incident.officialRecord.documentNumber:decision==='reject'?'안전관리자에게 재검토를 요청했습니다.':r.incident.executiveApproval.stage==='president'?'경영진 결재가 모두 완료되어 사장 최종결재를 요청했습니다.':'결재를 완료했습니다. 다른 경영진의 결재를 기다립니다.');}catch(err){alert(error(err));}finally{button.disabled=false;}
 }
 async function printDocument(i){
  if(!canPrintFinal(i,currentUser?.()))return alert('이 종결보고서를 출력할 권한이 없습니다.');
  const win=window.open('','_blank');if(!win)return alert('팝업을 허용한 뒤 다시 눌러 주세요.');win.document.body.textContent='서버의 종결 기록을 불러오는 중입니다.';
  try{
   const viewer=actor();
   const r=await window.enlIncidentApi({action:'final_document',incidentId:i.id,actor:viewer}),record=r.incident;
   const reads=await window.enlIncidentReaderList?.(i.id,{force:true}).catch(()=>null);
   if(viewer.id!==currentUser()?.id||viewer.role!==currentUser()?.role)throw new Error('로그인 계정이 변경되었습니다.');
   const report=window.enlCumulativeReportHtml(record);
   win.document.open();win.document.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+e(r.documentNumber||'기존 종결 사고기록')+'</title><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:14px/1.6 Arial,"Malgun Gothic",sans-serif;color:#182f42;margin:20px;overflow-wrap:anywhere}h1{font-size:24px}h3{font-size:17px;background:#eaf3fa;padding:8px}.report410-record-row{display:grid;grid-template-columns:145px 1fr;border-bottom:1px solid #d9e2e9;padding:7px;white-space:pre-wrap}.report410-record-row b{padding-right:12px}.report410-stage{margin:18px 0}.report410-section{margin:12px 0}.report410-section-head{font-weight:bold;padding:5px 0;border-bottom:2px solid #a8baca;break-after:avoid}.report410-grid{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}.report410-wide{grid-column:1/-1}.lbl,.report410-check{display:block;margin:6px 0;break-inside:avoid}.lbl>span,.report410-check>span{display:block;font-size:12px;font-weight:bold;color:#486275}.report410-read-value{white-space:pre-wrap;padding:4px 0;border-bottom:1px solid #d9e2e9;min-height:25px}.report410-record-row{break-inside:avoid}.report410-cost-value,.inc411-cost-fact th,.inc411-cost-fact td{font-weight:700}small{font-size:12px}@media screen and (max-width:500px){body{margin:12px}.report410-grid{display:block}.report410-record-row{grid-template-columns:105px 1fr}}img{max-width:100%;max-height:220mm;object-fit:contain}table{width:100%;border-collapse:collapse}th,td{border:1px solid #b8c8d5;padding:8px;text-align:left}tr,img{break-inside:avoid}button{padding:12px;margin:4px;cursor:pointer}.attach-open411,.attach-remove411,iframe{display:none}.attach-grid411{display:block}.attach-card411{margin:10px 0}.attach-file411{border:1px solid #ddd;padding:8px}@media print{body{margin:0}.print-tools{display:none}h3{break-after:avoid}a{color:inherit}}'+(window.ENLApprovalSheet?.css||'')+'</style></head><body><div class="print-tools"><button id="print" disabled>사진 불러오는 중</button><p>인쇄 대상에서 PDF 저장을 선택하세요. PDF 첨부파일은 원본 파일을 별도로 확인해 주세요.</p></div>'+signatures(record,reads)+'<h1>이앤엘 사고 종결보고서</h1><p>문서번호: '+e(r.documentNumber||'기존 종결기록 (자동채번 시행 전)')+'<br>종결일시: '+e(time(record.closedAt))+'</p>'+report+'<p>이 문서는 '+(r.archived?'최종 결재 당시 보존된 기록':'기존 종결 기록')+'을 출력한 것입니다.</p></body></html>');win.document.close();win.document.getElementById('print').onclick=()=>win.print();
   try{window.ENLApprovalSheet.fillInk(win.document,r.ink)}
   catch{win.document.body.textContent='자필서명을 불러오지 못해 인쇄를 보류했습니다. 이 창을 닫고 보고서를 다시 열어 주세요.';return}
   const all=[...(record.photos||[]),...(record.supplement?.attachments||[]),...(record.corrective?.afterPhotos||[])];
   // Hydrate protected images using the same authorized signing service as the app.
   const paths=all.filter(x=>x&&typeof x==='object'&&x.path).map(x=>x.path);
   const urls=paths.length?await signAttachments(paths):{};
   const groups={photos:record.photos||[],supplement:record.supplement?.attachments||[],action:record.corrective?.afterPhotos||[]};
   for(const group of win.document.querySelectorAll('[data-report-files]')){const all=groups[group.dataset.reportFiles]||[];const cards=[...group.querySelectorAll('.attach-card411')];
   cards.forEach((card,n)=>{const file=all[n];if(!file)return;const url=typeof file==='string'?file:(urls[file.path]||file.dataUrl||file.url);const kind=window.enlAttachmentKind?.(file)||(file.mime==='application/pdf'||/\.pdf(?:[?#]|$)/i.test(file.name||url||'')?'pdf':'image');card.textContent='';if(url&&kind==='image'){const img=win.document.createElement('img');img.src=url;img.alt=file.name||'첨부사진';img.onerror=()=>{card.textContent=(file.name||'첨부사진')+': 이미지를 불러오지 못했습니다.'};card.appendChild(img)}else{card.textContent=(file.name||'첨부파일')+(kind==='file'?' (첨부 원본 별도 확인)':kind==='pdf'?' (PDF 원본 별도 확인)':' (이미지를 불러오지 못했습니다.)')}});}
   const images=[...win.document.images],print=win.document.getElementById('print');
   const readiness=win.document.createElement('p');readiness.setAttribute('role','status');win.document.querySelector('.print-tools').appendChild(readiness);
   const updatePrint=()=>{
    if(win.closed)return;
    const failed=images.some(img=>img.complete&&!img.naturalWidth),ready=images.every(img=>img.complete&&img.naturalWidth>0);
    print.disabled=!ready;print.textContent=ready?'인쇄 / PDF로 저장':failed?'이미지를 불러오지 못했습니다':'사진 불러오는 중';
    readiness.textContent=failed?'서명이나 사진이 누락되지 않도록 인쇄를 보류했습니다. 이 창을 닫고 보고서를 다시 열어 주세요.':ready?'':'서명과 사진을 모두 불러온 뒤 인쇄할 수 있습니다.';
   };
   images.forEach(img=>{img.addEventListener('load',updatePrint);img.addEventListener('error',updatePrint)});updatePrint();
  }catch(err){win.document.body.textContent='종결 기록을 불러오지 못했습니다. '+error(err)}
 }
 window.enlPrintFinalDocument=printDocument;
 const labels={preparing:'승인대기',required:'결재필요',scheduled:'결재대기',tracking:'결재대기',signed:'결재완료',completed:'결재완료'};
 const pendingReview=i=>i?.status==='approved'&&i.corrective?.status==='approved'&&i.executiveApproval?.state==='pending';
 const awaitingSafety=i=>!!i&&!i.bulkInvalidation?.active&&['reported','supplement','supplement_submitted','approved'].includes(i.status)&&!pendingReview(i);
 const canPrintFinal=(i,u)=>i?.status==='closed'&&u?.active!==false&&(['manager','executive','safety','final'].includes(u?.role)||(u?.role==='field'&&['현장소장','파트장','서무'].includes(u.position||u.jobTitle)&&!!u.siteId&&String(i.siteId)===String(u.siteId)));
 function badge(kind){
  const label=labels[kind];
  const detail=kind==='signed'?'본인 결재 완료':kind==='completed'?'최종결재 완료':label;
  return '<span class="exec-required-badge" data-exec-kind="'+kind+'" aria-label="'+detail+'" title="'+detail+'">'+label.slice(0,2)+'<br>'+label.slice(2)+'</span>';
 }
 function markApprovalRows(root,kinds){
  const selector=kinds.size?'button[data-inc-id],button[data-safety-inc],button[data-reader-open],button[data-stats-inc],button[data-lifecycle-open],[data-prev-card]':'[data-exec-mark]';
  for(const row of root.querySelectorAll(selector)){
   const id=row.dataset.incId||row.dataset.safetyInc||row.dataset.readerOpen||row.dataset.statsInc||row.dataset.lifecycleOpen||row.dataset.prevCard;
   const kind=kinds.get(id),old=row.querySelector('.exec-required-badge');
   if(row.dataset.execMark===kind&&old?.dataset.execKind===kind)continue;
   old?.remove();row.toggleAttribute('data-exec-required',kind==='required');
   if(kind){
    row.dataset.execMark=kind;
    let slot=row;
    if(row.dataset.lifecycleOpen)slot=row.firstElementChild||row;
    else if(!row.dataset.safetyInc)slot=row.querySelector('.inc411-card-side,.reader414-state,.state,.prev429-meta')||row;
    slot.insertAdjacentHTML('beforeend',badge(kind));
   }else delete row.dataset.execMark;
  }
 }
 function updateApprovalIndicators(root,u){
  const executive=u?.role==='executive'&&u.active!==false,safety=u?.role==='safety'&&u.active!==false;
  const list=[],waiting=[],kinds=new Map();
  const reader=['manager','final'].includes(u?.role)&&u.active!==false;
  if(executive||safety||reader)for(const i of data.incidents||[]){
   if(i.bulkInvalidation?.active)continue;
   const a=i.executiveApproval,id=String(i.id);
   if(i.status==='closed'&&a?.state==='approved'){kinds.set(id,'completed');continue;}
   if(executive&&awaitingSafety(i)){kinds.set(id,'preparing');continue;}
   if(!pendingReview(i))continue;
   const plan=policy().describe(a);
   if(!plan.valid)continue;
   let kind;
   if(executive&&plan.approved(u.id)){kinds.set(id,'signed');continue;}
   if(safety||reader)kind='tracking';
   else if(policy().canDecide(a,u.id))kind='required';
   else if(plan.stage==='parallel'&&plan.president.id===u.id&&!plan.approved(u.id))kind='scheduled';
   else continue;
   kinds.set(id,kind);
   (kind==='scheduled'?waiting:list).push(i);
  }
  const outstanding=list.length+waiting.length;
  const tab=document.querySelector('.shell411-nav [data-shell-view="approval-wait"]');
  if(tab){
   const total=executive?outstanding:0;
   let number=tab.querySelector('.exec-tab-count');
   if(total){
    if(!number){number=document.createElement('span');number.className='exec-tab-count';number.setAttribute('aria-hidden','true');tab.appendChild(number);}
    if(number.textContent!==String(total))number.textContent=String(total);
    tab.dataset.execCount=String(total);
    tab.setAttribute('aria-label','결재 대기, 결재필요 '+list.length+'건, 결재대기 '+waiting.length+'건');
   }else if(number||tab.hasAttribute('data-exec-count')){
    number?.remove();delete tab.dataset.execCount;tab.removeAttribute('aria-label');
   }
  }
  markApprovalRows(root,kinds);

 }
 // The PDF gets the full sheet directly. Only the live modal has a disclosure.
 function mountDecisionToggle(box,modal,i){
  const decisions=box.querySelector('.enl-approval486-decisions');
  if(!decisions)return;
  const button=document.createElement('button'),count=document.createElement('span');
  button.type='button';button.className='enl-approval486-toggle';
  decisions.id='enl-incident-executives';
  button.setAttribute('aria-controls',decisions.id);
  const cells=decisions.querySelectorAll('[data-approval-person]');
  const signed=[...cells].filter(cell=>cell.querySelector('time')&&!cell.querySelector('.rejected,.enl-approval486-reject')).length;
  count.textContent=decisions.querySelector('.rejected,.enl-approval486-reject')?'반려':signed+' / '+cells.length+'명 승인';
  button.append('경영진 결재',count);
  button.setAttribute('aria-expanded',String(modal.dataset.expandedExecutives===String(i.id)));
  button.onclick=()=>{
   const open=button.getAttribute('aria-expanded')!=='true';
   button.setAttribute('aria-expanded',String(open));
   if(open)modal.dataset.expandedExecutives=String(i.id);
   else delete modal.dataset.expandedExecutives;
  };
  decisions.before(button);
 }
 function decorate(){
  queued=false;const u=currentUser?.(),root=document.querySelector('#view');
  if(root)updateApprovalIndicators(root,u);
  if(!u)return;
  const modal=document.querySelector('#modalRoot .modal');if(!modal)return;
  const id=modal.dataset.incidentView||modal.dataset.cumulativeIncident||modal.dataset.wf440Incident||modal.querySelector('[data-lifecycle-final]')?.dataset.lifecycleFinal;
  const i=(data.incidents||[]).find(x=>String(x.id)===String(id));if(!i)return;
  showTransferNotice(modal,i);
  const sig=i.id+':'+i._syncVersion+':'+u.id;
  if(modal.dataset.executiveSignature===sig){
   // Comments and revision history can mount after the report.
   const footer=modal.querySelector(':scope > [data-approval-decisions]');
   if(footer&&footer.nextElementSibling)modal.appendChild(footer);
   return;
  }
  modal.dataset.executiveSignature=sig;
  modal.querySelector('[data-executive-record]')?.remove();const box=document.createElement('section');box.dataset.executiveRecord='';box.className='panel';const a=i.executiveApproval;
  async function showInk(){
   const current=()=>box.isConnected&&modal.dataset.executiveSignature===sig&&currentUser()?.id===u.id&&currentUser()?.role===u.role;
   try{
    const r=await window.enlIncidentApi({action:'incident_ink',actor:actor(),incidentId:i.id});
    if(current())window.ENLApprovalSheet.fillInk(box,r.ink);
   }catch{
    if(!current())return;
    for(const slot of box.querySelectorAll('[data-ink-ref]'))if(!slot.querySelector('img'))slot.textContent='서명 조회 실패';
    const retry=document.createElement('button');retry.textContent='자필서명 다시 불러오기';
    retry.onclick=()=>{retry.remove();if(current())showInk()};box.append(retry);
   }
  }
  box.innerHTML=signatures(i)+(a?'<h3>'+(a.state==='pending'?stageLabel(a):a.state==='rejected'?'경영진 반려 / 안전관리자 재검토':a.state==='recalled'?'재발방지조치 확인 대기':'경영진 결재 완료')+'</h3>'+(a.state==='pending'&&policy().describe(a).stage==='parallel'?'<p>경영진 '+policy().describe(a).parallel.length+'명 결재 후 사장 최종결재</p>':'')+(a.rejection&&a.state==='rejected'?'<p>반려 사유: '+e(a.rejection.note)+'</p>':''):'')+(i.officialRecord?.documentNumber?'<p>문서번호: <b>'+e(i.officialRecord.documentNumber)+'</b></p>':'');
  mountDecisionToggle(box,modal,i);
  if(u.role==='safety'&&u.active!==false&&pendingReview(i))box.appendChild(recallControl(i));
  if(u.role==='safety'&&i.officialRecord?.signRequest?.cycle)talkLog(box,i);
  modal.querySelector('[data-approval-decisions]')?.remove();
  if(u.role==='executive'&&u.active!==false&&pendingReview(i)&&policy().canDecide(a,u.id)){
   setupKey(box);
   const footer=document.createElement('footer');footer.dataset.approvalDecisions='';footer.setAttribute('aria-label','사고보고 결재');
   for(const [d,label] of [['approve',policy().describe(a).stage==='president'?'사장 최종결재':'결재 승인'],['reject','반려']]){const b=document.createElement('button');b.textContent=label;b.className=d==='approve'?'primary':'secondary';b.type='button';b.onclick=()=>decide(i,d,b);footer.appendChild(b)}
   modal.appendChild(footer);
  }
  if(u.role==='executive'&&awaitingSafety(i)){const p=document.createElement('p');p.textContent='사고보고와 재발방지조치에 대한 안전관리자 승인 후 결재할 수 있습니다.';box.appendChild(p)}
  if(canPrintFinal(i,u)){const b=document.createElement('button');b.dataset.finalPdf='';b.textContent=u.role==='field'?'종결사고 결재본 PDF 출력':'종결보고서 PDF 출력';b.onclick=()=>printDocument(i);box.appendChild(b)}
  if((i.acknowledgements||[]).length){const old=document.createElement('details');old.dataset.priorApprovals='';old.innerHTML='<summary>과거 결재기록 (읽기 전용)</summary>'+i.acknowledgements.map(s=>'<p>'+e(s.name)+' / '+e(s.ackAt||s.readAt||'')+'</p>').join('');box.appendChild(old)}
  if(box.childNodes.length){const head=modal.querySelector('.modal-head');if(head)head.insertAdjacentElement('afterend',box);else modal.prepend(box);refreshReads(modal,i.id);mountClosing(modal,box,i,u);if(box.querySelector('[data-ink-ref]'))showInk();}
 }
 const style=document.createElement('style');style.textContent='[data-executive-record]{min-width:0;max-width:100%;box-sizing:border-box}[data-executive-record]>h3{font-size:14px}[data-executive-record]>p{font-size:12px}[data-executive-record] .closing-stage{font-size:15px;font-weight:700;color:#145486;background:#eaf5ff;border-left:4px solid #347fb9;padding:9px 12px;margin:10px 0;line-height:1.5;overflow-wrap:anywhere}[data-executive-record] [data-closing-sign]{margin:0;width:100%}[data-executive-record] button{min-height:44px;margin:5px;max-width:100%;white-space:normal}';
 style.textContent+=`
 [data-executive-record] .talk-panel{margin:12px 0;padding:12px;background:#f6faff;border:1px solid #c4dbed;border-radius:12px;color:#193c5c;font-size:14px;line-height:1.55;overflow-wrap:anywhere;scroll-margin:80px}
 .talk-panel summary{font-weight:750;color:#145486;cursor:pointer;padding:6px 0;margin:0}
 .talk-panel .talk-person{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 8px;border-bottom:1px solid #d8e4ef;padding:8px 0}
 .talk-panel strong{font-size:13px;white-space:nowrap}
 [data-executive-record] .talk-panel button{max-width:100%;width:100%;box-sizing:border-box;margin:6px 0;min-height:44px;font-size:16px}
 .talk-panel [role=status]:last-child{color:#9c321d}
 .talk-panel small{display:block}
 #prev429ReviewForm[data-talk-review] .modal-actions>button{font-size:15px;min-height:46px;line-height:1.4;word-break:keep-all}
 .enl-talk-confirm{position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(430px,calc(100vw - 28px));max-width:none;max-height:90vh;max-height:calc(100dvh - 32px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));padding:0;background:#fff;border:1px solid #c2d6e5;border-radius:18px;box-shadow:0 18px 65px #102e5140;color:#183956;font-size:15px;line-height:1.55;word-break:keep-all;overflow-wrap:anywhere;text-align:left}
 .enl-talk-confirm[open]{display:flex;flex-direction:column}
 .enl-talk-confirm::backdrop{background:rgba(8,32,57,.48)}
 .enl-talk-confirm header{padding:20px 20px 12px;flex:none}
 .enl-talk-confirm header small{color:#15639b;font-weight:700;font-size:14px}
 .enl-talk-confirm header h2{margin:5px 0 0;font-size:clamp(17px,4.8vw,20px);line-height:1.4;letter-spacing:-.035em;color:#102e4b}
 .enl-talk-confirm .talk-body{overflow-y:auto;overscroll-behavior:contain;min-height:0;padding:0 20px}
 .enl-talk-confirm section{background:#f3f8fd;border:1px solid #c9ddeb;padding:12px 14px;border-radius:12px}
 .enl-talk-confirm section strong{display:block;margin:0 0 5px;color:#105a8d;font-size:14px}
 .enl-talk-confirm .talk-person{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:2px 8px;padding:6px 0;font-size:15px}
 .enl-talk-confirm .talk-person+.talk-person{border-top:1px solid #dbe7f0}
 .enl-talk-confirm .talk-person span{font-size:14px;color:#496079}
 .enl-talk-confirm details{margin:12px 0 0}
 .enl-talk-confirm summary{cursor:pointer;font-weight:700;color:#125b90;padding:6px 0}
 .enl-talk-confirm .talk-sequence{font-size:14px;margin-bottom:10px}
 .enl-talk-confirm .talk-body small{display:block;color:#526a80;font-size:13px}
 .enl-talk-confirm .talk-missing,.enl-talk-confirm [role=status]:not(:empty){margin-top:10px;color:#a02c20;font-size:14px}
 .enl-talk-confirm .talk-missing>div,.enl-talk-confirm .talk-actions{display:flex;gap:8px}
 .enl-talk-confirm .talk-actions{flex:none;padding:18px 20px 20px}
 .enl-talk-confirm input,.enl-talk-confirm select{min-width:0;width:100%;min-height:44px;font-size:16px;box-sizing:border-box;margin:4px 0 10px}
 [data-executive-record] .enl-talk-confirm button{flex:1;margin:0;padding:9px 12px;border-radius:10px;border:1px solid #b8cddd;background:#f5f8fc;color:#234867;line-height:1.35;font-weight:700;font-size:16px;box-shadow:none}
 [data-executive-record] .enl-talk-confirm [data-contact]{flex:none;font-size:14px;margin:4px 0 10px}
 [data-executive-record] .enl-talk-confirm [data-talk-start]{background:#12724c;color:#fff;border-color:#12724c;flex:1.5}
 [data-executive-record] .enl-talk-confirm button:hover:not(:disabled){filter:brightness(.94)}
 .enl-talk-confirm button:disabled{opacity:.6}
 @media(max-width:360px),(max-height:480px){.enl-talk-confirm header,.enl-talk-confirm .talk-actions{padding:12px}.enl-talk-confirm .talk-body{padding:0 12px}}
 @media print{.enl-talk-confirm[open]{display:none}}

 
 [data-executive-record] details:has([data-approval-recall])>summary{cursor:pointer;font-weight:700;padding:12px 0;color:#254d73}
 [data-approval-recall] label{display:block}[data-approval-recall] input{display:block;box-sizing:border-box;width:100%;min-height:42px}
 .enl-transfer-notice{box-sizing:border-box;width:min(420px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;padding:24px;border:1px solid #b8ccdc;border-radius:16px;box-shadow:0 18px 60px #173b6640;color:#173b66;background:#fff}
 .enl-transfer-notice::backdrop{background:#173b6659}.enl-transfer-notice h3{margin:0 0 14px;font-size:18px}.enl-transfer-notice p{margin:0 0 20px;font-size:16px;line-height:1.7;word-break:keep-all}.enl-transfer-notice button{width:100%;min-height:44px}
 @media print{.enl-transfer-notice{display:none}}

 .exec-tab-count{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 3px;margin-left:5px;border-radius:999px;background:#b4232c;color:#fff;font:bold 12px/1 Arial,sans-serif;vertical-align:middle;box-sizing:border-box}
 .shell411-nav button[data-exec-count]>.enl424-nav-dot{display:none}
 #view [data-exec-mark]{--exec-accent:#626b75;--exec-line:#a3acb4;--exec-bg:#f7f8fa;border:2px solid var(--exec-line);background:var(--exec-bg)}
 #view [data-exec-mark="required"]{--exec-accent:#b4232c;--exec-line:#b4232c;--exec-bg:#fff8f8}
 #view [data-exec-mark="signed"],#view [data-exec-mark="completed"]{--exec-accent:#187548;--exec-line:#a8cdb9;--exec-bg:#f5fbf7}
 #view [data-exec-mark]:focus-visible{outline:3px solid #204e79;outline-offset:2px}
 #view .exec-required-badge{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;flex:none;width:36px;height:36px;border-radius:50%;padding:0;background:var(--exec-accent);color:white;font-size:11px;font-weight:800;line-height:1.15;text-align:center;vertical-align:middle;white-space:nowrap}
 .inc411-card[data-exec-mark]>.inc411-card-side{display:grid;justify-items:end;align-items:center;gap:6px}
 @media(max-width:720px){
  .inc411-card[data-exec-mark]{grid-template-columns:minmax(0,1fr) auto}
  .inc411-card[data-exec-mark]>.inc411-card-side{grid-column:2;grid-row:1;min-width:0}
  .inc411-card[data-exec-mark]>.inc411-card-main{grid-column:1/-1}
 }
 .shell411-recent button[data-exec-mark]{grid-template-columns:115px minmax(0,1fr) auto auto;grid-template-areas:'meta main status approval'}
 .shell411-recent button>.exec-required-badge{grid-area:approval;justify-self:end}
 @media(max-width:700px){.shell411-recent button[data-exec-mark]{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:'meta approval' 'main main' 'status status'}}
 .stats426-drill-row .state .exec-required-badge{margin-left:4px}
 `;document.head.appendChild(style);
 const queue=()=>{if(!queued){queued=true;requestAnimationFrame(decorate)}};window.addEventListener('enl-incident-saved',queue);window.addEventListener('enl-incidents-pulled',queue);new MutationObserver(queue).observe(document.body,{childList:true,subtree:true});queue();
})();
