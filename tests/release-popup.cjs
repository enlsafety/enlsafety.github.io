'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const meta=JSON.parse(fs.readFileSync('version.json'));
const rev=Number(meta.build.split('-r').pop());
const current=meta.version+'-r'+rev;
async function test(role,mobile){
  const dom=new JSDOM(`<meta name="enl-build" content="${current}"><div id="app"><div class="topbar">
    <div class="topbar-tools"></div><div class="user-wrap"><div class="user-menu"><button>로그아웃</button></div></div>
    </div></div>`,{url:'https://safety.enlife.co.kr/stable412.html',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,d=w.document,find=s=>d.querySelector(s),notice=()=>find('#enlUpdateNotice[open]');
  try{
    w.matchMedia=()=>({matches:mobile,addEventListener(){}});
    w.currentUser=()=>({role});
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
    w.HTMLDialogElement.prototype.close=function(){this.open=false};
    let remote=meta,dirty=false;
    w.fetch=async url=>{
      assert.equal(new URL(url,w.location.href).pathname,'/version.json');
      return {ok:!!remote,status:remote?200:503,json:async()=>remote};
    };
    w.enlIncidentHasUnsavedChanges=()=>dirty;
    const navigations=[];
    let retry;
    const timeout=w.setTimeout.bind(w);
    w.setTimeout=(fn,ms,...args)=>ms===15000?(retry=fn):timeout(fn,ms,...args);
    // Keep the old document alive to exercise re-renders while the new page loads.
    w.eval(fs.readFileSync('app-control-v410.js','utf8').replace('location.replace(u.toString())','window.navigate(u)'));
    w.navigate=url=>navigations.push(url.searchParams.get('_latest'));
    const check=w.enlCheckLatestVersion;
    await check();
    assert.equal(notice(),null);
    assert.ok(find('[data-app-version]').textContent.includes(current+' · 최신 버전'));
    assert.equal(!!find('[data-enl-global-update]'),role==='safety');
    remote=null;await check(true);
    assert.match(find('[data-app-version]').textContent,/확인 실패/);
    remote={...meta,build:meta.build.replace(/-r\d+$/,'-r'+(rev+1))};
    dirty=true;await check();assert.equal(notice(),null);
    dirty=false;await check();assert.equal(notice().dataset.build,remote.build);
    find('[data-update-later]').click();await check();assert.equal(notice(),null);
    await check(true);assert.ok(notice());
    assert.equal(d.querySelectorAll('#enlUpdateNotice').length,1);
    const shell=find('#app');
    shell.className='app-shell';
    shell.enlWorkspaceFrame={canSwitchAccount:()=>false};
    find('[data-update-now]').click();
    assert.deepEqual(navigations,[]);
    assert.equal(notice(),null);
    shell.enlWorkspaceFrame.canSwitchAccount=()=>true;
    await check(true);
    const apply=find('[data-update-now]');
    const inflight=check(true);
    apply.click();apply.click();
    shell.append(d.createElement('div'));
    await inflight;
    await check();await check(true);
    assert.deepEqual(navigations,[remote.build]);
    assert.equal(notice(),null,'no second prompt during navigation');
    assert.equal(find('#enlUpdateApplied'),null,'no completion until the target document loads');
    retry();await check();
    assert.equal(notice(),null,'no automatic repeat after interrupted navigation');
    await check(true);assert.ok(notice(),'manual retry available');
  }finally{w.close()}
}
(async()=>{await test('field',true);await test('safety',false);console.log('PASS release check, failure, draft protection, postpone, resume, single update prompt and interrupted navigation')})().catch(e=>{console.error(e);process.exitCode=1});
