/* Read-only approval sheet shared by the incident modal and final PDF. */
(function(root){
 'use strict';
 // Keep the old display order for previously signed reports. Only new blank slots change.
 const order=['이영균','이재민','김동석','박종태'];
 const planned=['상무','상무','전무','부사장','사장'].map(position=>({position}));
 const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const key=v=>String(v||'').replace(/\s/g,'');
 const rank=u=>{const n=order.indexOf(key(u.name));return n<0?order.length:n;};
 function date(value){
  if(!value||!Number.isFinite(Date.parse(value)))return '';
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)).map(x=>[x.type,x.value]));
  return {short:p.month+'.'+p.day+' '+p.hour+':'+p.minute,full:p.year+'.'+p.month+'.'+p.day+' '+p.hour+':'+p.minute};
 }
 // Same renderer for the live pad and the tightly cropped image in both outputs.
 function paintInk(canvas,ink,crop=false){
  let left=1000,top=460,right=0,bottom=0,length=0,count=0;
  if(!Array.isArray(ink)||ink.length>64)return false;
  for(const a of ink){
   if(!Array.isArray(a)||a.length<2||a.length%2||(count+=a.length/2)>3500)return false;
   for(let j=0;j<a.length;j+=2){
    const x=a[j],y=a[j+1];
    if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>1000||y<0||y>460)return false;
    if(j)length+=Math.hypot(x-a[j-2],y-a[j-1]);
    left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
   }
  }
  const valid=length>=60&&Math.max(right-left,bottom-top)>=32;
  if(crop){
   if(!valid)return false;
   canvas.width=right-left+32;canvas.height=bottom-top+32;
  }
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);ctx.save();
  if(crop)ctx.translate(16-left,16-top);
  if(root.ENLSignature?.paintOutlines?.(ctx,ink)){ctx.restore();return valid}
  ctx.strokeStyle='#122d50';ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=9;
  for(const a of ink){
   ctx.beginPath();ctx.moveTo(a[0],a[1]);
   for(let j=2;j<a.length-2;j+=2)ctx.quadraticCurveTo(a[j],a[j+1],(a[j]+a[j+2])/2,(a[j+1]+a[j+3])/2);
   ctx.lineTo(a.at(-2),a.at(-1));ctx.stroke();
  }
  ctx.restore();return valid;
 }
 function inkImage(ink){
  const canvas=document.createElement('canvas');
  if(!paintInk(canvas,ink,true))throw Error('서명 이미지를 확인할 수 없습니다. 문서를 다시 열어 주세요.');
  return canvas.toDataURL('image/png');
 }
 function fillInk(container,ink){
  for(const el of container.querySelectorAll('[data-ink-ref]')){
   const img=el.ownerDocument.createElement('img');
   img.alt='전자서명';img.src=inkImage(ink?.[el.dataset.inkRef]);
   el.replaceChildren(img);
  }
 }
 const css=`
 .incident-writer{display:inline-block;vertical-align:middle;box-sizing:border-box;margin:2px 0 2px 7px;padding:2px 7px;border:1px solid currentColor;border-radius:5px;font:700 13px/1.4 system-ui,sans-serif;word-break:keep-all;letter-spacing:normal;white-space:normal;print-color-adjust:exact}
 .incident-writer.safety{background:#e1efff;color:#104e94}
 .incident-writer.field{background:#dcf6e9;color:#116344}
 th .incident-writer{margin:4px 0 0;display:block;width:fit-content;font-size:12px;padding:2px 5px}
 .enl-approval486{margin:12px 0 18px;min-width:0;max-width:100%;box-sizing:border-box;break-inside:avoid}
 .enl-approval486-line,.enl-approval486-prep,.enl-approval486-decisions{display:flex;align-items:stretch;gap:6px;min-width:0}
 .enl-approval486-line{flex-wrap:wrap;row-gap:8px}
 .enl-approval486-prep{flex:3 1 16rem}
 .enl-approval486-decisions{flex:var(--decision-cols) 1 calc(var(--decision-cols) * 5rem)}
 .enl-approval486-label{flex:0 0 22px;display:flex;align-items:center;justify-content:center;writing-mode:vertical-rl;letter-spacing:3px;background:#f0f2f4;border:2px solid #54718b;font-size:12px;color:#42576b}
 .enl-approval486-group{flex:var(--approval-cols) 1 0;min-width:0;border:2px solid #54718b;background:#fff}
 .enl-approval486-group[data-approval-group="executives"]{border-color:#3b5871;box-shadow:0 0 0 1px #3b5871}
 .enl-approval486 table{table-layout:fixed;border-collapse:collapse;width:100%;min-width:0;margin:0}
 .enl-approval486 table+table{border-top:2px solid #54718b}
 .enl-approval486 th,.enl-approval486 td{border:0;border-right:2px solid #617e96;text-align:center;padding:4px 2px;vertical-align:top;font-size:12px;line-height:1.4;white-space:normal;word-break:keep-all;overflow-wrap:anywhere}
 .enl-approval486 tr>*:last-child{border-right:0}
 .enl-approval486 th{background:#f0f2f4;border-bottom:2px solid #54718b;color:#243f59;font-weight:700}
 .enl-approval486 td{color:#1b3d5e}
 /* Reserve the same identity, ink and timestamp tracks in every signing state. */
 .enl-approval486-line{--person:44px;--ink:68px;--stamp:32px}
 .enl-approval486-line th{font-size:14px;font-weight:600;padding:6px 2px}
 .enl-approval486 .enl-approval486-line td{padding:6px 3px;vertical-align:middle}
 .enl-approval486-slot{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:var(--person) var(--ink) var(--stamp);gap:2px;align-items:center;justify-items:center}
 .enl-approval486-person{display:flex;align-items:center;justify-content:center;flex-direction:column;max-width:100%;line-height:1.25}
 .enl-approval486-person .enl-approval486-name{font-size:16px;font-weight:700;color:#113e68}
 .enl-approval486-duty{display:block;font-size:12px;color:#40576d}
 .enl-approval486-line .enl-approval486-status{width:fit-content;max-width:100%;margin:0 auto;padding:3px 6px;box-sizing:border-box;font-size:13px;line-height:1.4}
 .enl-approval486-line time,.enl-approval486-blank{font-size:12px;line-height:1.25;color:#40576d}
 .enl-approval486-blank{color:#8799a9}
 .enl-approval486-line time span{display:inline-block;white-space:nowrap}
 .enl-approval486-line [data-ink-ref]{display:flex;align-items:center;justify-content:center;width:100%;height:100%;color:#476384;font-size:11px;line-height:1.3}
 .enl-approval486-line [data-ink-ref] img{display:block;width:100%;height:100%;max-width:176px;object-fit:contain}
 .enl-approval486-line .enl-approval486-reject{color:#ae342f;font-weight:700}
 .enl-approval486-line .enl-approval486-toggle{display:none}
 @media screen{
  .enl-approval486{container-type:inline-size}
  .enl-approval486-prep{flex-basis:22rem}
  .enl-approval486-decisions{flex-basis:calc(var(--decision-cols) * 7.4rem)}
 }
 @container (min-width:820px){
  .enl-approval486-prep{flex:0 0 calc(37.5% + 14px)}
  .enl-approval486-decisions{flex-basis:0}
  .enl-approval486-line time span{display:block}
 }
 @container (max-width:580px){
  .enl-approval486-line{--ink:56px;--stamp:28px;--person:40px}
  .enl-approval486 .enl-approval486-line td{padding:5px 2px}
  .enl-approval486-person .enl-approval486-name{font-size:15px}
  .enl-approval486-line .enl-approval486-status{font-size:12px;padding:2px 4px}
  .enl-approval486 .enl-approval486-line time{font-size:11px}
  .enl-approval486-line .enl-approval486-toggle{display:flex;flex:1 0 100%;margin:0;gap:8px;align-items:center;justify-content:space-between;min-height:44px;padding:8px 12px;box-sizing:border-box;border:1px solid #bad3eb;border-radius:10px;background:#eef6ff;color:#174e83;font-size:14px;font-weight:700;cursor:pointer}
  .enl-approval486-toggle span{margin-left:auto;font-size:13px;font-weight:600}
  .enl-approval486-toggle::after{content:'';width:7px;height:7px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg) translate(-1px,-1px);margin:0 3px}
  .enl-approval486-toggle[aria-expanded="true"]::after{transform:rotate(225deg) translate(-1px,-1px)}
  .enl-approval486-toggle[aria-expanded="false"]+.enl-approval486-decisions{display:none}
  .enl-approval486-decisions{flex-wrap:wrap;flex-basis:100%}
  .enl-approval486-decisions [data-approval-group="executives"],.enl-approval486-decisions [data-approval-group="president"]{flex-basis:100%}
 }
 @container (max-width:420px){
  .enl-approval486-line [data-approval-group="executives"] table:has(td:nth-child(4)){display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
  .enl-approval486-line [data-approval-group="executives"] table:has(td:nth-child(4)) :is(thead,tbody,tr){display:contents}
  .enl-approval486-line [data-approval-group="executives"] table:has(td:nth-child(4)) th:nth-child(n+3){grid-row:3;border-top:2px solid #54718b}
  .enl-approval486-line [data-approval-group="executives"] table:has(td:nth-child(4)) td:nth-child(n+3){grid-row:4}
  .enl-approval486-line [data-approval-group="executives"] table:has(td:nth-child(4)) tr>*:nth-child(2){border-right:0}
 }
 @container (max-width:335px){
  .enl-approval486-line time span{display:block}
  .enl-approval486-line .enl-approval486-status{padding:2px}
  .enl-approval486-person .enl-approval486-name{font-size:14px}
 }
 .enl-approval486-reads{display:flex;gap:6px;min-width:0;margin-top:8px}
 .enl-approval486-reads .enl-approval486-group{flex:1}
 .enl-approval486-reads td{height:auto;vertical-align:middle}
 .enl-approval486-reads p{margin:0;padding:7px;color:#586c7d;font-size:12px}
 .enl-approval486-name{display:block;font-weight:600}
 .enl-approval486-status{display:block;color:#687d8f;font-size:11px}
 .enl-approval486-status.done{color:#12876e}.enl-approval486-status.rejected{color:#b23b36}
 .enl-approval486 time{display:block;font-variant-numeric:tabular-nums;white-space:normal}
 .enl-approval486-reads time{color:#5b7184;font-size:10px}
 .enl-approval486-reads .enl-approval486-status{min-height:16px}
 .enl-approval486-reads .enl-reader486-time{display:block;min-height:14px}
 @container (max-width:285px){.enl-approval486-reads .enl-reader486-time{min-height:28px}}
 @media print{
  .enl-approval486-line{--person:32px;--ink:52px;--stamp:14px;flex-wrap:wrap}
  .enl-approval486 .enl-approval486-line th{font-size:12px;padding:4px 2px}
  .enl-approval486 .enl-approval486-line td{font-size:11px;padding:3px 2px;vertical-align:middle}
  .enl-approval486-person .enl-approval486-name{font-size:13px}
  .enl-approval486-line .enl-approval486-status{font-size:11px;margin-top:3px;padding:1px 4px}
  .enl-approval486-duty{font-size:10px}
  .enl-approval486 .enl-approval486-line time{font-size:10px;margin:0}
  .enl-approval486-prep,.enl-approval486-decisions{flex:1 1 100%}
  .enl-approval486-label{flex-basis:19px}
  .enl-approval486 th,.enl-approval486 td{font-size:10px;padding:5px 2px}
  .enl-approval486 time{font-size:9px}
 }`;
  const maxColumns=4;
  const renderCell=(x,readOnly)=>{
   const d=date(x.at);
   const verified=!readOnly&&(x.passkey||x.password)&&d&&(x.done||x.rejected);
   const mark=verified?(x.password?' data-password-mark="true"':' data-passkey-mark="true"'):'';
   const ref=verified&&/^[a-f0-9]{64}$/.test(x.inkRef)?x.inkRef:'';
   const status=verified?(x.rejected?'반려':x.state==='승인'?'승인 · 전자서명':'전자서명 완료'):x.state;
   const stamp=d&&(readOnly?e(d.short):d.full.split(' ').map(v=>'<span>'+e(v)+'</span>').join(' '));
   const start='<td '+(readOnly?'data-reader-person':'data-approval-person')+'="'+e(x.id||x.role)+'"'+mark+(x.note?' title="'+e(x.note)+'"':'')+'>';
   const name='<span class="enl-approval486-name">'+e(x.name||(readOnly?'미지정':'—'))+'</span>';
   const badge='<span class="enl-approval486-status '+(x.done?'done':x.rejected?'rejected':'')+'">'+e(status)+'</span>';
   const when=d?'<time datetime="'+e(x.at)+'" title="'+e(d.full)+'" aria-label="'+e(d.full)+'">'+stamp+'</time>':'';
   if(readOnly)return start+name+badge+'<span class="enl-reader486-time">'+when+'</span></td>';
   const person='<span class="enl-approval486-person">'+(x.duty?'<span class="enl-approval486-duty">'+e(x.duty)+'</span>':'')+name+
    (ref&&x.rejected?'<span class="enl-approval486-reject">반려</span>':'')+'</span>';
   const middle=ref?'<span data-ink-ref="'+ref+'" role="img" aria-label="'+e(status)+'">서명 불러오는 중</span>':badge;
   return start+'<div class="enl-approval486-slot">'+person+middle+(when||'<span class="enl-approval486-blank" aria-hidden="true">—</span>')+'</div></td>';
  };
  function group(items,name,label){
   if(!items.length)return '';
   const tables=[];
   for(let start=0;start<items.length;start+=maxColumns){
    const row=items.slice(start,start+maxColumns);
    tables.push('<table aria-label="'+label+'"><thead><tr>'+row.map(x=>'<th scope="col">'+e(x.role)+'</th>').join('')+'</tr></thead><tbody><tr>'+row.map(x=>renderCell(x,name==='readers')).join('')+'</tr></tbody></table>');
   }
   return '<div class="enl-approval486-group" data-approval-group="'+name+'" style="--approval-cols:'+Math.min(items.length,maxColumns)+'">'+tables.join('')+'</div>';
  }
 function renderReaders(readers){
  const cells=Array.isArray(readers)?readers.map(u=>({id:u.id,name:u.name,role:u.position||'본사실무자',state:u.loading?'확인 중':u.first_viewed_at?'조회':'미조회',at:u.first_viewed_at,done:!!u.first_viewed_at})):null;
  const loading=readers===undefined;
  const body=loading?group(Array.from({length:4},()=>({role:'본사실무자',name:'확인 중',state:'조회 기록 확인 중'})),'readers','본사 실무진 조회 기록 확인 중'):cells?(group(cells,'readers','본사 실무진 최초 조회')||'<p>대상자 없음</p>'):'<p>조회 기록 확인 불가</p>';
  return '<div class="enl-approval486-reads"'+(loading?' aria-busy="true"':'')+'><div class="enl-approval486-label">조회</div>'+body+'</div>';
 }
 function activeMarks(i){
  const c=i?.corrective,m=i?.officialRecord?.siteSigns;
  if(!Array.isArray(m)||!m.length)return [];
  if(c?.status==='approved')return m;
  if(c?.status!=='submitted'||m.at(-1).version!==i._syncVersion)return [];
  return m;
 }
 function hasRequest(i){return i?.officialRecord?.signRequest?.version+activeMarks(i).length===i?._syncVersion}
 function nextLabel(i){return hasRequest(i)?'동시 서명':'조치 승인'}
 function render(i,users=[],reads){
  const c=i.corrective||{},a=i.executiveApproval;
  // Existing approvals always use the immutable roster/signature snapshot.
  // Before the server creates a roster, display layout slots rather than cached accounts.
  const req=c.status==='submitted'&&hasRequest(i)?i.officialRecord?.signRequest:null;
  const roster=Array.isArray(req?.roster)?req.roster:a?.state==='recalled'?[]:Array.isArray(a?.roster)?a.roster:i.status==='closed'?[]:planned;
  const final=roster.filter(u=>u.id&&u.id===a?.finalApproverId||key(u.position)==='사장');
  const exec=roster.filter(u=>!final.includes(u)).slice().sort((x,y)=>rank(x)-rank(y)||key(x.name).localeCompare(key(y.name),'ko'));
  const reviewIsCurrent=!!c.reviewedAt&&(!c.submittedAt||Date.parse(c.reviewedAt)>=Date.parse(c.submittedAt));
  const safetyApproved=reviewIsCurrent&&(c.status==='approved'||!!a?.requestedAt&&c.reviewedAt===a.requestedAt);
  const safetyRejected=reviewIsCurrent&&c.status==='rejected';
  let first;
  const signed=activeMarks(i);
  if(!signed.length&&(a?.state==='pending'||i.status==='closed'||c.status==='approved')){
  first=[{role:'현장',name:c.submittedBy||'',state:c.submittedAt?'기안자 / 제출완료':'기안자 / 제출대기',at:c.submittedAt,done:!!c.submittedAt},{role:'안전',name:c.reviewedBy||c.planBy||'',state:safetyApproved?'담당 / 승인':safetyRejected?'담당 / 보완요청':'담당 / 승인대기',at:safetyApproved||safetyRejected?c.reviewedAt:'',done:safetyApproved,rejected:safetyRejected}];
  if(i.pastReport){
   if(!first[0].name&&!c.submittedAt)Object.assign(first[0],{name:i.pastReport.drafterName,state:'기안자 / 제출대기'});
   if(!first[1].name&&!c.reviewedAt)Object.assign(first[1],{name:i.pastReport.safetyManagerName,state:'담당 / 승인대기'});
  }
  }else{
   const stage=['작성','확인','검토'],positions=['서무','현장소장','안전관리자'];
   first=stage.map((role,n)=>{
    const stageKey=['author','chief','safety'][n];
    const m=signed.some(x=>x.stage)?signed.find(x=>x.stage===stageKey):signed[n];
    if(m)return {id:m.id,role,name:m.name,inkRef:m.inkRef,password:m.authentication==='password',passkey:m.authentication==='passkey',duty:m.substitute?'소장 대행':positions[n],state:(m.substitute?'소장 대행':positions[n])+' · 서명완료',at:m.at,done:true};
    const duty=n===0?(!req?'서무 / 소장':req.author&&req.author===req.chief?'소장 대행':'서무'):positions[n];
    const name=req?.names?.[stageKey]||(n===2&&req?.requestedByName)||'';
    return {role,duty,name,state:i.status==='approved'&&c.status==='submitted'?(req?'서명 대기':'요청 전'):'예정'};
   });
  }
  const approver=u=>{const s=!req&&(a?.signatures||[]).find(x=>x.id===u.id&&x.decision==='approve'),r=!req&&a?.state==='rejected'&&a.rejection?.id===u.id?a.rejection:null;return {id:u.id,role:u.position||'경영진',name:u.name||'',state:s?'승인':r?'반려':a?.state==='pending'?'결재대기':'예정',at:s?.at||r?.at,done:!!s,rejected:!!r,inkRef:(s||r)?.inkRef,password:(s||r)?.authentication==='password',passkey:(s||r)?.authentication==='passkey',note:s?.note||r?.note};};
  const decisionCols=Math.min(exec.length,maxColumns)+Math.min(final.length,maxColumns);
  const decisions=decisionCols?'<div class="enl-approval486-decisions" style="--decision-cols:'+decisionCols+'">'+group(exec.map(approver),'executives','경영진 결재')+group(final.map(approver),'president','사장 최종결재')+'</div>':'';
  return '<section class="enl-approval486" data-approval-sheet aria-label="사고보고 결재란"><div class="enl-approval486-line"><div class="enl-approval486-prep"><div class="enl-approval486-label">결재</div>'+group(first,'origin','사고보고 작성 및 검토')+'</div>'+decisions+'</div><div data-hq-readers>'+renderReaders(reads)+'</div></section>';
 }
 root.ENLApprovalSheet={render,renderReaders,css,activeMarks,nextLabel,paintInk,inkImage,fillInk};
 if(typeof document!=='undefined'&&!document.getElementById('enlApprovalSheet486Css')){const style=document.createElement('style');style.id='enlApprovalSheet486Css';style.textContent=css;document.head.appendChild(style);}
})(globalThis);
