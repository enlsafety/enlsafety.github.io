/* Isolated UI routing fixture; no network calls, accounts, or data writes. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const crypto=require('node:crypto');
const read=p=>fs.readFileSync(require('node:path').join(__dirname,'..',p),'utf8');
const cut=(s,start,end)=>{const a=s.indexOf(start),b=s.indexOf(end,a);assert.ok(a>=0&&b>a,start);return s.slice(a,b);};
const shell=read('app-shell-v411.js'),dash=read('platform-dashboard.js'),control=read('app-control-v410.js');
const blank=()=>({attrs:{},children:[],setAttribute(k,v){this.attrs[k]=v},append(...c){this.children.push(...c)}});
let role='safety',signedIn=false;
const calls=[], routes=[];
const domain='https://safety.enlife.co.kr',base=domain+'/stable412.html';
const qs='?enlRoute=organization&site=s09&doc=chart';
const loc={href:base+qs,replace:url=>{loc.href=url;}};
const u={},status={};
const pause=()=>new Promise(resolve=>setImmediate(resolve));
const ctx={
  URL,location:loc,window:{open:(...args)=>calls.push(args)},document:{createElement:blank},
  history:{state:{},replaceState:(_,__,path)=>{loc.href=new URL(path,loc.href).href;}},
  currentUser:()=>({role}),roleNorm:x=>x,sameUser:()=>signedIn,u,status,
  catalog:{},org:null,policy:null,risk:null,currentView:'platform',active:'home',
  historyShortcuts(){},navigation(){},paintTabs(){},paintApprovals(){},renderArtwork(){},host:{},
  selectTab:(...a)=>{routes.push(a);return Promise.resolve(true);},CURRENT_BUILD:'4.8.13-r238'
};
vm.createContext(ctx);
vm.runInContext(
  cut(shell,'function mountHarnessLauncher','  function buildShell')+
  cut(dash,'function inspectionLink','\n function mount')+
  cut(dash,'let inspectionLinkHandled','\n  function historyShortcuts')+
  cut(control,'function goLatest','\n  async function globalCall'),
  ctx
);
const top=blank();
for(const r of ['manager','executive','field','worker',''])ctx.mountHarnessLauncher(r,top);
assert.equal(top.children.length,0);
ctx.mountHarnessLauncher('safety',top);
assert.equal(top.children.length,1);
assert.match(top.children[0].attrs['aria-label'],/새 창/);
top.children[0].onclick();
assert.equal(new URL(calls[0][0]).protocol,'https:');
assert.equal(calls[0][1],'_blank');
assert.match(calls[0][2],/popup.*noopener.*noreferrer/);
role='worker';top.children[0].onclick();assert.equal(calls.length,1);
for(const doc of ['chart','appointment','certificate']){
  assert.equal(ctx.inspectionLink(base+qs.replace('chart',doc))?.doc,doc);
}
for(const q of ['?enlRoute=organization&site=s09&site=s05&doc=chart','?enlRoute=organization&site=%3Cscript%3E&doc=chart','?enlRoute=organization&site=s09&doc=custom','?incident=x','?enlRoute=other&site=s09&doc=chart']){
  assert.equal(ctx.inspectionLink(base+q),null,q);
}
assert.equal(ctx.inspectionLink(domain+'/'+qs),null);
assert.match(dash,/await tool\.open\(resume\?\.site\)/);
assert.match(dash,/b\.dataset\.owner===resume\.site&&b\.dataset\.doc===resume\.doc/);
ctx.window.ENLHub={inspectionLink:ctx.inspectionLink};
(async()=>{
  ctx.afterCards({});
  assert.equal(routes.length,0,'no pre-auth navigation');
  assert.equal(loc.href,base+qs,'logged-out link retained');
  signedIn=true;
  for(const r of ['worker','field','manager','executive']){u.role=r;ctx.afterCards({});}
  assert.equal(routes.length,0,'non-safety accounts never route');
  u.role='safety';
  ctx.goLatest({entry:'stable412.html',build:'stable-4813-r239'});
  assert.equal(new URL(loc.href).searchParams.get('site'),'s09','update preserved authorized destination request');
  ctx.afterCards({});
  assert.equal(routes.length,1,'authorized cold mount processes the bookmark');
  assert.equal(routes[0][0],'organization');
  assert.equal(routes[0][4].doc,'chart');
  assert.equal(routes[0][4].site,'s09');
  await pause();
  assert.equal(new URL(loc.href).searchParams.has('enlRoute'),false,'consumed routing params');
  assert.equal(new URL(loc.href).searchParams.get('_latest'),'stable-4813-r239','unrelated update metadata preserved');
  ctx.afterCards({});
  assert.equal(routes.length,1,'no unsolicited re-open on model refresh');
  loc.href=base+'?incident=inc-x&push=active#solo=solo-example';
  ctx.goLatest({entry:'stable412.html',build:'stable-4813-r239'});
  assert.equal(new URL(loc.href).searchParams.has('enlRoute'),false,'unrelated URL behavior unchanged');
  const stable=read('stable412.html'), meta=JSON.parse(read('version.json'));
  assert.equal(crypto.createHash('sha256').update(stable).digest('hex'),meta.shellSha256);
  for(const f of ['app-shell-v411.js','app-control-v410.js','platform-dashboard.js','platform-dashboard.css']){
    assert.match(stable,new RegExp(f.replaceAll('.','\\.')+'\\?[^"]+&amp;harness=4813-r238(?:&amp;[^"]+)?"'));
  }
  console.log('Harness launcher, role gates, bookmarked route, update continuity, and asset integrity passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
