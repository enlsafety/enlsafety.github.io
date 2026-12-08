// Same-app workspace. The endpoint is derived from this shell's own incident API.
(() => {
  const tokenPattern = /^[0-9a-f-]{36}\.[0-9a-f]{64}$/;
  const casePattern = /^inc-sign-[0-9a-f-]{36}$/;
  let opened;
  function actor(){return window.enlCurrentActor?.();}
  function target(){
    const params=new URLSearchParams(location.hash.slice(1));
    if(location.hash==='#solo-test')return {};
    const invite=params.get('solo')||params.get('test-sign');
    if(/^solo_[a-f0-9-]{36}$/.test(invite||''))return {invite};
    const token=params.get('test-sign'),id=params.get('test-case');
    if(tokenPattern.test(token||''))return {token};
    if(casePattern.test(id||''))return {id};
    return null;
  }
  function open(route){
    const u=actor();
    if(!u || opened)return;
    const owner=u.role==='safety'&&u.name==='박태영';
    if(!owner && !(route && u.role==='manager'))return;
    const dialog=document.createElement('dialog'),close=document.createElement('button'),frame=document.createElement('iframe');
    dialog.setAttribute('aria-label','테스트 사고보고');dialog.style.cssText='width:min(840px,98vw);max-width:98vw;padding:8px;border:1px solid #a8bece;border-radius:12px;';
    close.textContent='통합앱으로 돌아가기';close.type='button';close.style.cssText='min-height:44px;padding:8px 16px';
    frame.title='테스트 사고보고 및 전자서명';frame.style.cssText='display:block;width:100%;height:75vh;height:75dvh;border:0';
    const host={
      route,role:u.role,
      url(field,value){
        const url=new URL('stable412.html',location.href);url.hash=new URLSearchParams({[field]:value}).toString();
        return url.href;
      },
      async call(body){
        const now=actor();
        if(!now || now.id!==u.id || now.role!==u.role){dialog.close();throw Error('login_required');}
        const endpoint=window.enlIncidentTestEndpoint;
        const project='wjelumpbjklfrdjxbesj';
        if(endpoint!=='https://'+project+'.supabase.co/functions/v1/enl-solo-sign')throw Error('통합앱의 검수 서버 연결을 확인하세요.');
        const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',referrerPolicy:'no-referrer',
          body:JSON.stringify({...body,actor:{id:now.id,role:now.role}})});
        const data=await response.json();if(!response.ok)throw Error(data.error||'staging_error');return data;
      }
    };
    frame.enlTestHost=host;frame.src='pilots/incident-approval/signing/web/?embedded=1&solo=4';
    dialog.append(close,frame);document.body.append(dialog);opened=dialog;
    close.onclick=()=>dialog.close();
    dialog.onclose=()=>{opened=null;dialog.remove();if(route)history.replaceState(null,'',location.pathname+location.search);};
    dialog.showModal();
  }
  document.addEventListener('click',e=>{if(e.target.closest?.('[data-test-incident]'))open(null);});
  let watcher;
  function resume(){
    watcher?.disconnect();watcher=null;
    const route=target();if(!route)return;
    if(actor()){open(route);return;}
    watcher=new MutationObserver(()=>{if(actor()){watcher.disconnect();open(route);}});
    watcher.observe(document.body,{childList:true,subtree:true});
  }
  window.addEventListener('hashchange',resume);
  resume();
})();
