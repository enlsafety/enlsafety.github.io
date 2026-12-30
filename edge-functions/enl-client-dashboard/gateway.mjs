// Future HTTPS customer origin only. No login, site choice, or access to the admin app.
// Inject the trusted client-view.html file at build time. Never serve this module as a browser script.
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('')
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))
function waiting(course){
 const status=document.getElementById('notice')
 let active=false,closed=false,timer,serial=0
 const stop=()=>{
  closed=true;clearTimeout(timer);document.querySelector('iframe')?.remove()
  status.hidden=false;status.textContent='조회가 종료되었습니다. 코스관리에서 다시 열어 주세요.'
 }
 async function post(path,body={}){
  const r=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8500)})
  if(!r.ok)throw Error()
  return r
 }
 async function view(){
  if(!active||closed||document.hidden)return
  const n=++serial
  clearTimeout(timer)
  try{
   const r=await post('summary',{flow_id:document.body.dataset.flow}),html=await r.text()
   if(n!==serial||closed||document.hidden)return
   let f=document.querySelector('iframe')
   if(!f||f.srcdoc!==html){
    f?.remove()
    f=document.createElement('iframe')
    f.title='안전관리 현황';f.setAttribute('sandbox','allow-scripts allow-modals')
    f.srcdoc=html;document.body.append(f)
   }
   status.hidden=true
   timer=setTimeout(view,30000)
  }catch{stop()}
 }
 if(!opener)return stop()
 timer=setTimeout(stop,60000)
 addEventListener('pagehide',stop)
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){serial++;document.querySelector('iframe')?.remove();clearTimeout(timer);if(!active)timer=setTimeout(stop,60000)}
  else if(active)view()
 })
 const receive=async e=>{
  if(closed||e.origin!==course||e.source!==opener||e.data?.type!=='enl-code'||e.data.flow_id!==document.body.dataset.flow)return
  removeEventListener('message',receive)
  try{
   await post('exchange',{code:e.data.code,flow_id:e.data.flow_id})
   clearTimeout(timer);active=true;window.opener=null;await view()
  }catch{stop()}
 }
 addEventListener('message',receive)
 opener.postMessage({type:'enl-ready',flow_id:document.body.dataset.flow},course)
}
export function createGateway({origin,course,api,key,template,live=false}){
 const marker='/*CLIENT_PAYLOAD*/null'
 const enabled=live===true&&[origin,course].every(x=>/^https:\/\/[a-zA-Z0-9.-]+$/.test(x))&&origin!==course&&/^https:\/\//.test(api)&&key?.length>=40&&template?.includes(marker)
 const cookie=(k,v,ttl)=>'__Host-'+k+'='+v+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+ttl
 const read=(req,k)=>(req.headers.get('cookie')||'').split(/;\s*/).find(x=>x.startsWith('__Host-'+k+'='))?.split('=')[1]
 const valid=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
 async function send(body){
  const r=await fetch(api,{method:'POST',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(body),signal:AbortSignal.timeout(7000)})
  if(!r.ok)throw Error()
  const v=await r.json()
  if(!v.ok)throw Error()
  return v
 }
 return async req=>{
  const url=new URL(req.url)
  const headers=new Headers({'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; frame-src 'self' about:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:"})
  const fail=()=>new Response('Access unavailable',{status:403,headers})
  if(!enabled||url.origin!==origin||url.search)return fail()
  try{
   if(req.method==='GET'&&url.pathname==='/start'){
    const nonce=hex(crypto.getRandomValues(new Uint8Array(32)))
    headers.append('Set-Cookie',cookie('flow',nonce,60))

    return new Response('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>이앤엘 안전관리</title><style>body{margin:0;font:16px sans-serif;text-align:center}iframe{border:0;width:100%;height:100vh;height:100dvh;display:block}</style><body data-flow="'+await sha(nonce)+'"><p id="notice">사업장 권한을 확인하고 있습니다.</p><script>('+waiting.toString()+')('+JSON.stringify(course)+')</script></body></html>',{headers})
   }
   if(req.method!=='POST'||req.headers.get('origin')!==origin||req.headers.get('content-type')!=='application/json')return fail()
   if(url.pathname==='/exchange'){
    const {code,flow_id}=await req.json(),nonce=read(req,'flow')
    if(!valid(code)||!valid(nonce)||await sha(nonce)!==flow_id)return fail()
    const v=await send({action:'exchange',code,flow_id})
    if(!valid(v.token))return fail()
    headers.append('Set-Cookie',cookie('flow','',0))
    headers.append('Set-Cookie',cookie('view-'+flow_id,v.token,900))
    return new Response(null,{headers,status:204})
   }
   const {flow_id}=await req.json()
   if(!valid(flow_id))return fail()
   const token=read(req,'view-'+flow_id)
   if(url.pathname!=='/summary'||!valid(token))return fail()
   const {result}=await send({action:'summary',token})
   if(!result?.name)return fail()
   return new Response(template.replace(marker,()=>JSON.stringify(result).replaceAll('<','\\u003c')),{headers})
  }catch{return fail()}
 }
}
