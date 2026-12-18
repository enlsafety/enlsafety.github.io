// The standalone page never loads the application login, email gate, or account storage.
(function(){
 'use strict';
 const api='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-incident-sync-v411';
 const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const messages={
  signature_locked:'비밀번호를 5회 잘못 입력해 서명 인증을 15분간 중지합니다. 잠시 후 다시 시도하세요.',
  signature_password:'비밀번호가 맞지 않습니다. 통합앱 비밀번호를 확인하세요.',
  signature_expired:'서명 요청이 만료·회수되었거나 이미 처리되었습니다. 최근 알림톡을 확인하거나 안전관리자에게 문의하세요.',
  signature_confirm:'서명 내용과 동의 항목을 확인하세요.',
  signature_new_password:'기존 비밀번호와 휴대폰 끝 네 자리는 새 비밀번호로 사용할 수 없습니다.'
 };
 async function request(body){
  const r=await fetch(api,{method:'POST',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
   headers:{'Content-Type':'application/json','X-ENL-App':'incident-report-v2'},body:JSON.stringify(body)});
  const result=await r.json();
  if(!r.ok||!result.ok)throw Error(result.message);
  return result;
 }
 function create(root,source,options={},finish=()=>{}){
  const modal=root.tagName==='DIALOG';
  root.classList.add('enl-sign-box');
  const q=s=>root.querySelector(s);
  let busy=false,expires,changed=false,signed=false;
  const alive=()=>root.isConnected&&(!modal||root.open);
  function clear(){clearTimeout(expires);root.replaceChildren()}
  if(modal){
   root.setAttribute('aria-label','사고보고 전자서명');
   root.oncancel=e=>{if(busy)e.preventDefault()};
   root.onclose=()=>{clear();root.remove();finish({signed,changed})};
   root.showModal();
  }
  function view(title,html){
   root.innerHTML='<div class="sig-head"><span>이앤엘　|　사고보고 전자서명</span>'+(modal?'<button type="button" class="sig-close">닫기</button>':'')+'</div>'+
    '<div class="sig-main"><h1 tabindex="-1">'+esc(title)+'</h1>'+html+'<div class="sig-msg" role="status" aria-live="polite"></div></div>';
   if(modal)q('.sig-close').onclick=()=>{if(!busy)root.close()};
   q('h1').focus({preventScroll:true});root.scrollTop=0;
   if(!modal)window.scrollTo(0,0);
  }
  function warn(message){
   const msg=q('.sig-msg');msg.textContent=message;msg.scrollIntoView({block:'nearest'});
  }
  function timeout(){
   clearTimeout(expires);
   expires=setTimeout(()=>{if(alive()&&!busy)access('보호를 위해 화면을 닫았습니다. 비밀번호를 다시 입력하세요.')},600000);
  }
  async function run(button,fn,submit=false){
   if(!alive()||busy)return;
   busy=true;
   const text=button.textContent,main=q('.sig-main');main.inert=true;button.disabled=true;
   button.textContent=submit?'서명 저장 중…':'확인 중…';q('.sig-msg').textContent='';
   try{await fn()}
   catch(e){
    if(!alive())return;
    if(submit&&!messages[e.message]){
     clearTimeout(expires);view('서명 결과 확인 필요','<p>연결 문제로 저장 결과를 확인하지 못했습니다. 새로 서명하기 전에 안전관리자에게 진행 상태를 확인하세요.</p>');
    }else if(e.message==='signature_expired')access(messages[e.message]);
    else warn(messages[e.message]||'연결 상태를 확인하고 다시 시도하세요.');
   }finally{
    busy=false;main.inert=false;button.textContent=text;button.disabled=false;
   }
  }
  function access(reason){
   clearTimeout(expires);
   view('비밀번호를 입력해 주세요','<p>본인 확인 후 요청받은 문서와 서명란이 바로 열립니다.</p>'+
    '<form><label>통합앱 비밀번호<input type="password" autocomplete="current-password" name="pw" maxlength="128" required></label>'+
    '<button class="sig-go" type="submit">문서 확인하기</button></form>'+
    '<p class="sig-help">처음 사용하시는 경우 안내받은 초기 비밀번호를 입력하세요.</p>');
   if(reason)warn(reason);
   const form=q('form');
   form.onsubmit=e=>{e.preventDefault();run(q('.sig-go'),async()=>{
    const field=form.elements.pw,proof=await hash(field.value);field.value='';
    const session=source.token?{}:{deviceSession:window.enlDeviceAuth?.active()?.token};
    const data=await request({action:'signature_access',...source,...session,proof});
    if(!alive())return;
    timeout();if(data.change)changePassword(data.grant);else review(data);
   })};
  }
  function changePassword(grant){
   view('초기 비밀번호 변경','<p>처음 한 번만 변경하면 서명으로 이어집니다. 새 비밀번호는 통합앱 로그인에도 사용됩니다. 다른 기기는 다시 로그인해야 할 수 있습니다.</p>'+
    '<form><label>새 비밀번호 (4~32자)<input name="next" type="password" required minlength="4" maxlength="32" autocomplete="new-password"></label>'+
    '<label>새 비밀번호 확인<input name="again" type="password" required minlength="4" maxlength="32" autocomplete="new-password"></label>'+
    '<button type="submit" class="sig-go">변경하고 문서 보기</button></form>');
   const form=q('form');
   form.onsubmit=e=>{
    e.preventDefault();const f=form.elements;
    if(f.next.value!==f.again.value)return warn('두 비밀번호가 서로 다릅니다.');
    if(f.next.value.trim().length<4)return warn('새 비밀번호는 4자 이상 입력하세요.');
    run(q('.sig-go'),async()=>{
     const nextProof=await hash(f.next.value);
     f.next.value=f.again.value='';
     const data=await request({action:'signature_change',grant,nextProof});
     if(!alive())return;
     changed=true;timeout();review(data);
    });
   };
  }
  function review(data){
   const exec=['executive','president'].includes(data.stage);
   const duty={author:data.substitute?'작성 (소장 대행)':'작성',chief:'확인',safety:'검토',executive:'결재',president:'최종결재'}[data.stage];
   const fields=data.document.fields.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('');
   const files=data.document.files.map(f=>{
    const name=esc(f.kind+' · '+f.name);
    if(!f.url)return '<p>'+name+' (열람 불가 · 안전관리자에게 문의하세요)</p>';
    if(f.url.startsWith('data:image/'))return '<img src="'+esc(f.url)+'" alt="'+name+'">';
    return '<a class="sig-file" href="'+esc(f.url)+'" target="_blank" rel="noopener noreferrer">'+name+' 열기</a>';
   }).join('');
   view('재발방지조치 '+duty,'<div class="sig-person">'+esc(data.site)+'<br>'+esc(data.person)+' '+esc(data.position)+'</div>'+
    '<dl>'+fields+'</dl>'+files+
    (exec?'<label>결재 의견<select name="decision"><option value="approve">승인</option><option value="reject">반려</option></select></label>':'')+
    (exec||data.stage==='safety'?'<label>의견'+(exec?' (반려 시 필수)':'')+'<textarea rows="2" maxlength="2000"></textarea></label>':'')+
    (data.terms?'<details open><summary>전자서명 이용 동의 · 최초 1회</summary><p>'+esc(data.terms)+'</p></details>':'')+
    '<label class="sig-check"><input type="checkbox"><span>'+(data.terms?'전자서명 이용에 동의하며, ':'')+'위 내용을 확인하고 본인이 직접 서명합니다.</span></label>'+
    '<h2>자필서명</h2><canvas width="1000" height="460" aria-label="손가락으로 서명하는 칸"></canvas>'+
    '<div class="sig-edit"><button type="button" data-undo>한 획 취소</button><button type="button" data-erase>다시 쓰기</button></div>'+
    '<div class="sig-msg sig-ink" role="status"></div><button type="button" class="sig-go" disabled>서명 완료</button>');
   const status=q('.sig-ink'),check=q('input[type=checkbox]'),reason=q('textarea'),select=q('select');
   if(reason)reason.value=options.note??data.note??'';
   if(exec&&options.decision==='reject')select.value='reject';
  const pad=q('canvas'),undo=q('[data-undo]'),erase=q('[data-erase]'),submit=q('.sig-go'),ink=[];
  let pointer=null,points=0,overflow=false;
  function repaint(){
   const ok=window.ENLApprovalSheet.paintInk(pad,ink);
   undo.disabled=erase.disabled=pointer!==null||!ink.length;
   submit.disabled=!ok||overflow||pointer!==null;
   status.textContent=overflow?'입력 한도를 넘었습니다. 한 획을 취소하거나 다시 써 주세요.':!ok&&ink.length&&pointer===null?'조금 더 크게 서명해 주세요.':'';
  }
  function point(e){
   if(e.pointerId!==pointer||overflow)return;
   const r=pad.getBoundingClientRect(),a=ink.at(-1);
   const x=Math.round(1000*Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)));
   const y=Math.round(460*Math.max(0,Math.min(1,(e.clientY-r.top)/r.height)));
   if(a.length&&Math.hypot(x-a.at(-2),y-a.at(-1))<2)return;
   if(points>=3500)overflow=true;
   else{a.push(x,y);points++}
   repaint();
  }
  pad.onpointerdown=e=>{
   if(pointer!==null||!e.isPrimary||e.button!==0||overflow)return;
   if(points>=3500||ink.length>=64){overflow=true;repaint();return}
   e.preventDefault();pad.setPointerCapture(e.pointerId);pointer=e.pointerId;ink.push([]);point(e);
  };
  pad.onpointermove=point;
  pad.onpointerup=e=>{if(e.pointerId===pointer){point(e);pointer=null;repaint()}};
  function pop(){points-=(ink.pop()?.length||0)/2;overflow=false;repaint()}
  pad.onpointercancel=pad.onlostpointercapture=e=>{if(e.pointerId===pointer){pointer=null;pop()}};
  undo.onclick=pop;erase.onclick=()=>{ink.length=0;points=0;overflow=false;repaint()};
  repaint();
   const decision=()=>select?.value||'sign';
   if(exec){
    const label=()=>{submit.textContent=decision()==='reject'?'반려 서명 완료':'승인 서명 완료';submit.classList.toggle('reject',decision()==='reject')};
    select.onchange=()=>{erase.click();check.checked=false;label()};label();
   }
   submit.onclick=()=>{
    if(!check.checked){check.focus();return warn('내용을 확인한 뒤 서명 동의란에 체크해 주세요.')}
    if(decision()==='reject'&&!reason.value.trim()){reason.focus();return warn('반려 사유를 입력해 주세요.')}
    run(submit,async()=>{
     const result=await request({action:'signature_submit',grant:data.grant,termsId:data.termsId,consent:check.checked,confirm:true,
      ink,decision:decision(),note:reason?.value.trim()||''});
     if(!alive())return;
     signed=true;clearTimeout(expires);
     if(result.next){
      view('작성 서명 완료','<p>서무를 대행하는 소장은 조치 확인란에도 직접 서명합니다.</p><button class="sig-go">확인 서명으로 이동</button>');
      q('.sig-go').onclick=()=>access();return;
     }
     view(decision()==='reject'?'반려가 완료되었습니다.':result.closed?'최종결재가 완료되었습니다.':'서명이 완료되었습니다.',
       '<p>'+esc(data.site)+' · '+esc(duty)+'</p>'+(modal?'<button class="sig-go">확인</button>':'<p>이제 이 창을 닫으셔도 됩니다.</p>'));
     if(modal)q('.sig-go').onclick=()=>root.close();
    },true);
   };
  }
  access();
 }
 window.enlPasswordSign=(incidentId,options)=>new Promise(resolve=>{
  const d=document.createElement('dialog');document.body.append(d);create(d,{incidentId},options,resolve);
 });
 const root=document.getElementById('enl-sign');
 if(!root)return;
 const key=location.hash.slice(1);
 history.replaceState(null,'',location.pathname);
 if(window.top!==window||!/^[a-f0-9-]{36}$/.test(key)){root.textContent='받으신 알림톡에서 서명 링크를 다시 열어 주세요.';return}
 window.addEventListener('pagehide',()=>root.replaceChildren());
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 create(root,{token:key});
})();
