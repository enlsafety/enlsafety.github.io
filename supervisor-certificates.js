(() => {
  'use strict';
  const M=window.enlSupervisorTrainingModel;
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const button=(text,run,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=run;return b;};
  const when=d=>new Date(d).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
  window.enlSupervisorCertificates=(root,user,api,site,hooks)=>{
    let model,selectedId,busy=false,dirty=false,editor;
    const evidence=window.enlDocumentEvidence;
    const active=()=>hooks.isCurrent()&&root.isConnected;
    const setBusy=v=>{busy=v;if(active())hooks.busy(v);};
    const setDirty=v=>{dirty=v;if(active())hooks.dirty(v);};
    const editable=()=>['field','safety'].includes(user.role)&&(user.role==='safety'||site.active!==false);
    const canChange=()=>!busy&&(!dirty||confirm('저장하지 않은 교육수료증 변경사항이 있습니다. 이동할까요?'));
    const errorText=e=>({appointment_changed:'임명장이 변경되었습니다. 최신 자료를 불러온 뒤 대상자와 임명일을 확인해 주세요.',certificate_changed:'다른 사용자가 수료증을 수정했습니다. 최신 자료를 불러와 주세요.',folder_changed:'사업장 폴더가 변경되었습니다. 최신 자료를 불러와 주세요.',invalid_completion_date:'수료일은 임명일 이후부터 오늘까지의 실제 날짜로 입력해 주세요.',invalid_training_kind:'교육종류를 선택해 주세요.',invalid_training_details:'교육방식과 0시간을 초과하는 교육시간을 입력해 주세요.',photo_required:'교육수료증 출력물 사진을 첨부해 주세요.',photo_review_required:'저장된 수료증 출력물 사진과 수료일을 확인한 후 승인해 주세요.',forbidden:'이 자료를 수정할 권한이 없습니다.'}[e.message]||'처리 결과를 확인하지 못했습니다. 최신 자료를 불러와 저장 여부를 확인해 주세요.');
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
    const thumbnail=(photo,caption)=>evidence.preview(photo,caption);
    function render(){
      root.replaceChildren();root.classList.add('cert-content');
      const toolbar=el('div',null,'cert-toolbar'),label=el('label','관리감독자'),pick=el('select');
      pick.setAttribute('aria-label','교육수료증 관리감독자 선택');
      for(const a of model.appointments)pick.add(new Option(a.appointment.name+' / '+a.appointment.position+' / 임명일 '+a.appointment.date,a.document_id,false,a.document_id===selectedId));
      pick.onchange=()=>{const id=pick.value;pick.value=selectedId;if(canChange()){selectedId=id;setDirty(false);render();}};
      label.append(pick);toolbar.append(label,button('새로고침',()=>{if(canChange())load(selectedId);}));root.append(toolbar);
      if(!model.appointments.length){pick.disabled=true;root.append(el('p','등록된 관리감독자 임명장이 없습니다. 「02. 관리감독자 임명장」에서 성명과 임명일을 먼저 저장해 주세요.','org-status'));return;}
      const a=model.appointments.find(a=>a.document_id===selectedId),data=a.appointment;
      const all=model.records.filter(r=>r.appointment_id===a.document_id),today=model.today,current=M.current(data.date,today);
      if(!current){root.append(el('p','임명일을 확인할 수 없습니다. 임명장을 확인해 주세요.','org-status'));return;}
      const overview=el('section',null,'cert-overview');
      const heading=el('div',null,'cert-heading');heading.append(el('h3',data.name+' 관리감독자'));overview.append(heading);
      const facts=el('dl',null,'cert-facts'),cell=el('div');cell.append(el('dt','임명일'),el('dd',data.date));facts.append(cell);
      overview.append(facts);
      const currentRecords=M.summary(data,all,current,today).certificates,totals=M.totals(currentRecords),approval=M.approvalState(currentRecords);
      const total=el('div',null,'cert-totals');
      total.append(el('strong','관리감독자 교육 '+totals.hours+'시간 / 승인 '+totals.approvedHours+'시간'),el('p',current.start+' ~ '+current.end+' / 교육 '+currentRecords.length+'건'));
      if(totals.unknown)total.append(el('p','시간 미입력 '+totals.unknown+'건'));
      total.append(el('p',approval==='approved'?'✓ 승인 완료':approval==='pending'?'승인 대기':'이번 기간 미등록',approval==='approved'?'cert-success':'org-status'));
      overview.append(total);root.append(overview);
      const gaps=M.unregisteredPeriods(data,all,today);
      if(gaps.length){const missing=el('details',null,'cert-previous');missing.append(el('summary','이전 기간 미등록 '+gaps.length+'건'));for(const p of gaps)missing.append(el('p',p.start+' ~ '+p.end));root.append(missing);}

      const list=el('section',null,'cert-records');list.append(el('h3','등록된 교육수료증'));
      const records=all.filter(r=>M.matches(r,data)).sort((a,b)=>b.completed_on.localeCompare(a.completed_on));
      if(!records.length)list.append(el('p','등록된 수료증이 없습니다.','org-status'));
      for(const record of records)list.append(recordRow(record));
      root.append(list);
      const others=all.filter(r=>!M.matches(r,data));
      if(others.length){
        const old=el('details',null,'cert-previous');old.append(el('summary','임명장 변경 전 수료증 '+others.length+'건 (현재 기간에 자동 반영하지 않음)'));
        for(const record of others)old.append(recordRow(record));root.append(old);
      }
      const add=button('교육수료증 등록',()=>{if(canChange()){setDirty(false);showEditor(a);}},'org-primary');add.disabled=!editable()||data.date>today;root.append(add);
      editor=el('section',null,'cert-editor');editor.hidden=true;root.append(editor);
      function recordRow(record){
        const row=el('div',null,'cert-record');row.append(el('strong',(M.kinds[record.training_kind||'supervisor']||'기타 교육')+' / '+(M.methods[record.training_method]||'방식 미입력')+' / '+(record.training_hours==null?'시간 미입력':record.training_hours+'시간')+' / 수료일 '+record.completed_on),el('span',record.appointment.name+' / '+record.actor_name+(record.event==='approve'?' 승인 / ':' 등록 / ')+when(record.saved_at)));
        const state=record.event==='approve'?'approved':'pending',done=evidence.complete(user.role,state);
        row.append(el('span',(done?'✓ ':'')+(done?'안전관리자 승인 완료':'안전관리자 승인 대기'),done?'cert-success':'cert-warning'));
        row.append(button('상세보기',()=>{if(canChange())openRecord(record);}));return row;
      }
    }
    async function openRecord(record,revision){
      setBusy(true);root.inert=true;
      try{
        const result=await api({action:'platform_org_certificate_open',siteId:site.site_id,certificateId:record.certificate_id,revision});
        if(!active())return;setDirty(false);
        const a=model.appointments.find(a=>a.document_id===record.appointment_id);
        showEditor(a,result);
      }catch(e){if(active()){editor.hidden=false;editor.replaceChildren(el('p',errorText(e),'cert-warning'));}}
      finally{setBusy(false);root.inert=false;}
    }
    function showEditor(a,result){
      editor.hidden=false;editor.replaceChildren();
      for(const child of root.children)if(child!==editor)child.hidden=true;

      const doc=result?.document,historic=doc&&doc.revision!==result.history[0]?.revision;
      const writable=editable()&&!historic&&(!doc||M.matches(doc,a.appointment));
      const id=doc?.certificate_id||crypto.randomUUID();let photos=doc?.photos|| (doc?.photo?[doc.photo]:[]),photosChanged=false;
      editor.append(el('h3',doc?'교육수료증 상세':'교육수료증 등록'));
      if(result){
        const versions=el('label','저장 이력'),select=el('select');select.setAttribute('aria-label','수료증 저장 이력');
        for(const h of result.history)select.add(new Option(when(h.saved_at)+' / '+h.actor_name+' / '+(h.event==='approve'?'승인':'등록')+' / '+(M.methods[h.training_method]||'방식 미입력')+' / '+(h.training_hours==null?'시간 미입력':h.training_hours+'시간')+' / 수료일 '+h.completed_on+' (v'+h.revision+')',h.revision,false,h.revision===doc.revision));
        select.onchange=()=>{const rev=Number(select.value);select.value=doc.revision;if(canChange())openRecord(doc,rev);};versions.append(select);const history=el('details',null,'cert-history');history.append(el('summary','저장 이력'),versions);editor.append(history);
        if(historic||!M.matches(doc,a.appointment))editor.append(el('p','이전 저장본입니다. 당시 임명일: '+doc.appointment.date+' / 성명: '+doc.appointment.name,'org-status'));
      }
      const form=el('form',null,'cert-form');form.noValidate=true;
      const kindLabel=el('label','교육종류'),kind=el('select');kind.name='trainingKind';kind.required=true;kind.disabled=!writable;kind.setAttribute('aria-label','교육종류');kind.add(new Option('선택해 주세요',''));for(const [value,label] of Object.entries(M.kinds))kind.add(new Option(label,value));kind.value=doc?(doc.training_kind||'supervisor'):'';kind.onchange=()=>setDirty(true);kindLabel.append(kind);
      const dateLabel=el('label','교육 수료일'),date=el('input');
      date.type='date';date.name='completedOn';date.required=true;date.min=(doc?.appointment||a.appointment).date;date.max=model.today;date.value=doc?.completed_on||'';date.readOnly=!writable;date.setAttribute('aria-label','교육 수료일');dateLabel.append(date);
      const methodLabel=el('label','교육방식'),method=el('select');method.name='trainingMethod';method.required=true;method.disabled=!writable;method.setAttribute('aria-label','교육방식');
      method.add(new Option('선택해 주세요',''));for(const [value,label] of Object.entries(M.methods))method.add(new Option(label,value));method.value=doc?.training_method||'';methodLabel.append(method);
      const hoursLabel=el('label','교육시간'),hours=el('input');hours.type='number';hours.name='trainingHours';hours.min='0.5';hours.max='1000';hours.step='0.5';hours.required=true;hours.readOnly=!writable;hours.value=doc?.training_hours??'';hours.setAttribute('aria-label','교육시간');hours.placeholder='예: 8 또는 16';hoursLabel.append(hours);
      method.onchange=()=>setDirty(true);hours.oninput=()=>setDirty(true);
      const hourChoices=el('div',null,'cert-hour-choices');
      for(const value of [8,16]){const choice=button(value+'시간',()=>{hours.value=value;setDirty(true);hours.dispatchEvent(new Event('input',{bubbles:true}));});choice.disabled=!writable;hourChoices.append(choice);}

      const file=el('input');file.type='file';file.multiple=true;file.setAttribute('aria-label','교육수료증 출력물 사진');
      const choose=button('사진 선택',()=>file.click());choose.disabled=!writable;
      const fileLabel=evidence.drop(file,choose,{deferred:true});
      fileLabel.querySelector('.attachment-drop-hint').textContent='출력한 수료증 사진만 첨부';
      fileLabel.querySelector('.enl-document-drop-note').textContent='사진 여러 장 가능 (최대 20장)';
      const preview=el('div',null,'cert-photo'),note=el('p','','org-status'),periodNote=el('p','','cert-date-note');note.setAttribute('role','status');
      function paintPhotos(){
        preview.replaceChildren();photos.forEach((source,i)=>{
          const item=el('div',null,'cert-photo-item');item.append(thumbnail(source,'교육수료증 사진 '+(i+1)));
          if(writable)item.append(button('사진 '+(i+1)+' 삭제',()=>{if(busy)return;photos.splice(i,1);photosChanged=true;setDirty(true);paintPhotos();form.dispatchEvent(new Event('change'));},'cert-remove-photo'));
          preview.append(item);
        });
      }
      paintPhotos();
      const save=el('button',doc?'수료증 수정 저장':'수료증 저장','org-primary');save.type='submit';save.disabled=!writable;
      const close=button('닫기',()=>{if(canChange()){setDirty(false);render();}});
      function dateHint(){
        const p=M.validDate(date.value)&&date.value>=a.appointment.date?M.current(a.appointment.date,date.value):null;
        periodNote.textContent=p&&kind.value==='supervisor'?'교육기간 '+p.start+' ~ '+p.end:'';
      }
      date.oninput=()=>{setDirty(true);dateHint();};dateHint();
      file.onchange=async()=>{
        const selected=Array.from(file.files);file.value='';if(!selected.length||busy||!writable)return;
        if(photos.length+selected.length>20){note.textContent='사진은 교육 하나당 최대 20장까지 등록할 수 있습니다.';return;}
        setBusy(true);root.inert=true;note.textContent='사진을 처리하고 있습니다.';
        try{
          const prepared=[];for(const image of selected){const result=await evidence.prepare(image);prepared.push('data:'+result.mime+';base64,'+result.base64);}
          if(!active())return;photos.push(...prepared);photosChanged=true;setDirty(true);paintPhotos();dateHint();note.textContent=photos.length+'장 선택됨';
        }catch(error){if(active())note.textContent=evidence.error(error);}
        finally{setBusy(false);root.inert=false;}
      };
      form.onsubmit=async e=>{
        e.preventDefault();if(busy||!writable)return;
        if(step<3){advance();return;}
        for(let i=0;i<3;i++){const invalid=controls[i].find(input=>!input.checkValidity());if(invalid){showStep(i);invalid.reportValidity();return;}}

        if(!photos.length){note.textContent='교육수료증 출력물 사진을 첨부해 주세요.';return;}
        setBusy(true);root.inert=true;note.textContent='저장 중입니다.';
        try{
          await api({action:'platform_org_certificate_save',siteId:site.site_id,appointmentId:a.document_id,appointmentRevision:a.revision,folderRevision:site.folder_revision,certificateId:id,revision:doc?.revision||0,completedOn:date.value,trainingKind:kind.value,trainingMethod:method.value,trainingHours:Number(hours.value),...(photosChanged||!doc?{photos:photos.map(source=>source.split(',')[1])}:{})});
          if(!active())return;
          setDirty(false);await load(a.document_id);hooks.changed?.();
          if(active())root.prepend(el('p','교육수료증을 저장했습니다.','cert-success'));
        }catch(e){if(active())note.replaceChildren(el('span',errorText(e)),button('새로고침',()=>{if(canChange())load(a.document_id);}));}
        finally{setBusy(false);root.inert=false;}
      };
      const titles=['교육종류를 선택해 주세요','교육방식과 시간을 선택해 주세요','수료일을 입력해 주세요','수료증 사진을 올려 주세요'];
      let step=0;
      const progress=el('p',null,'cert-step-progress'),title=el('h4',null,'cert-step-title');title.tabIndex=-1;
      const stages=titles.map((_,i)=>{const panel=el('section',null,'cert-step');panel.dataset.step=String(i+1);return panel;});
      const controls=[[kind],[method,hours],[date],[]];
      const summary=el('p',null,'cert-entry-summary');
      stages[0].append(kindLabel);stages[1].append(methodLabel,hoursLabel,hourChoices);stages[2].append(dateLabel,periodNote);stages[3].append(summary,fileLabel,preview);
      const back=button('이전',()=>{if(!busy)showStep(step-1);}),next=button('다음',advance,'org-primary');
      const nav=el('div',null,'cert-wizard-nav');nav.append(close,back,next,save);
      const reviewArea=el('div',null,'cert-review-area');
      function advance(){
        if(busy)return;
        if(writable){const invalid=controls[step].find(input=>!input.checkValidity());if(invalid){invalid.reportValidity();return;}}
        showStep(Math.min(3,step+1));
      }
      function showStep(value){
        step=value;stages.forEach((panel,i)=>panel.hidden=i!==step);
        progress.textContent=(step+1)+' / 4';title.textContent=titles[step];back.hidden=step===0;next.hidden=step===3;save.hidden=step!==3||!writable;reviewArea.hidden=step!==3;
        summary.textContent=[M.kinds[kind.value],M.methods[method.value],hours.value?hours.value+'시간':'',date.value].filter(Boolean).join(' / ');
        dateHint();note.textContent='';title.focus();
      }
      form.append(progress,title,...stages,note,nav);editor.append(form,reviewArea);

      if(doc){
        reviewArea.append(el('p',doc.event==='approve'?'✓ 승인 완료 (수정 시 재승인)':'승인 대기',evidence.complete(user.role,doc.event==='approve'?'approved':'pending')?'cert-success':'cert-warning'));
      }
      if(doc&&!historic&&M.matches(doc,a.appointment)&&doc.event!=='approve'&&user.role==='safety'){
        let photoLoaded=false;
        const reviewLabel=el('label',null,'cert-review'),review=el('input');review.type='checkbox';review.disabled=true;
        reviewLabel.append(review,document.createTextNode('사진과 입력내용을 모두 확인했습니다.'));
        const approve=button('수료증 승인',async()=>{
          if(busy||dirty||!review.checked||!photoLoaded)return;
          setBusy(true);root.inert=true;note.textContent='승인 중입니다.';
          try{
            await api({action:'platform_org_certificate_approve',siteId:site.site_id,appointmentId:a.document_id,appointmentRevision:a.revision,folderRevision:site.folder_revision,certificateId:id,revision:doc.revision,reviewedPhotoRevision:doc.photo_revision});
            if(!active())return;await load(a.document_id);hooks.changed?.();
            if(active())root.prepend(el('p','교육수료증을 승인했습니다.','cert-success'));
          }catch(e){if(active())note.textContent=errorText(e);}
          finally{setBusy(false);root.inert=false;}
        },'org-primary');approve.disabled=true;
        const updateReview=()=>{review.disabled=dirty||!photoLoaded;approve.disabled=dirty||!photoLoaded||!review.checked;};
        const proofs=Array.from(preview.querySelectorAll('.enl-proof-thumb'));
        const updateLoaded=()=>{photoLoaded=proofs.length>0&&proofs.every(proof=>proof.dataset.loaded==='true');updateReview();};
        proofs.forEach(proof=>proof.addEventListener('evidence-ready',updateLoaded));updateLoaded();
        review.onchange=updateReview;form.addEventListener('input',updateReview);form.addEventListener('change',()=>{review.checked=false;updateReview();});
        updateReview();reviewArea.append(reviewLabel,approve);
      }
      showStep(doc?3:0);
    }
    load();
  };
})();
