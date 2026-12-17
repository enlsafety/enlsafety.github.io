/* Tab-local incident navigation × two app windows. No network or real records. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=p=>fs.readFileSync(require('node:path').join(__dirname,'..',p),'utf8');
const push=read('push-session-v425.js'),sw=read('sw-v418.js'),update=read('app-control-v410.js');
const base='https://safety.enlife.co.kr/stable412.html';
const shared=new Map([['enl_pending_push_incident_v425',JSON.stringify({incidentId:'fixture-01',kind:'',at:Date.now()})]]);
const accesses=[];
const store={getItem:k=>{accesses.push(['get',k]);return shared.get(k)||null;},setItem:(k,v)=>{accesses.push(['set',k]);shared.set(k,v);},removeItem:k=>{accesses.push(['remove',k]);shared.delete(k);}};
function makeTab(url,role='safety',authorized=true){
  let viewer=role,shown=null;
  const hits=[],queued=new Map(),handlers=new Map();let n=0;
  const loc={href:url};
  const doc={
    visibilityState:'visible',
    addEventListener:(name,fn)=>handlers.set('doc:'+name,fn),
    querySelector:sel=>sel==='#modalRoot .modal'?shown:null,
    createElement:()=>({dataset:{},dispatchEvent(){},remove(){}}),
    body:{appendChild(){}}
  };
  const win={
    addEventListener:(name,fn)=>handlers.set(name,fn),
    enlCurrentActor:()=>viewer?{id:'fixture-account',role:viewer,name:'fixture'}:null,
    enlOpenIncidentReview:(id,admin)=>{hits.push([id,admin]);shown={dataset:{}};},
    enlIncidentPullNow:async()=>{},
    renderShell:()=>{},
    data:{incidents:authorized?[{id:'fixture-01',status:'reported',category:'property'}]:[]}
  };
  vm.runInNewContext(push,{window:win,URL,location:loc,localStorage:store,
    navigator:{},document:doc,history:{state:{},replaceState:(_,__,path)=>{loc.href=new URL(path,loc.href).href;}},
    MouseEvent:class {},console,setTimeout:fn=>{queued.set(++n,fn);return n;},clearTimeout:i=>queued.delete(i)});
  const flush=async()=>{
    for(let i=0;i<10;i++){
      for(const [id,fn] of [...queued]){if(queued.delete(id))fn();}
      await new Promise(resolve=>setImmediate(resolve));
    }
  };
  return {loc,hits,flush,fire:key=>handlers.get(key)?.(),signIn:r=>{viewer=r;win.renderShell();}};
}
(async()=>{
  const old=makeTab(base+'?view=unrelated'),fresh=makeTab(base+'?incident=fixture-01&_latest=1#route-test','');
  await Promise.all([old.flush(),fresh.flush()]);
  old.fire('doc:visibilitychange');await old.flush();
  assert.deepEqual(old.hits,[],'old app never consumes pending links from the shared store');
  assert.deepEqual(fresh.hits,[],'no incident modal before authorization');
  assert.equal(new URL(fresh.loc.href).searchParams.get('incident'),'fixture-01','pending through sign-in');
  fresh.signIn('safety');old.fire('pageshow');
  await Promise.all([old.flush(),fresh.flush()]);
  assert.deepEqual(fresh.hits,[['fixture-01',true]]);
  assert.deepEqual(old.hits,[]);
  assert.equal(old.loc.href,base+'?view=unrelated','other window location remains intact');
  assert.equal(fresh.loc.href,base+'?_latest=1#route-test','only route keys removed when opened');
  fresh.fire('pageshow');await fresh.flush();assert.equal(fresh.hits.length,1);
  const denied=makeTab(base+'?incident=fixture-01','field',false),worker=makeTab(base+'?incident=fixture-01','worker');
  await Promise.all([denied.flush(),worker.flush()]);
  assert.deepEqual(denied.hits,[]);assert.deepEqual(worker.hits,[]);
  const a=sw.indexOf("self.addEventListener('notificationclick'");
  assert.ok(a>=0);
  const seen=[],listeners={};const origin=new URL(base).origin;
  const self={location:{origin},addEventListener:(k,f)=>listeners[k]=f,clients:{
    matchAll:async()=>[{url:base,focus:async()=>seen.push('focused-existing'),navigate:async path=>seen.push(path)}],
    openWindow:async path=>seen.push(['opened',path])
  }};
  vm.runInNewContext(sw.slice(a),{self,URL,encodeURIComponent});
  let work;
  listeners.notificationclick({notification:{data:{incidentId:'fixture-01',kind:'incident_progress'},close(){}},waitUntil:p=>work=p});
  await work;
  assert.deepEqual(seen,['focused-existing',base+'?push=1&incident=fixture-01&kind=incident_progress']);
  const notified=makeTab(seen[1]);await notified.flush();
  assert.deepEqual(notified.hits,[['fixture-01',true]]);
  assert.equal(notified.loc.href,base);
  assert.equal(accesses.filter(([,k])=>k==='enl_pending_push_incident_v425').length,0,'no legacy route storage touch');
  const ua=update.indexOf('  function goLatest(t)'),ub=update.indexOf('  async function globalCall',ua);
  assert.ok(ua>=0&&ub>ua);
  const loc={href:base+'?incident=fixture-01&kind=incident_progress&push=1',replace(v){this.href=v;}};
  const uc={window:{ENLHub:{inspectionLink:()=>null}},location:loc,URL,CURRENT_BUILD:'4.8.13-r240'};
  vm.createContext(uc);vm.runInContext(update.slice(ua,ub),uc);
  uc.goLatest({entry:'stable412.html',build:'stable-4813-r241'});
  assert.equal(new URL(loc.href).searchParams.get('incident'),'fixture-01');
  assert.equal(new URL(loc.href).searchParams.get('kind'),'incident_progress');
  assert.equal(new URL(loc.href).searchParams.get('push'),'1');
  console.log('Two-window isolation, delayed sign-in, role guard, existing notification focus and updater retention all passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
