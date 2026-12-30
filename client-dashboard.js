// Safety manager workspace. Customer data only crosses into a sandboxed, offline document.
(()=>{
'use strict'
const url='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-hq-auth/client-dashboard'
const labels={incident:'사고 현황',education:'안전교육',tbm:'작업 전 안전회의(TBM)',corrective:'개선조치',organization:'안전보건조직',policy:'경영방침·목표',risk:'위험성평가·점검'}
const events={preview:'관리자 미리보기',ready:'연동 허용 설정 저장',saved:'비공개 설정 저장',issue:'연동 코드 발급',exchange:'고객사 인증',view:'고객사 조회',revoke:'연동 권한 회수'}
const messages={denied:'로그인 상태와 안전관리자 권한을 확인해 주세요.',site_closed:'종료되거나 비활성화된 사업장입니다.',invalid_count:'계획과 실적을 함께 입력하고, 실적이 계획 또는 대상보다 큰지 확인하세요.',invalid_code:'사업장 코드는 영문, 숫자, 밑줄, 붙임표만 48자까지 가능합니다.',code_required:'연동을 허용하려면 코스관리 사업장 코드가 필요합니다.',code_in_use:'이미 다른 사업장에서 사용 중인 코드입니다.',select_section:'공개 항목을 하나 이상 선택하세요.',changed:'다른 곳에서 수정했습니다. 목록으로 돌아가 다시 열어 주세요.',policy_changed:'경영방침이 변경됐습니다. 설정을 다시 열어 주세요.',invalid_copy:'공개 문구에 연락처, 링크, 예산 또는 내부 정보가 있는지 확인하세요.',invalid_period:'조회 기간이 바뀌었습니다. 목록을 새로고침하세요.'}
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const time=s=>s?new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'}):'없음'
const css=`
*{box-sizing:border-box} :host{min-width:0;color:#173350;font:15px/1.5 'Pretendard','Malgun Gothic',sans-serif;letter-spacing:-.03em}
h2,h3,p{margin:0}h2{font-size:21px}h3{font-size:16px;margin-bottom:10px}
button,input,select,textarea{font:inherit;letter-spacing:inherit;border:1px solid #ccdaea;background:white;border-radius:9px;padding:9px 12px;color:#153659;max-width:100%;min-width:0}
input,textarea,select{font-size:16px}button{font-size:14px;cursor:pointer;font-weight:650;min-height:41px}
button:hover{border-color:#2670d1;color:#1562cc;background:#edf6ff}button:disabled{opacity:.55;cursor:default}
.primary{background:#1766d8;color:white;border-color:#1766d8}.head,.line,.buttons,.bar{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.head,.line{justify-content:space-between}
.bar{margin:16px 0}.bar input{flex:1}.line{border-top:1px solid #e4ebf4;padding:13px 3px}
.info,.block{border-radius:13px;padding:15px;margin:14px 0;background:#edf6ff;color:#214e80}.block{background:white;border:1px solid #d9e3ef;color:inherit}
small,.muted{font-size:13px;color:#5c708a;display:block;margin-top:4px}.badge{border-radius:5px;font-size:12px;background:#f0f3f8;padding:4px 7px;color:#57697e;white-space:nowrap}.on{color:#006d56;background:#ddf6ee}.off{background:#f7f8fa;color:#687587}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(192px,100%),1fr));gap:10px}
label{display:block;font-size:14px}input[type=checkbox]{width:18px;height:18px;vertical-align:middle;accent-color:#1766d8}
textarea,input:not([type=checkbox]){display:block;width:100%;margin-top:4px}textarea{resize:vertical}
iframe{display:block;width:100%;height:77vh;height:77dvh;border:1px solid #dce7f3;border-radius:12px;margin-top:12px}
[role=alert]{color:#ae3323;padding:8px 0}strong{overflow-wrap:anywhere}
@media(max-width:600px){h2{font-size:18px}.line>.buttons{width:100%}.line>.buttons button{flex:auto;padding:8px}.bar input{flex-basis:100%}.block,.info{padding:12px}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}button{min-height:44px}.head select{flex:1}.head{gap:6px}iframe{width:calc(100% + 26px);margin-inline:-13px}}
`
function mount(panel,sameUser){
 if(!sameUser()||window.enlCurrentActor?.()?.role!=='safety')return
 const root=panel.attachShadow({mode:'open'})
 root.innerHTML='<style>'+css+'</style><div id="main"></div>'
 const $=s=>root.querySelector(s), main=$('#main')
 let data,query='',filter='',seq=0,dirty=false,saving=false,screen='list'
 const valid=n=>seq===n&&sameUser()&&panel.isConnected
 async function api(action,site,input){
  const actor=window.enlCurrentActor()
  if(!sameUser()||actor?.role!=='safety')throw Error('denied')
  const resp=await fetch(url,{method:'POST',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-ENL-App':'incident-report-v2'},body:JSON.stringify({action,actor:{id:actor.id,role:actor.role},...window.enlIncidentAuthProof(),site,input})})
  const v=await resp.json()
  if(!resp.ok||!v.ok)throw Error(v.message)
  return v
 }
 const error=e=>messages[e.message]||'불러오거나 저장하지 못했습니다. 네트워크와 로그인 상태를 확인한 뒤 다시 시도하세요.'
 panel.canLeave=()=>!saving&&(!dirty||confirm('저장하지 않은 변경사항을 버릴까요?'))
 panel.backOne=()=>{if(screen==='list')return false;if(panel.canLeave())list();return true}
 const back='<button id="back">‹ 사업장 목록</button>'
 async function list(msg=''){
  const n=++seq
  dirty=false;screen='list'
  main.innerHTML='<p>사업장 목록을 불러오는 중입니다.</p>'
  try{
   const v=await api('list')
   if(!valid(n))return
   data=v
   const active=data.sites.filter(s=>s.active),enabled=active.filter(s=>s.enabled)
   main.innerHTML=`<div class="head"><h2>고객사 대시보드 관리</h2><button id="refresh">새로고침</button></div>
   <div class="info"><strong>${v.bridgeReady?'코스관리 연동 사용 가능':'코스관리 연동 전 · 외부 조회 차단'}</strong>　운영 ${active.length}곳 · 연동 허용 ${enabled.length}곳
   <small>${v.bridgeReady?'허용한 사업장에 한해 인증된 고객사가 조회할 수 있습니다.':'지금은 안전관리자만 사업장별 공개 화면을 미리 볼 수 있습니다.'}</small></div>
   <p role="status">${esc(msg)}</p><div class="bar"><input aria-label="사업장 검색" type="search" placeholder="사업장명 또는 코드 검색" value="${esc(query)}"><select aria-label="상태"><option value="">전체 사업장</option><option value="active">운영 중</option><option value="on">연동 허용</option><option value="off">비공개</option><option value="closed">종료·비활성</option></select></div><div id="rows"></div>`
   $('#refresh').onclick=()=>list()
   $('select').value=filter
   $('select').onchange=e=>{filter=e.target.value;paint()}
   $('input').oninput=e=>{query=e.target.value;paint()}
   function paint(){
    $('#rows').innerHTML=data.sites.map((s,i)=>{
     const state=s.active?s.enabled?'on':'off':'closed'
     if(filter&&(filter==='active'?!s.active:filter!==state)||!(s.name+' '+(s.code||'')).toLowerCase().includes(query.trim().toLowerCase()))return ''
     return `<div class="line ${s.active?'':'off'}"><div><strong>${esc(s.name)}</strong> <span class="badge ${state==='on'?'on':''}">${s.active?s.enabled?'연동 허용':'비공개':'종료·비활성'}</span>
     <small>${esc(s.code||'코드 미등록')}　·　최근 고객사 조회 ${time(s.visited)}</small></div><div class="buttons" data-i="${i}">${s.active?'<button class="primary" data-act="preview">화면 미리보기</button><button data-act="settings">공개 설정</button>':''}<button data-act="audit">이력</button></div></div>`
    }).join('')||'<p>조건에 맞는 사업장이 없습니다.</p>'
   }
   $('#rows').onclick=e=>{const a=e.target.dataset.act;if(a)open(a,data.sites[e.target.parentNode.dataset.i])}
   paint()
  }catch(e){if(valid(n)){main.innerHTML='<p role="alert">'+error(e)+'</p><button>다시 시도</button>';$('button').onclick=()=>list()}}
 }
 async function open(act,s,period){
  const n=++seq
  screen=act;dirty=false
  main.innerHTML='<div class="head">'+back+'<strong>'+esc(s.name)+' · '+({preview:'고객사 미리보기',settings:'공개 설정',audit:'최근 이력 50건'})[act]+'</strong><div class="buttons" id="tools"></div></div><div id="out">조회 중입니다.</div>'
  $('#back').onclick=panel.backOne
  if(!panel.hidden)window.scrollTo(0,0)
  const out=$('#out')
  try{
   const v=await api(act,s.id)
   if(!valid(n))return
   if(act==='audit'){
    out.innerHTML=v.logs.map(r=>'<div class="line"><strong>'+esc(events[r.event]||'조회')+'</strong>'+time(r.at)+'</div>').join('')||'<p class="info">기록이 없습니다.</p>'
   }else if(act==='preview'){
    const response=await fetch('client-view.html?v=2',{cache:'no-store'})
    // Only the versioned template may run with the selected site's summary.
    const source=await response.text(),marker='/*CLIENT_PAYLOAD*/null'
    const template=source.split('<!--enl-client-view-end-->')[0].replaceAll('\r\n','\n')
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(template))
    if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!=='2daa90a87de28af1fcff551a6a9e8e35553926f0308a755e7cfa15e36d0bf02c')throw Error('template_changed')
    const html=template+'</body></html>'
    if(!valid(n))return
    if(!response.ok||!html.includes(marker))throw Error()
    $('#tools').innerHTML='<select aria-label="미리보기 사업장">'+data.sites.map((x,i)=>x.active?'<option value="'+i+'" '+(s===x?'selected':'')+'>'+esc(x.name)+'</option>':'').join('')+'</select><button>공개 설정</button>'
    $('#tools select').onchange=e=>open('preview',data.sites[e.target.value])
    $('#tools button').onclick=()=>open('settings',s,period)
    const frame=document.createElement('iframe')
    frame.title='고객사 화면 미리보기'
    frame.setAttribute('sandbox','allow-scripts allow-modals')
    frame.srcdoc=html.replace(marker,()=>JSON.stringify({...v.result,initialPeriod:period}).replaceAll('<','\\u003c'))
    out.replaceChildren(frame)
   }else settings(s,v,n,period||data.periods.at(-1))
  }catch(e){if(valid(n))out.innerHTML='<p role="alert">'+error(e)+'</p>'}
 }
 function settings(s,v,n,period){
  const c=v.config
  const fields={learnTotal:'교육 대상(명)',learnDone:'이수(명)',meetingTotal:'TBM 계획(회)',meetingDone:'실시(회)',inspections:'안전점검(회)'}
  $('#out').innerHTML=`<form>
   <div class="block"><h3>코스관리 연동</h3><div class="buttons"><input aria-label="사업장 코드" value="${esc(c.code)}" id="code" maxlength="48" placeholder="코스관리 사업장 코드" style="max-width:290px"><label><input type="checkbox" id="enabled" ${c.enabled?'checked':''}> 이 사업장 연동 허용</label></div>
   <small>${data.bridgeReady?'저장하면 기존 고객사 인증이 종료됩니다.':'코드 없이도 비공개로 저장하고 미리 볼 수 있습니다. 외부 연동은 아직 차단되어 있습니다.'}</small></div>
   <div class="block"><h3>고객사에 보여 줄 항목</h3><div class="grid">${Object.entries(labels).map(([k,t])=>'<label><input type="checkbox" name="section" value="'+k+'" '+(c.sections.includes(k)?'checked':'')+'> '+t+'</label>').join('')}</div><small>사고·개선조치는 승인·종결 건만, 안전보건 서류는 확정된 내용만 요약합니다. 원본과 결재 내역은 제공하지 않습니다.</small>
   ${c.policyRevision!=null?'<label style="display:block;margin-top:16px">경영방침 공개 요약 (선택, 300자 이내)<textarea id="copy" maxlength="300" rows="3" placeholder="고객사에 보여 줄 방침의 핵심 내용을 입력하세요.">'+esc(c.copy)+'</textarea></label><small>이 문구가 그대로 표시됩니다. 성명·연락처·예산·내부 정보는 제외하세요. 방침이 개정되면 다시 작성해야 합니다.</small>':'<small>승인된 경영방침이 확인되면 공개 요약을 작성할 수 있습니다.</small>'}</div>
   <div class="block"><div class="head"><h3>월별 실적 보완</h3><select aria-label="실적 입력 월" id="period">${data.periods.slice().reverse().map(m=>'<option '+(m===period?'selected':'')+'>'+m+'</option>').join('')}</select></div>
   <div class="grid">${Object.entries(fields).map(([k,t])=>'<label>'+t+'<input type="number" inputmode="numeric" min="0" max="100000" step="1" placeholder="미집계" name="'+k+'"></label>').join('')}</div>
   <small>월별로 확인된 합계만 입력하세요. 빈칸은 미집계, 대상과 실적을 모두 0으로 입력하면 대상 없음으로 표시합니다. 안전점검은 위험성평가와 함께 표시됩니다.</small></div>
   <p role="alert"></p><div class="buttons"><button type="submit" value="preview" class="primary">저장 후 미리보기</button><button type="submit">저장</button></div></form>`
  const form=$('form'), keys=Object.keys(fields)
  let changed=false
  function fill(){
   const a=v.monthly.find(x=>x.period===period)?.stats
   for(const k of keys)form.elements[k].value=a?.[k]??''
   changed=false
  }
  fill()
  form.oninput=e=>{if(e.target.id!=='period')dirty=true;if(keys.includes(e.target.name))changed=true}
  $('#period').onchange=e=>{
   if(changed&&!confirm('저장하지 않은 월 실적을 버릴까요?')){e.target.value=period;return}
   period=e.target.value;fill()
  }
  form.onsubmit=async e=>{
   e.preventDefault()
   if(saving||!valid(n))return
   const input={revision:c.revision,code:$('#code').value,enabled:$('#enabled').checked,sections:new FormData(form).getAll('section'),copy:$('#copy')?.value||'',policyRevision:c.policyRevision,period,stats:Object.fromEntries(keys.map(k=>[k,form.elements[k].value===''?null:form.elements[k].valueAsNumber]))}
   if(data.bridgeReady&&input.enabled&&!confirm('선택한 항목을 해당 고객사에 공개할까요?'))return
   saving=true;form.inert=true;$('[role=alert]').textContent='저장 중입니다.'
   try{
    await api('save',s.id,input)
    if(!valid(n))return
    dirty=false
    if(e.submitter?.value==='preview')open('preview',s,period)
    else list(s.name+' 설정을 저장했습니다.')
   }catch(err){if(valid(n))$('[role=alert]').textContent=error(err)}
   finally{form.inert=false;saving=false}
  }
 }
 list()
}
window.ENLClientDashboard={mount}
})()
