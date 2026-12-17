// Isolated Chromium virtual authenticator + PGlite. Install @simplewebauthn/server@14.2.1 alongside the usual test deps.
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const {createHash,randomUUID}=require('node:crypto'),{stripTypeScriptTypes}=require('node:module');
const {fixture}=require('./login-proof-edge.cjs');
const hash=s=>createHash('sha256').update(s).digest('hex');
const origin='https://safety.enlife.co.kr';
(async()=>{
 const {db,call}=await fixture(true);
 const browser=await chromium.launch(process.env.CHROME_EXE?{executablePath:process.env.CHROME_EXE,args:['--no-sandbox']}:{});
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
 p.setDefaultTimeout(8500);
 let lastMail,handler,lastLogin,lastSign,workerAuth;
 const logs=[];
 try{
  const lib=await import('@simplewebauthn/server'),{isoBase64URL:b64}=await import('@simplewebauthn/server/helpers');
  const tag=tx=>async(parts,...args)=>(await tx.query(parts.reduce((a,b,i)=>a+(i?'$'+i:'')+b,''),args)).rows;
  const postgres=()=>({begin:f=>db.transaction(tx=>f(tag(tx))),end:async()=>{}});
  const mail=async(url,opts)=>{
   if(url.endsWith('/senders'))return Response.json({senders:[{active:true,email:'mail@example.test'}]});
   lastMail=JSON.parse(opts.body).textContent.match(/\d{6}/)[0];return Response.json({messageId:'isolated'});
  };
  const code=stripTypeScriptTypes(fs.readFileSync('edge-functions/enl-passkeys/index.ts','utf8').replace(/^import .*;\r?\n/gm,''));
  new Function('Deno','postgres','fetch','b64','lib','const {verifyAuthenticationResponse,generateAuthenticationOptions,generateRegistrationOptions,verifyRegistrationResponse}=lib;'+code)(
   {env:{get:()=> 'test'},serve:f=>handler=f},postgres,mail,b64,lib);
  const pk=async(body,from=origin)=>{
   const response=await handler(new Request(origin+'/qa',{method:'POST',headers:{origin:from,'x-enl-app':'incident-report-v2'},body:JSON.stringify(body)}));
   return {status:response.status,body:await response.json()};
  };
  const field={id:'qa-auth-field-472',role:'field',siteId:'qa-auth-site-472'},id='qa-auth-worker-472',name='QA 근로자';
  await db.query("update enl_site_personnel set pin_hash=$1 where access_role='worker'",[hash('0001')]);
  await db.query("update enl_site_personnel set pin_hash=$1,email='test@enlife.co.kr' where access_role='field'",[hash('9876')]);
  const staffKey='site:'+field.id,token=hash('sample-session');
  await db.query("insert into private.enl_login_devices(account_key,device_hash,email) values ($1,$2,'test@enlife.co.kr')",[staffKey,hash(staffKey)]);
  await db.query("insert into private.enl_device_sessions(token_hash,account_key,device_hash,expires_at) values ($1,$2,$3,now()+interval '1 hour')",[hash(token),staffKey,hash(staffKey)]);
  const issue={action:'issue',deviceSession:token,identity:field,worker:id,workerName:name,workerSite:field.siteId,inPerson:true};
  assert.equal((await pk(issue,'https://example.test')).status,403);
  assert.equal((await pk({...issue,inPerson:false})).status,403);
  assert.equal((await pk({...issue,identity:{...field,role:'safety'}})).status,403);
  assert.equal((await pk({...issue,workerSite:'other'})).status,403);
  const issued=await pk(issue);
  assert.equal(issued.status,200);
  assert.equal((await pk(issue)).status,429);
  const req={action:'sign_create',actor:field,actorPinHash:hash('9876'),deviceSession:token,siteId:field.siteId,title:'작업 전 확인',content:'본인이 직접 확인합니다.',category:'tbm',ids:[id]};
  for(const category of ['tbm','education','risk','opinion'])assert.equal((await call({...req,category,id:randomUUID()})).status,200);
  const cdp=await p.context().newCDPSession(p);
  await cdp.send('WebAuthn.enable');
  const virtual=async()=>cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
  const v=await virtual();
  p.on('dialog',d=>d.accept());
  p.on('pageerror',e=>logs.push(e.message));
  await p.route('**/*',async route=>{
   const r=route.request(),u=new URL(r.url()),file=u.pathname.slice(1);
   if(u.origin===origin){
    if(!/^[\w./-]+$/.test(file)||file.includes('..')||!fs.existsSync(file))return route.abort();
    return route.fulfill({path:file});
   }
   if(r.method()==='OPTIONS')return route.fulfill({headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'POST'}});
   if(r.method()!=='POST')return route.abort();
   const b=r.postDataJSON();
   let res={status:200,body:{ok:true,incidents:[],sites:[],users:[],drafts:[],metrics:[],readers:[],inquiries:[]}};
   if(file.endsWith('enl-passkeys')){
    res=await pk(b);if(b.action==='login_finish')lastLogin=b;
    if(b.action==='sign_finish')lastSign=b;
    if(res.status!==200)console.log('verify',b.action,res.status,res.body.message);
   }else if(file.endsWith('enl-login-v411')){
    res=await call(b);
    if(b.action==='worker_list')workerAuth={deviceSession:b.deviceSession,actor:b.actor};
    if(res.status!==200)console.log('auth',b.action,res.status,res.body.message);
   }
   return route.fulfill({json:res.body,status:res.status,headers:{'access-control-allow-origin':origin}});
  });
  await p.goto(origin+'/stable412.html');
  await p.fill('#loginName411',name);await p.fill('#loginPassword411','0001');await p.click('#loginSubmit411');
  await p.waitForSelector('#workerPortal summary');
  const open=async()=>{await p.click('[data-account]');await p.click('[data-pk]');await p.waitForSelector('.enl-pk input')};
  await open();
  const enroll=async pin=>{
   await p.fill('.enl-pk input',pin);await p.click('.enl-pk .pk-primary');
   await p.waitForSelector('.enl-pk h3:has-text("등록했습니다")');await p.click('.enl-pk .pk-primary');
  };
  await enroll(issued.body.code);
  await p.waitForFunction(()=>document.querySelector('#workerPortal [data-list]')?.textContent.includes('패스키로 서명'));
  const owner={identity:workerAuth.actor,deviceSession:workerAuth.deviceSession};
  assert.equal((await pk({...owner,action:'register_start',code:issued.body.code})).status,409);
  const rows=(await call({...workerAuth,action:'worker_list'})).body.rows;
  const attempt=row=>({...workerAuth,action:'worker_sign',signature:name,id:row.id,digest:row.digest,confirm:true});
  assert.equal((await call(attempt(rows[0]))).status,403);
  assert.equal((await pk({...owner,action:'sign_start',confirm:true,id:rows[0].id,digest:'changed'})).status,409);
  await p.click('[data-account]');await p.click('#logoutBtn');await p.waitForSelector('#enlPkLogin');
  await p.click('#enlPkLogin');await p.waitForSelector('#workerPortal summary');
  assert.equal((await pk(lastLogin)).status,409);
  const claim=await p.evaluate(row=>enlPasskeys.sign(currentUser(),{id:row.id,digest:row.digest}),rows[0]);
  assert.equal((await call({...attempt(rows[1]),passkeyTicket:claim})).status,403);
  for(let i=0;i<4;i++){
   await p.locator('#workerPortal summary').first().click();await p.locator('.ws-check input').first().check();
   await p.locator('.ws-primary').first().click();await p.waitForFunction(n=>document.querySelectorAll('#workerPortal summary').length===n,3-i);
  }
  assert.equal((await pk(lastSign)).status,409);
  assert.equal((await db.query('select count(*)::int n from private.enl_pk_receipts where consumed_at is not null')).rows[0].n,4);
  assert.equal((await call({...workerAuth,action:'worker_list'})).body.rows.filter(r=>r.passkey).length,4);
  assert.equal((await call({...req,action:'sign_targets'})).body.requests.filter(r=>r.recipients[0].passkey).length,4);
  console.log('PASS face code, worker registration, login, four signatures, replay, digest and legacy guards');
  await p.click('[data-account]');await p.click('#logoutBtn');await p.waitForSelector('#loginName411');
  await cdp.send('WebAuthn.removeVirtualAuthenticator',v);await virtual();
  await p.evaluate(({field,token,proof})=>{
   const u={...field,name:'QA 현장',position:'현장소장',pinHash:proof};
   session={manager:u,loggedAt:new Date().toISOString()};
   enlDeviceAuth.capture('site:'+field.id,{deviceSession:token,expiresAt:new Date(Date.now()+360000).toISOString(),passwordPolicy:{initial:false}});
   enlPasskeys.manage(u);
  },{field,token,proof:hash('9876')});
  await p.click('[data-mail]');await p.locator('.enl-pk [role=status]').filter({hasText:'보냈습니다'}).waitFor();
  assert.ok(lastMail);await enroll(lastMail);
  await p.evaluate(()=>{session=null;enlDeviceAuth.clear()});
  await p.click('#enlPkLogin');await p.waitForFunction(()=>currentUser()?.role==='field');
  assert.ok(await p.evaluate(()=>currentUser().pinHash.length===64));
  await db.query("update enl_site_personnel set active=false where personnel_id=$1",[id]);
  assert.equal((await db.query("select 1 from private.enl_passkeys where account_key=$1 and revoked_at is null",['worker:'+id])).rows.length,0);
  assert.deepEqual(logs,[]);console.log('PASS email code, staff session, retirement revocation');
 }catch(e){
  console.error(logs,await p.locator('body').innerText().then(s=>s.slice(-280)).catch(()=>''));throw e;
 }finally{await browser.close();await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
