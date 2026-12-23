'use strict';
// Synthetic browser and database only. Every outgoing request is intercepted.
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{fixture}=require('./login-proof-edge.cjs');
const digest=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
(async()=>{
 const {db,call,mailbox}=await fixture(true);
 const browser=await chromium.launch(process.env.CHROME_EXE?{executablePath:process.env.CHROME_EXE,args:['--no-sandbox']}:{});
 try{
  await db.exec(require('node:fs').readFileSync('supabase/migrations/20261222042338_joint_site_password_sync.sql','utf8'));
  await db.exec("create table private.enl_talk_contacts(user_id text primary key,person text,email text,phone text);insert into private.enl_talk_contacts values('qa-auth-manager-472','QA 관리자','qa.manager@enlife.co.kr','01000000123');update enl_site_personnel set phone='01000000123'");
  for(const [role,name,width,initial,next] of [['field','QA 현장',320,false,'654321'],['manager','QA 관리자',1366,true,'abcdef'],['worker','QA 근로자',390,true,'a2345b']]){
   const hq=role==='manager',id='qa-auth-'+role+'-472',key=(hq?'hq:':'site:')+id,email='qa.'+role+'@enlife.co.kr';
   if(hq)await db.query('update enl_hq_users set email=$1,password_hash=$2 where user_id=$3',[email,digest('0123'),id]);
   else await db.query('update enl_site_personnel set email=$1,pin_hash=$2 where personnel_id=$3',[role==='worker'?null:email,digest('0123'),id]);
   await db.query("update private.enl_password_schedule set verified_email=$1,initial=$2,reminder_after=now()+interval '1 month' where account_key=$3",[role==='worker'?null:email,initial,key]);
   // Only the other assignment is directly verified, as for a joint-site manager.
   if(role==='field'){
    await db.exec("insert into enl_site_master(site_id,site_name,active) values('qa-second','QA 두 번째 사업장',true)");
    await db.query("update private.enl_account_email_owners set account_key='joint:'||address where account_key=$1",[key]);
    await db.query("insert into private.enl_joint_site_email_members(account_key,address) values($1,$2),('site:qa-second-manager',$2)",[key,email]);
    await db.query("insert into enl_site_personnel(personnel_id,site_id,name,job_title,access_role,active,email,pin_hash,source) values('qa-second-manager','qa-second','QA 현장','현장소장','field',true,$1,$2,'joint-site-assignment')",[email,digest('qa-fixture')]);
    await db.query("update private.enl_password_schedule set verified_email=case when account_key='site:qa-second-manager' then $1 else null end where account_key in ($2,'site:qa-second-manager')",[email,key]);
   }
   const p=await browser.newPage({viewport:{width,height:620},serviceWorkers:'block'});
   const errors=[],calls=[];
   p.setDefaultTimeout(4500);
   p.on('pageerror',e=>errors.push(e.message));
   p.on('dialog',d=>d.accept());
   await p.route('**/*',r=>r.request().resourceType()==='document'?r.fulfill({contentType:'text/html',body:'<!doctype html><div id="app"></div><div id="modalRoot"></div>'}):r.abort());
   await p.exposeFunction('qaCall',async(body,account)=>{
    calls.push(body.action);
    const r=await call(body,account?'account':'login');
    if(r.status>=400)errors.push([body.action,r.status,r.body.message]);
    return r;
   });
   try{
    await p.goto('https://qa.test/');
    await p.evaluate(()=>{
     Object.assign(window,{currentUser:()=>null,roleName:()=>'',renderLogin:()=>{},openUserModal:()=>{},openAdminPasswordReset:()=>{},session:{},data:{users:[],sites:[]},currentView:'home',saveSession:()=>{},saveData:()=>{},nowISO:()=>new Date().toISOString(),userById:id=>data.users.find(u=>u.id===id),siteById:()=>null,renderShell:()=>{app.innerHTML='<div id="view">OK</div>'}});
     window.sha256=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),b=>b.toString(16).padStart(2,'0')).join('');
     window.fetch=async(url,init)=>{
      const r=await qaCall(JSON.parse(init.body),url.endsWith('/enl-account-v420'));
      return Response.json(r.body,{status:r.status});
     };
    });
    for(const path of ['device-auth.js','auth-v411.js','account-security-v420.js'])await p.addScriptTag({path});
    const start=async()=>{
     await p.evaluate(()=>{session={};enlDeviceAuth.clear();enlRenderLogin()});
     await p.fill('#loginName411',name);
     if(role==='field')await p.locator('.login411-aff-btn').filter({hasText:'가상 사업장'}).click();
    };
    const signIn=async value=>{
     await p.fill('#loginPassword411',value);await p.click('#loginSubmit411');
    };
    await start();
    await p.waitForSelector('#loginPassword411');assert.equal(await p.locator('.password-start').count(),1);
    await p.check('#rememberPw411');
    for(let attempt=0;attempt<2;attempt++){
     await signIn('0123');await p.waitForSelector('dialog[open] #enl420New');
     assert.equal(await p.locator('dialog input').count(),2);
     assert.ok(await p.evaluate(()=>!currentUser()&&!enlDeviceAuth.active()&&document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+1));
     if(!attempt){await p.click('dialog [data-cancel]');await p.waitForSelector('#loginSubmit411:enabled')}
    }
    const submit=async (a,b=a)=>{
     await p.fill('#enl420New',a);await p.fill('#enl420New2',b);await p.click('#enl420SelfForm [type=submit]');
    };
    await submit('12345');await submit('1    2');await submit(next,'mismatch');
    assert.ok(!calls.includes('password_change_self'));
    await submit(next);await p.waitForSelector('#view');
    assert.equal(await p.evaluate(()=>enlDeviceAuth.active().policy.initial),false);
    if(role!=='worker')assert.equal(await p.evaluate(()=>currentUser().pinHash||currentUser().passwordHash),digest(next));
    await start();await signIn(next);await p.waitForSelector('#view');
    assert.equal(await p.locator('dialog[open]').count(),0);
    await start();await p.waitForSelector('#loginPassword411[data-restored]');assert.equal(await p.locator('.password-start').count(),0);
    await p.click('#loginSubmit411');await p.waitForSelector('#view');
    assert.equal(calls.filter(x=>x==='password_change_self').length,1);
    if(role==='field'){
     // Use the saved current proof and the normal destination login, with no password prompt.
     await p.addScriptTag({path:'site-switcher.js'});
     await p.evaluate(()=>{
      window.saveSession=()=>sessionStorage.setItem('qa-next-site',currentUser().siteId);
      enlMountSiteSwitch(currentUser(),document.getElementById('view'));
     });
     await p.click('[data-site-switch]');
     await p.selectOption('.joint-site-dialog select','site:qa-second-manager');
     assert.ok(await p.locator('.joint-site-dialog input').isHidden());
     await Promise.all([p.waitForEvent('load'),p.click('.joint-site-dialog [type=submit]')]);
     assert.equal(await p.evaluate(()=>sessionStorage.getItem('qa-next-site')),'qa-second');
     // Exercise the safety reset form, including native HTML minimum length.
     await db.query("update enl_hq_users set email='qa.safety@enlife.co.kr',password_hash=$1 where user_id='qa-auth-safety-472'",[digest('fixture-only')]);
     await db.exec("update private.enl_password_schedule set initial=false,next_prompt=now()+interval '1 year',verified_email='qa.safety@enlife.co.kr' where account_key='hq:qa-auth-safety-472'");
     const admin=await call({action:'login_hq',name:'QA 안전',affiliationId:'dept:qa',passwordHash:digest('fixture-only')});
     await p.evaluate(r=>{
      Object.assign(window,{session:{manager:r.user},currentUser:()=>r.user,roleName:()=>'',renderLogin:()=>{},openUserModal:()=>{},openAdminPasswordReset:()=>{},data:{users:[],sites:[]}});
      window.openModal=html=>document.getElementById('modalRoot').innerHTML=html;
      window.closeModal=()=>document.getElementById('modalRoot').replaceChildren();
      window.fetch=async(url,init)=>{
       const out=await qaCall(JSON.parse(init.body),url.endsWith('/enl-account-v420'));
       return Response.json(out.body,{status:out.status});
      };
     },admin.body);
     await p.addScriptTag({path:'device-auth.js'});
     await p.evaluate(r=>enlDeviceAuth.capture('hq:'+r.user.id,r),admin.body);
     for(const path of ['auth-v411.js','account-security-v420.js'])await p.addScriptTag({path});
     await p.evaluate(()=>{
      enlOpenSafetyPasswordReset420({kind:'site',id:'qa-second-manager',name:'QA 현장',position:'현장소장'});
     });
     await p.fill('#enl420SafetyProof','fixture-only');
     for(const value of ['12345','abcd','0456']){
      await p.fill('#enl420TargetNew',value);await p.fill('#enl420TargetNew2',value);
      await p.click('#enl420SafetyReset button[type=submit]');
      if(value!=='0456')assert.ok(!calls.includes('password_reset_safety'));
     }
     await p.waitForSelector('#enl420SafetyReset',{state:'detached'});
     assert.equal(calls.filter(x=>x==='password_reset_safety').length,1);
     const after=await call({action:'login_site',name,accountKey:key,siteId:'qa-auth-site-472',passwordHash:digest('0456')});
     assert.equal(after.status,200);assert.equal(after.body.passwordPolicy.initial,true);
     console.log('PASS automatic joint-site switch and safety reset from the other site');
    }
    assert.equal(mailbox.length,0);assert.deepEqual(errors,[]);
    console.log('PASS',role,width,'cancel, retry, length, confirmation, password rotation and repeat login without email');
   }catch(e){console.log(role,errors,calls,(await p.locator('body').innerText()).slice(-240));throw e}finally{await p.close()}
  }
 }finally{await browser.close();await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
