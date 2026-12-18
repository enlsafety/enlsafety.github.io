// Isolated Chromium virtual authenticator + PGlite. Install @simplewebauthn/server@14.2.1 alongside the usual test deps.
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const {createHash,randomUUID}=require('node:crypto'),{stripTypeScriptTypes}=require('node:module');
const {fixture}=require('./login-proof-edge.cjs');
const hash=s=>createHash('sha256').update(s).digest('hex');
const origin='https://safety.enlife.co.kr';
(async()=>{
 const {db,call}=await fixture(true);
 await db.exec(fs.readFileSync('supabase/migrations/20261217080500_enl_sign_controls.sql','utf8'));
 for(const file of ['supabase/migrations/20261217083000_enl_incident_closing.sql','supabase/migrations/20261217100000_enl_first_signature_consent.sql'])await db.exec(fs.readFileSync(file,'utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261217102300_enl_incident_talk.sql','utf8'));
 const countConsent=async()=> (await db.query("select count(*)::int n from private.enl_sign_consent")).rows[0].n;
 const browser=await chromium.launch(process.env.CHROME_EXE?{executablePath:process.env.CHROME_EXE,args:['--no-sandbox']}:{});
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
 p.setDefaultTimeout(8500);
 await p.addLocatorHandler(p.locator('.enl420-device-dialog[open]'),async d=>d.evaluate(el=>el.querySelector('[data-close]').click()));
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
  assert.equal((await pk({...issue,action:'paper'})).status,403);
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
  const early=(await call({...workerAuth,action:'worker_list'})).body.rows[0];
  assert.equal((await call({...workerAuth,action:'worker_sign',signature:name,id:early.id,digest:early.digest,confirm:true})).status,403);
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
  assert.equal(await countConsent(),0);
  const first={identity:workerAuth.actor,deviceSession:workerAuth.deviceSession,action:'sign_start',confirm:true,id:rows[0].id,digest:rows[0].digest};
  assert.equal((await pk(first)).body.message,'update_required');
  const info=(await pk({...first,consentUI:1})).body;
  assert.ok(info.needsConsent&&!info.options);
  const acceptance={scope:info.scope,version:info.terms.version,digest:info.terms.digest,checked:true};
  for(const bad of [{checked:false},{scope:'changed'},{version:'stale'},{digest:'wrong'}])
    assert.equal((await pk({...first,consentUI:1,acceptance:{...acceptance,...bad}})).status,409);
  const popup=p.locator('.pk-consent[open]');
  async function accept(checkLayout=false){
   await popup.waitFor();
   assert.equal(await popup.locator('input').isChecked(),false);
   assert.equal(await popup.locator('[type=submit]').isDisabled(),true);
   assert.equal(await popup.locator('section').textContent(),info.terms.text);
   if(checkLayout){
    for(const width of [320,390,820,1440]){
     await p.setViewportSize({width,height:width===320?560:840});
     assert.ok(await popup.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
     if(process.env.SAVE_QA)await popup.screenshot({path:'../consent-'+width+'.png'});
    }
    await p.setViewportSize({width:320,height:560});
   }
   await popup.locator('input').check();
   await popup.locator('[type=submit]').click();
   await popup.waitFor({state:'hidden'});
   if(checkLayout)await p.setViewportSize({width:390,height:844});
  }
  const signFirst=data=>p.evaluate(data=>enlPasskeys.sign(currentUser(),data).catch(e=>e.message),data);
  const rowDoc={id:rows[0].id,digest:rows[0].digest};
  const cancelled=signFirst(rowDoc);
  await popup.locator('[data-cancel]').click();assert.equal(await cancelled,'consent_cancel');
  assert.equal(await countConsent(),0);
  await p.evaluate(()=>{window.qaStart=SimpleWebAuthnBrowser.startAuthentication;SimpleWebAuthnBrowser.startAuthentication=async()=>{throw Error('cancelled')}});
  const aborted=signFirst(rowDoc);await accept(true);assert.equal(await aborted,'cancelled');
  await p.evaluate(()=>{SimpleWebAuthnBrowser.startAuthentication=window.qaStart});
  assert.equal(await countConsent(),0);
  const unsigned=signFirst(rowDoc);await accept();const claim=await unsigned;
  assert.ok(claim.length>32);assert.equal(await countConsent(),0);
  assert.equal((await call({...attempt(rows[1]),passkeyTicket:claim})).status,403);
  assert.equal(await countConsent(),0);
  for(let i=0;i<4;i++){
   await p.locator('#workerPortal summary').first().click();await p.locator('.ws-check input').first().check();
   await p.locator('.ws-primary').first().click();
   if(!i)await accept();
   await p.waitForFunction(n=>document.querySelectorAll('#workerPortal summary').length===n,3-i);
  }
  assert.equal(await countConsent(),1);
  const result=(await db.query("select terms_text,fingerprint,scan,first_receipt,(select count(*)::int from private.enl_pk_receipts e where e.consent_id=c.id) linked from private.enl_sign_consent c")).rows[0];
  assert.equal(result.scan,null);assert.ok(result.first_receipt);assert.equal(result.linked,4);
  assert.equal(result.terms_text,info.terms.text);assert.equal(hash(result.terms_text),result.fingerprint);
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
  await p.waitForSelector('[data-mail]');
  for(const width of [320,390,820,1440]){
   await p.setViewportSize({width,height:830});
   assert.ok(await p.evaluate(()=>{let d=document.querySelector('dialog.enl-pk');return d.scrollWidth<=d.clientWidth+1}));
  }
  await p.click('[data-mail]');await p.locator('.enl-pk [role=status]').filter({hasText:'보냈습니다'}).waitFor();
  assert.ok(lastMail);await enroll(lastMail);
  await p.evaluate(()=>{session=null;enlDeviceAuth.clear()});
  await p.click('#enlPkLogin');await p.waitForFunction(()=>currentUser()?.role==='field');
  assert.ok(await p.evaluate(()=>currentUser().pinHash.length===64));
  assert.equal((await pk({...issue,action:'queue'})).status,403);
  assert.equal((await pk({...issue,action:'recover',operation:'remove'})).status,200);
  await db.exec("update private.enl_pk_codes set sent=now()-interval '2 minutes'");
  assert.equal((await pk(issue)).status,409);
  const admin={identity:{id:'qa-auth-safety-472',role:'safety'},deviceSession:hash('safety-session')};
  const sk='hq:'+admin.identity.id;
  await db.query("update enl_hq_users set email='admin@enlife.co.kr' where user_id=$1",[admin.identity.id]);
  await db.query("insert into private.enl_login_devices(account_key,device_hash,email) values ($1,$2,'admin@enlife.co.kr')",[sk,hash(sk)]);
  await db.query("insert into private.enl_device_sessions(token_hash,account_key,device_hash,expires_at) values ($1,$2,$3,now()+interval '1 hour')",[hash(admin.deviceSession),sk,hash(sk)]);
  const job=(await pk({...admin,action:'queue'})).body.rows[0];
  assert.equal(job.operation,'remove');
  await db.query("insert into private.enl_device_sessions(token_hash,account_key,device_hash,expires_at) values ($1,$2,$3,now()+interval '1 hour') on conflict do nothing",[hash(admin.deviceSession),sk,hash(sk)]);
  await p.evaluate(({identity,deviceSession})=>{
    const u={...identity,name:'QA 안전',position:'안전관리자',passwordHash:'proof'};
    session={manager:u,loggedAt:new Date().toISOString()};
    enlDeviceAuth.capture('hq:'+identity.id,{deviceSession,expiresAt:new Date(Date.now()+360000).toISOString(),passwordPolicy:{initial:false}});
    enlPasskeys.manage(u);
  },admin);
  await p.click('[data-mail]');await p.locator('.enl-pk [role=status]').filter({hasText:'보냈습니다'}).waitFor();
  await enroll(lastMail);
  const review={kind:'review',id:job.id,approve:true};
  assert.equal((await pk({...admin,...review,action:'office',confirm:true,ticket:'invalid'})).status,403);
  const ticket=await p.evaluate(data=>enlPasskeys.sign(currentUser(),data),review);
  const act={...admin,...review,action:'office',confirm:true,ticket};
  assert.equal((await pk({...act,approve:false})).status,403);
  assert.equal((await pk(act)).status,200);
  assert.equal((await pk(act)).status,403);
  owner.deviceSession=hash('re-login after lost device');
  await db.query("insert into private.enl_device_sessions(token_hash,account_key,device_hash,expires_at) select $1,account_key,device_hash,now()+interval '1 hour' from private.enl_login_devices where account_key=$2 limit 1",[hash(owner.deviceSession),'worker:'+id]);
  const reissued=await pk(issue);assert.equal(reissued.status,200);
  assert.equal((await pk({...owner,action:'register_start',code:reissued.body.code})).status,409);
  assert.equal((await pk({...owner,action:'remove',code:reissued.body.code})).status,200);
  await db.exec("update private.enl_pk_codes set sent=now()-interval '2 minutes'");
  assert.equal((await pk(issue)).status,409);
  await p.evaluate(()=>enlPasskeys.center(currentUser()));await p.click('.pk-period button');
  await p.waitForSelector('.pk-evidence article');
  assert.equal(await p.locator('.pk-evidence article').count(),4);
  assert.equal(await p.evaluate(()=>document.querySelector('.pk-evidence').innerText.includes('작업 전 확인')),true);
  assert.equal(await p.locator('.pk-terms-copy').count(),4);
  assert.equal(await p.locator('.pk-terms-copy').first().textContent(),info.terms.text);
  assert.equal(await countConsent(),1);
  // A real virtual authenticator assertion bound to one isolated executive decision.
  await p.locator('.enl-pk [data-close]').click();
  await db.exec("create table public.enl_incident_active(incident_id text primary key,payload jsonb,site_id text)");

  const site='qa-auth-site-472';
  const cycle=randomUUID();
  await db.query("insert into private.enl_talk_contacts(user_id,person,email,phone,updated_by) select user_id,name,lower(email),'01012340000','QA' from enl_hq_users where user_id=$1",[admin.identity.id]);
  await db.query("insert into private.enl_talk_jobs(cycle,incident,stage,actor_key,recipient,phone_hash) select $1,'closing-demo','safety',$2,name,'qa' from enl_hq_users where user_id=$3",[cycle,sk,admin.identity.id]);
  const closing={id:'closing-demo',siteId:site,status:'approved',_syncVersion:4,corrective:{status:'submitted',actionCompletedDate:'2026-10-04',actionDate:'2026-10-04',submittedAt:'2026-10-04',planDetail:'QA',actionOwner:'QA',actionDetail:'QA',afterPhotos:[{}]},officialRecord:{signRequest:{cycle,safety:sk,author:'one',chief:'two',version:2},siteSigns:[{stage:'author',version:3},{stage:'chief',version:4}]}};
  await db.query("insert into public.enl_incident_active values ('closing-demo',$1,$2)",[JSON.stringify(closing),site]);
  const pad=p.locator('.pk-ink[open]');
  async function drawSignature(touch){
   await pad.waitFor();
   const submit=pad.locator('.pk-primary');
   assert.ok(await submit.isDisabled());
   for(const [width,height] of [[320,560],[740,360],[820,900],[390,844]]){
    await p.setViewportSize({width,height});
    assert.ok(await pad.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
   }
   const {x,y,width,height}=await pad.locator('canvas').boundingBox();
   const stroke=async()=>{
    const coords=[[.1,.65],[.25,.2],[.4,.8],[.6,.25],[.77,.65],[.88,.4]].map(([a,b])=>({x:x+a*width,y:y+b*height}));
    if(touch){
     for(const [i,point] of coords.entries())await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[point]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else{
     await p.mouse.move(coords[0].x,coords[0].y);await p.mouse.down();
     for(const point of coords.slice(1))await p.mouse.move(point.x,point.y,{steps:6});
     await p.mouse.up();
    }
    await pad.locator('.pk-primary:enabled').waitFor();
   };
   await stroke();await pad.locator('[data-undo]').click();assert.ok(await submit.isDisabled());
   await stroke();await pad.locator('[data-erase]').click();assert.ok(await submit.isDisabled());
   await stroke();
   if(process.env.SAVE_INK)await pad.screenshot({path:'/tmp/ink-pad.png'});
   await submit.click();
  }
  async function assertInk(ticket){
   const {evidence}= (await db.query("select evidence from private.enl_pk_receipts where id=$1",[ticket])).rows[0];
   assert.ok(JSON.parse(evidence.payload)[5][0].length>=6);
   assert.equal(createHash('sha256').update(evidence.payload).digest('base64url'),evidence.challenge);
  }
  const adminSign=signFirst({kind:'closing',id:'closing-demo',stage:'safety',version:4,note:''});
  await accept();await drawSignature(true);const closingTicket=await adminSign;
  await assertInk(closingTicket);
  assert.equal(await countConsent(),1);
  const consumeClosing=async()=> (await db.query("select private.enl_pk_consume($1,$2,$3,binding) outcome from private.enl_pk_receipts where id=$3",[sk,hash(admin.deviceSession),closingTicket])).rows[0].outcome;
  await db.exec('begin');
  assert.equal(await consumeClosing(),closingTicket);assert.equal(await countConsent(),2);
  await db.exec('rollback');assert.equal(await countConsent(),1);
  assert.equal(await consumeClosing(),closingTicket);assert.equal(await consumeClosing(),'deny');
  await db.exec("delete from public.enl_incident_active where incident_id='closing-demo'");
  const ex={identity:{id:'qa-exec-passkey',role:'executive'},deviceSession:hash('executive-device')};
  const ek='hq:'+ex.identity.id;
  await db.exec("insert into public.enl_hq_users(user_id,name,normalized_name,password_hash,role,department,position,email,active) values ('qa-exec-passkey','QA 결재','qa결재','fixture','executive','QA','사장','qa-exec@enlife.co.kr',true)");
  await db.query("insert into private.enl_login_devices(account_key,device_hash,email) values ($1,$2,'qa-exec@enlife.co.kr')",[ek,hash(ek)]);
  await db.query("insert into private.enl_device_sessions(token_hash,account_key,device_hash,expires_at) values ($1,$2,$3,now()+interval '1 hour')",[hash(ex.deviceSession),ek,hash(ek)]);
  const report={_syncVersion:3,executiveApproval:{state:'pending',round:1,roster:[{id:ex.identity.id}]},reportDetails:{incidentHow:'가상 QA'}};
  await db.query("insert into public.enl_incident_active(incident_id,payload) values ('qa-case',$1)",[JSON.stringify(report)]);
  const decision={id:'qa-case',decision:'approve',note:'',version:3,round:1};
  assert.equal((await pk({...ex,...decision,action:'sign_start',confirm:true})).status,403);
  await p.evaluate(({identity,deviceSession})=>{
   const u={...identity,name:'QA 결재',position:'사장',passwordHash:'proof'};session={manager:u,loggedAt:new Date().toISOString()};
   enlDeviceAuth.capture('hq:'+identity.id,{deviceSession,expiresAt:new Date(Date.now()+360000).toISOString(),passwordPolicy:{initial:false}});
   enlPasskeys.manage(u);
  },ex);
  await p.click('[data-mail]');await p.locator('.enl-pk [role=status]').filter({hasText:'보냈습니다'}).waitFor();
  await enroll(lastMail);
  const start={...ex,...decision,action:'sign_start',consentUI:1,confirm:true};
  assert.equal((await pk(start)).body.message,'update_required');
  start.inkUI=1;
  const firstInk=(await pk(start)).body;
  start.acceptance={checked:true,scope:firstInk.scope,version:firstInk.terms.version,digest:firstInk.terms.digest};
  for(const ink of [[],[[0,0]],[[0,1,2,3]],[[10,10,400,500]],[[0,3,'100',40]],[[0,1,100]],'https://example.invalid/a']){
   assert.equal((await pk({...start,ink})).body.message,'invalid_ink');
  }
  const cancelInk=signFirst(decision);await accept();await pad.locator('[data-cancel]').click();
  assert.equal(await cancelInk,'ink_cancel');
  const executive=signFirst(decision);await accept();await drawSignature(false);const proof=await executive;
  await assertInk(proof);
  const use=async choice=>(await db.query("select private.enl_pk_consume($1,$2,$3,jsonb_build_object('type','executive','id',incident_id,'version',3,'round',1,'decision',$4::text,'note','','digest',encode(sha256(convert_to(payload::text,'UTF8')),'hex'))) result from public.enl_incident_active",[ek,hash(ex.deviceSession),proof,choice])).rows[0].result;
  assert.equal(await use('reject'),'deny');assert.equal(await countConsent(),2);assert.equal(await use('approve'),proof);assert.equal(await countConsent(),3);assert.equal(await use('approve'),'deny');
  const again=signFirst(decision);await pad.locator('[data-cancel]').click();assert.equal(await again,'ink_cancel');
  console.log('PASS touch and pointer ink bound to assertion, empty, malformed and legacy clients denied');
  console.log('PASS actual WebAuthn assertion, incident approval snapshot, changed decision and replay denied');
  console.log('PASS first electronic consent, rollback, cancel, independent signed review, action scoping, lost key, re-enrollment block, safety evidence export');
  await db.query("update enl_site_personnel set active=false where personnel_id=$1",[id]);
  assert.equal((await db.query("select 1 from private.enl_passkeys where account_key=$1 and revoked_at is null",['worker:'+id])).rows.length,0);
  assert.deepEqual(logs,[]);console.log('PASS email code, staff session, retirement revocation');
 }catch(e){
  console.error(logs,await p.locator('body').innerText().then(s=>s.slice(-280)).catch(()=>''));throw e;
 }finally{await browser.close();await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
