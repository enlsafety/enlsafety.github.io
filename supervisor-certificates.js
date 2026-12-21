(() => {
  'use strict';
  const M=window.enlSupervisorTrainingModel;
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const button=(text,run,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=run;return b;};
  const when=d=>new Date(d).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
  window.enlSupervisorCertificates=(root,user,api,site,hooks)=>{
    let model,selectedId,busy=false,dirty=false,editor,showStage,editorGuide;
    const evidence=window.enlDocumentEvidence;
    const active=()=>hooks.isCurrent()&&root.isConnected;
    const setBusy=v=>{busy=v;if(active())hooks.busy(v);};
    const setDirty=v=>{dirty=v;if(active())hooks.dirty(v);};
    const editable=()=>['field','safety'].includes(user.role)&&(user.role==='safety'||site.active!==false);
    const canChange=()=>!busy&&(!dirty||confirm('저장하지 않은 교육수료증 변경사항이 있습니다. 이동할까요?'));
    const errorText=e=>({appointment_changed:'임명장이 변경되었습니다. 최신 자료를 불러온 뒤 대상자와 임명일을 확인해 주세요.',certificate_changed:'다른 사용자가 수료증을 수정했습니다. 최신 자료를 불러와 주세요.',folder_changed:'사업장 폴더가 변경되었습니다. 최신 자료를 불러와 주세요.',invalid_completion_date:'수료일은 임명일 이후부터 오늘까지의 실제 날짜로 입력해 주세요.',invalid_training_details:'교육방식과 0시간을 초과하는 교육시간을 입력해 주세요.',photo_required:'교육수료증 출력물 사진을 첨부해 주세요.',photo_review_required:'저장된 수료증 출력물 사진과 수료일을 확인한 후 승인해 주세요.',forbidden:'이 자료를 수정할 권한이 없습니다.'}[e.message]||'처리 결과를 확인하지 못했습니다. 최신 자료를 불러와 저장 여부를 확인해 주세요.');
    async function load(id=selectedId){
      setBusy(true);root.replaceChildren(el('p','교육수료증과 임명일을 불러오는 중입니다.','org-status'));
      try{
        const result=await api({action:'platform_org_certificate_list',siteId:site.site_id});
        if(!active())return;
        model=result;site=result.site;selectedId=result.appointments.some(a=>a.document_id===id)?id:result.appointments[0]?.document_id;
        setDirty(false);setBusy(false);render();
      }catch(e){if(active())root.replaceChildren(el('p','교육수료증을 불러오지 못했습니다.','org-status'),button('다시 불러오기',()=>load(id)));}
      finally{setBusy(false);}
    }
    function warningBox(warning){
      const box=el('div',null,'cert-timing-warning');box.setAttribute('role','alert');
      box.append(el('strong','교육기한 경과 안내'),el('p','교육기한 ('+warning.deadline+')이 지난 뒤 수료한 것으로 확인됩니다. 다음부터는 임명일을 기준으로 매 1년 이내에 교육을 이수해 주세요.'),el('p','입력한 수료일: '+warning.completedOn+' / 안전관리자 승인 후 이 안내는 사라집니다.'));
      return box;
    }
    const thumbnail=(photo,caption)=>evidence.preview(photo,caption);
    function render(){
      root.replaceChildren();root.classList.add('cert-content');
      const toolbar=el('div',null,'cert-toolbar'),label=el('label','관리감독자'),pick=el('select');
      pick.setAttribute('aria-label','교육수료증 관리감독자 선택');
      for(const a of model.appointments)pick.add(new Option(a.appointment.name+' / '+a.appointment.position+' / 임명일 '+a.appointment.date,a.document_id,false,a.document_id===selectedId));
      pick.onchange=()=>{const id=pick.value;pick.value=selectedId;if(canChange()){selectedId=id;setDirty(false);render();}};
      const actions=el('div',null,'cert-actions');
      label.append(pick);toolbar.append(label,actions);root.append(toolbar);
      const refresh=button('새로고침',()=>{if(canChange())load(selectedId);});actions.append(refresh);
      if(!model.appointments.length){pick.disabled=true;root.append(el('p','등록된 관리감독자 임명장이 없습니다. 「02. 관리감독자 임명장」에서 성명과 임명일을 먼저 저장해 주세요.','org-status'));return;}
      const a=model.appointments.find(a=>a.document_id===selectedId),data=a.appointment;
      const all=model.records.filter(r=>r.appointment_id===a.document_id),today=model.today,current=M.current(data.date,today);
      if(!current){root.append(el('p','임명일을 확인할 수 없습니다. 임명장을 확인해 주세요.','org-status'));return;}
      const add=button('교육수료증 등록',()=>{if(canChange()){setDirty(false);showEditor(a);}},'org-primary');
      add.disabled=!editable()||data.date>today;
      const submitted=all.filter(r=>M.matches(r,data)),approval=M.submissionState(data,all);
      const layout=el('div',null,'org-chart-view'),header=el('div',null,'org-chart-header'),detail=el('div',null,'org-chart-detail');
      const workflow=el('section',null,'org-workflow');
      workflow.setAttribute('aria-label','교육수료증 진행 순서');
      const {guidance,flow,card,show}=evidence.sequence(workflow,'교육수료증',
        ['관리감독자 선택','교육방식·수료일·교육시간 입력','수료증 사진 첨부','수료증 제출','안전관리자 승인'],'현장 업무는 4단계 수료증 제출까지입니다.');
      editorGuide=guidance;
      flow.classList.add('cert-flow');
      const pending=submitted.find(r=>r.event!=='approve');
      const confirm=button(pending&&user.role==='safety'?'제출본 검토':'확인완료',()=>{if(pending&&canChange())openRecord(pending);},'org-primary');
      confirm.disabled=user.role!=='safety'||!pending;
      if(approval==='approved')evidence.mark(confirm,true,'확인완료');
      const owner='현장 / 안전관리자';
      card(1,owner,'register',add);
      card(2,owner,'input');
      card(3,owner,'input');
      card(4,owner,'input');
      card(5,'안전관리자','approve',confirm);
      header.append(toolbar);
      // Keep additional courses available while the sequence follows the selected submission.
      if(submitted.length)header.append(add);
      layout.append(header,workflow,detail);root.replaceChildren(layout);
      showStage=(completed,canAct,editing=false,historic=false)=>{
        show(completed,{historic});
        confirm.hidden=editing||confirm.disabled;
        for(const item of flow.children){
          item.dataset.actionState=!item.hidden&&canAct?'required':'general';
        }
      };
      const canReview=pending&&user.role==='safety';
      const register=!submitted.length&&!add.disabled;
      showStage(approval==='approved'?5:pending?4:0,canReview||register);
      let instruction='모든 제출본의 승인이 끝났습니다.';
      if(canReview)instruction='제출본 검토를 눌러 수료증 사진과 교육 내용을 확인하세요.';
      else if(pending)instruction='수료증을 제출했습니다. 안전관리자 확인 대기 중입니다.';
      else if(register)instruction='관리감독자를 확인한 뒤 교육수료증 등록을 누르세요.';
      else if(!submitted.length)instruction=data.date>today?'임명일부터 수료증을 등록할 수 있습니다.':'현장 담당자 또는 안전관리자의 등록을 기다리고 있습니다.';
      evidence.guide(layout,guidance,canReview?confirm:register?add:null,instruction);
      const overview=el('section',null,'cert-overview');
      const currentRecords=M.summary(data,all,current,today).certificates,totals=M.totals(currentRecords);
      const total=el('div',null,'cert-totals');
      total.append(el('strong','현재 기간 등록 '+totals.hours+'시간 / 승인 '+totals.approvedHours+'시간'),el('span',approval==='approved'?'✓ 서류 승인 완료':approval==='pending'?'서류 승인 대기':'미제출',approval==='approved'?'cert-state cert-approved':'cert-state'));
      overview.append(total,el('p','교육기간 '+current.start+' ~ '+current.end+' / '+currentRecords.length+'건','cert-period'));
      if(totals.unknown)overview.append(el('p','시간 미입력 '+totals.unknown+'건은 합계에서 제외됩니다.','org-status'));
      if(submitted.length&&!currentRecords.length)overview.append(el('p','현재 교육기간의 수료증은 미등록입니다. 서류 승인과 교육기한은 별도로 확인하세요.','cert-cycle-note'));
      detail.append(overview);
      const guide=el('details',null,'cert-help');guide.append(el('summary','등록 안내'));
      guide.append(el('p','같은 교육의 수료증은 사진 여러 장을 함께 올리세요. 날짜나 교육방식이 다르면 각각 등록하세요.','cert-guidance'));
      guide.append(el('p','사진 장수와 관계없이 교육시간은 한 번만 합산합니다. 현재 임명된 모든 관리감독자의 제출 수료증을 승인하면 서류 목록의 교육수료증에 녹색 체크가 표시됩니다. 교육기한은 별도로 확인합니다.','cert-footnote'));
      guide.append(el('p','등록 상태는 교육시간 충족 여부의 최종 판정이 아닙니다. 교육시간과 감면 적용 여부는 수료증 내용으로 확인해 주세요.','cert-footnote'));
      const source=el('a','교육주기 안내 (고용노동부)');source.href='https://1350.moel.go.kr/rtmview.do?id=1000261996';source.target='_blank';source.rel='noopener noreferrer';guide.append(source);detail.append(guide);
      const list=el('section',null,'cert-records');list.append(el('h3','등록된 교육수료증'));
      const records=all.filter(r=>M.matches(r,data)).sort((a,b)=>b.completed_on.localeCompare(a.completed_on));
      if(!records.length)list.append(el('p','등록된 수료증이 없습니다.','org-status'));
      for(const record of records)list.append(recordRow(record));
      detail.append(list);
      const others=all.filter(r=>!M.matches(r,data));
      if(others.length){
        const old=el('details',null,'cert-previous');old.append(el('summary','임명장 변경 전 수료증 '+others.length+'건 (현재 기간에 자동 반영하지 않음)'));
        for(const record of others)old.append(recordRow(record));detail.append(old);
      }
      editor=el('section',null,'cert-editor');editor.hidden=true;overview.after(editor);
      function recordRow(record){
        const row=el('div',null,'cert-record');row.append(el('strong',(M.methods[record.training_method]||'교육방식 미입력')+' / '+(record.training_hours==null?'시간 미입력':record.training_hours+'시간')+' / 수료일 '+record.completed_on),el('span',record.appointment.name+' / '+record.actor_name+(record.event==='approve'?' 승인 / ':' 등록 / ')+when(record.saved_at)));
        const state=record.event==='approve'?'approved':'pending',done=evidence.complete(user.role,state);
        row.append(el('span',(done?'✓ ':'')+(done?'안전관리자 승인 완료':'안전관리자 승인 대기'),done?'cert-success':'cert-warning'));
        if(record.event!=='approve'&&record.timing_warning)row.append(warningBox(record.timing_warning));
        const open=button('첨부파일 및 저장 이력',()=>{if(canChange())openRecord(record);});evidence.mark(open,done,'첨부파일 및 저장 이력');row.append(open);return row;
      }
    }
    async function openRecord(record,revision){
      setBusy(true);root.inert=true;
      try{
        const result=await api({action:'platform_org_certificate_open',siteId:site.site_id,certificateId:record.certificate_id,revision});
        if(!active())return;setDirty(false);
        const a=model.appointments.find(a=>a.document_id===record.appointment_id);
        showEditor(a,result);
      }catch(e){if(active()){editor.hidden=false;editor.querySelector('.cert-open-error')?.remove();editor.prepend(el('p',errorText(e),'cert-warning cert-open-error'));}}
      finally{setBusy(false);root.inert=false;}
    }
    function showEditor(a,result){
      editor.hidden=false;editor.replaceChildren();
      const doc=result?.document,historic=doc&&doc.revision!==result.history[0]?.revision;
      const writable=editable()&&!historic&&(!doc||M.matches(doc,a.appointment));
      const id=doc?.certificate_id||crypto.randomUUID();let photos=doc?.photos|| (doc?.photo?[doc.photo]:[]),photosChanged=false;
      editor.append(el('h3',doc?'교육수료증 상세':'교육수료증 등록'));
      const layout=editor.closest('.org-chart-view');
      // Keep the same actionable guide close to the form, including on a phone.
      editor.append(editorGuide);
      const hint=(target,message)=>evidence.guide(layout,editorGuide,target,message);
      if(result){
        const versions=el('label','저장 이력'),select=el('select');select.setAttribute('aria-label','수료증 저장 이력');
        for(const h of result.history)select.add(new Option(when(h.saved_at)+' / '+h.actor_name+' / '+(h.event==='approve'?'승인':'등록')+' / '+(M.methods[h.training_method]||'방식 미입력')+' / '+(h.training_hours==null?'시간 미입력':h.training_hours+'시간')+' / 수료일 '+h.completed_on+' (v'+h.revision+')',h.revision,false,h.revision===doc.revision));
        select.onchange=()=>{const rev=Number(select.value);select.value=doc.revision;if(canChange())openRecord(doc,rev);};versions.append(select);editor.append(versions);
        if(historic||!M.matches(doc,a.appointment))editor.append(el('p','이전 저장본입니다. 당시 임명일: '+doc.appointment.date+' / 성명: '+doc.appointment.name,'org-status'));
      }
      const form=el('form',null,'cert-form'),dateLabel=el('label','교육 수료일'),date=el('input');
      date.type='date';date.name='completedOn';date.required=true;date.min=(doc?.appointment||a.appointment).date;date.max=model.today;date.value=doc?.completed_on||'';date.readOnly=!writable;date.setAttribute('aria-label','교육 수료일');dateLabel.append(date);
      const methodLabel=el('label','교육방식'),method=el('select');method.name='trainingMethod';method.required=true;method.disabled=!writable;method.setAttribute('aria-label','교육방식');
      method.add(new Option('선택해 주세요',''));for(const [value,label] of Object.entries(M.methods))method.add(new Option(label,value));method.value=doc?.training_method||'';methodLabel.append(method);
      const hoursLabel=el('label','교육시간'),hours=el('input');hours.type='number';hours.name='trainingHours';hours.min='0.5';hours.max='1000';hours.step='0.5';hours.required=true;hours.readOnly=!writable;hours.value=doc?.training_hours??'';hours.setAttribute('aria-label','교육시간');hours.placeholder='예: 8 또는 16';hoursLabel.append(hours);
      method.onchange=()=>setDirty(true);hours.oninput=()=>setDirty(true);
      const file=el('input');file.type='file';file.multiple=true;file.setAttribute('aria-label','교육수료증 출력물 사진');
      const choose=button('사진 여러 장 선택',()=>file.click());choose.disabled=!writable;
      const fileLabel=evidence.drop(file,choose,{deferred:true});
      fileLabel.querySelector('.enl-document-drop-note').textContent='같은 교육의 수료증 사진을 한 번에 여러 장 선택하거나 추가하세요. 교육별 최대 20장.';
      const preview=el('div',null,'cert-photo'),note=el('p','','org-status'),periodNote=el('p','','cert-date-note');note.setAttribute('role','status');
      function paintPhotos(){
        preview.replaceChildren();photos.forEach((source,i)=>{
          const item=el('div',null,'cert-photo-item');item.append(thumbnail(source,'교육수료증 사진 '+(i+1)));
          if(writable)item.append(button('사진 '+(i+1)+' 삭제',()=>{if(busy)return;photos.splice(i,1);photosChanged=true;setDirty(true);paintPhotos();form.dispatchEvent(new Event('change'));},'cert-remove-photo'));
          preview.append(item);
        });
      }
      paintPhotos();
      const save=el('button',doc?'수료증 수정 제출':'수료증 제출','org-primary');save.type='submit';save.disabled=!writable;
      const close=button('닫기',()=>{if(canChange()){setDirty(false);render();}});close.dataset.stepBack='';
      let reviewLabel,review,approve;
      function guideEditor(){
        if(!form.isConnected)return;
        const reviewing=doc&&!dirty;
        const completed=reviewing?(doc.event==='approve'?5:4):
          !method.validity.valid||!date.validity.valid||!hours.validity.valid?1:photos.length?3:2;
        showStage(completed,writable&&(!reviewing||!!review),true,historic||!!doc&&!M.matches(doc,a.appointment));
        if(!writable)return hint(null,historic?'이전 저장본입니다.':'조회 전용 수료증입니다.');
        if(doc&&!dirty){
          if(!review)return hint(null,doc.event==='approve'?'승인된 수료증입니다.':'안전관리자 확인 대기 중입니다.');
          if(review.disabled)return hint(preview.querySelector('.enl-proof-thumb:not([data-loaded=true])'),'첨부 사진을 모두 열어 교육 내용과 대조하세요.');
          if(!review.checked)return hint(reviewLabel,'모든 사진과 교육 내용을 대조한 뒤 확인란을 체크하세요.');
          return hint(approve,'확인완료를 눌러 이 수료증을 승인하세요.');
        }
        if(!method.validity.valid)return hint(method,'교육방식을 선택하세요.');
        if(!date.validity.valid)return hint(date,'임명일부터 오늘까지의 실제 수료일을 입력하세요.');
        if(!hours.validity.valid)return hint(hours,'교육시간을 0.5시간 단위로 입력하세요.');
        if(!photos.length)return hint(choose,'수료증 사진을 한 장 이상 첨부하세요.');
        hint(save,'교육 내용과 사진을 확인한 뒤 제출하세요.');
      }
      function dateHint(){
        periodNote.replaceChildren();
        const warning=M.timingWarning(a.appointment,model.records.filter(r=>r.appointment_id===a.document_id),date.value,id);
        if(warning&&(!doc||doc.event!=='approve'||dirty))periodNote.append(warningBox(warning));
        else periodNote.textContent='수료증에 적힌 실제 교육 수료일을 입력하세요.';
      }
      date.oninput=()=>{setDirty(true);dateHint();};dateHint();
      file.onchange=async()=>{
        const selected=Array.from(file.files);file.value='';if(!selected.length||busy||!writable)return;
        if(photos.length+selected.length>20){note.textContent='사진은 교육 하나당 최대 20장까지 등록할 수 있습니다.';return;}
        setBusy(true);root.inert=true;note.textContent='사진을 처리하고 있습니다.';
        try{
          const prepared=[];for(const image of selected){const result=await evidence.prepare(image);prepared.push('data:'+result.mime+';base64,'+result.base64);}
          if(!active())return;photos.push(...prepared);photosChanged=true;setDirty(true);paintPhotos();dateHint();note.textContent=photos.length+'장 준비 완료. 수료일과 사진을 확인한 후 제출해 주세요.';
        }catch(error){if(active())note.textContent=evidence.error(error);}
        finally{setBusy(false);root.inert=false;guideEditor();}
      };
      form.onsubmit=async e=>{
        e.preventDefault();if(busy||!writable||!form.reportValidity())return;
        if(!photos.length){note.textContent='교육수료증 출력물 사진을 첨부해 주세요.';return;}
        setBusy(true);root.inert=true;note.textContent='제출 중입니다.';
        try{
          await api({action:'platform_org_certificate_save',siteId:site.site_id,appointmentId:a.document_id,appointmentRevision:a.revision,folderRevision:site.folder_revision,certificateId:id,revision:doc?.revision||0,completedOn:date.value,trainingMethod:method.value,trainingHours:Number(hours.value),...(photosChanged||!doc?{photos:photos.map(source=>source.split(',')[1])}:{})});
          if(!active())return;
          setDirty(false);await load(a.document_id);await hooks.changed?.({fresh:true});
          if(active())root.prepend(el('p','제출 완료 / 안전관리자 확인 대기','cert-success'));
        }catch(e){if(active())note.replaceChildren(el('span',errorText(e)),button('최신 자료 불러오기',()=>{if(canChange())load(a.document_id);}));}
        finally{setBusy(false);root.inert=false;}
      };
      form.append(methodLabel,dateLabel,hoursLabel,fileLabel,periodNote,preview,note,save,close);editor.append(form);
      if(doc){
        editor.append(el('p',doc.event==='approve'?'✓ 안전관리자 승인 완료. 수정 제출하면 다시 승인을 받아야 합니다.':'제출 완료 / 안전관리자 확인 대기',evidence.complete(user.role,doc.event==='approve'?'approved':'pending')?'cert-success':'cert-warning'));
      }
      if(doc?.event==='approve'){const done=button('확인완료',()=>{});done.disabled=true;evidence.mark(done,true,'확인완료');editor.append(done);}
      if(doc&&!historic&&M.matches(doc,a.appointment)&&doc.event!=='approve'&&user.role==='safety'){
        let photoLoaded=false;
        reviewLabel=el('label',null,'cert-review');review=el('input');review.type='checkbox';review.disabled=true;
        reviewLabel.append(review,document.createTextNode('첨부된 모든 수료증 사진의 성명, 교육내용, 교육방식, 교육시간, 수료일과 기한 경과 안내를 확인했습니다.'));
        approve=button('확인완료',async()=>{
          if(busy||dirty||!review.checked||!photoLoaded)return;
          setBusy(true);root.inert=true;note.textContent='승인 중입니다.';
          try{
            await api({action:'platform_org_certificate_approve',siteId:site.site_id,appointmentId:a.document_id,appointmentRevision:a.revision,folderRevision:site.folder_revision,certificateId:id,revision:doc.revision,reviewedPhotoRevision:doc.photo_revision});
            if(!active())return;await load(a.document_id);await hooks.changed?.({fresh:true});
            if(active())root.prepend(el('p','교육수료증을 승인했습니다.','cert-success'));
          }catch(e){if(active())note.textContent=errorText(e);}
          finally{setBusy(false);root.inert=false;}
        },'org-primary');approve.disabled=true;
        const updateReview=()=>{review.disabled=dirty||!photoLoaded;approve.disabled=dirty||!photoLoaded||!review.checked;guideEditor();};
        const proofs=Array.from(preview.querySelectorAll('.enl-proof-thumb'));
        const updateLoaded=()=>{photoLoaded=proofs.length>0&&proofs.every(proof=>proof.dataset.loaded==='true');updateReview();};
        proofs.forEach(proof=>proof.addEventListener('evidence-ready',updateLoaded));updateLoaded();
        review.onchange=updateReview;form.addEventListener('input',updateReview);form.addEventListener('change',()=>{review.checked=false;updateReview();});
        updateReview();editor.append(reviewLabel,approve);
      }
      form.addEventListener('input',guideEditor);
      form.addEventListener('change',guideEditor);
      guideEditor();
      editor.scrollIntoView?.({block:'start',behavior:'auto'});
      if(!doc)method.focus({preventScroll:true});else{editor.tabIndex=-1;editor.focus({preventScroll:true});}
    }
    load();
  };
})();
