import postgres from 'npm:postgres@3.4.5';
import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from 'npm:@simplewebauthn/server@14.2.1';
import {isoBase64URL as b64} from 'npm:@simplewebauthn/server@14.2.1/helpers';
const rp='safety.enlife.co.kr',origin='https://'+rp;
const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origin,
 'Access-Control-Allow-Headers':'content-type,x-enl-app','Access-Control-Allow-Methods':'POST,OPTIONS'};
const reply=(data:any={},status=200)=>new Response(JSON.stringify({ok:status===200,...data}),{status,headers});
const fail=(message='denied',status=403)=>reply({message},status);
const bytes=(n=32)=>crypto.getRandomValues(new Uint8Array(n));
const random=()=>b64.fromBuffer(bytes());
const hex=(v:Uint8Array)=>Array.from(v,i=>i.toString(16).padStart(2,'0')).join('');
const hash=async(s:string)=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
const group=(id:string)=>id==='s16'?'s15':id;
const clientKey=(key:string)=>key.replace(/^worker:/,'site:');
function makeCode(){
 const a=new Uint32Array(1);
 do{crypto.getRandomValues(a)}while(a[0]>=4294000000);
 return String(a[0]%1000000).padStart(6,'0');
}
async function account(t:any,k:string){
 const i=k.indexOf(':'),type=k.slice(0,i),id=k.slice(i+1);
 if(!['site','worker','hq'].includes(type)||!id)return;
 if(type==='hq'){
  const [p]=await t`select name,role,department as site_name,email from public.enl_hq_users where active and user_id=${id}
    and role in ('safety','manager','executive','final') and nullif(password_hash,'') is not null for update`;
  if(!p)return;
  if(p.role==='final')p.role='manager';
  return {...p,id,key:k};
 }
 const [p]=await t`select p.name,p.site_id,p.job_title,p.email,m.site_name,p.access_role as role
   from public.enl_site_personnel p join public.enl_site_master m on m.site_id=p.site_id and m.active
   where p.personnel_id::text=${id} and p.active and nullif(p.pin_hash,'') is not null for update of p`;
 if(!p||p.role!==(type==='worker'?'worker':'field')||['현장소장','서무','파트장'].includes(p.job_title)!==(p.role==='field'))return;
 return {...p,id,key:k};
}
async function audit(t:any,k:string,event:string,issuer:string|null,cred:string|null){
 await t`insert into private.enl_pk_events(account_key,event,issuer,cred) values(${k},${event},${issuer},${cred})`;
}
async function binding(t:any,p:any,b:any){
 if(b.confirm!==true||typeof b.id!=='string'||!b.id)return;
 if(p.role==='worker'){
  const [r]=await t`select r.id,r.category,r.title,r.content,r.digest,r.site_id from private.enl_signature_requests r
   join private.enl_signature_recipients a on a.request_id=r.id where r.id::text=${b.id} and a.worker_id=${p.id}
   and a.signed_at is null and r.site_id=${group(p.site_id)}`;
  if(!r||r.digest!==b.digest||await hash(JSON.stringify([r.id,r.site_id,r.category,r.title,r.content]))!==r.digest)return;
  return {type:'worker',id:r.id,digest:r.digest,name:p.name};
 }
 if(p.role!=='executive'||!['approve','reject'].includes(b.decision)||typeof b.note!=='string'||b.note.length>2000)return;
 const [r]=await t`select payload,encode(sha256(convert_to(payload::jsonb::text,'UTF8')),'hex') as digest
  from public.enl_incident_active where incident_id=${b.id}`;
 const doc=typeof r?.payload==='string'?JSON.parse(r.payload):r?.payload,a=doc?.executiveApproval;
 if(!doc||a?.state!=='pending'||a.round!==b.round||doc._syncVersion!==b.version||!a.roster?.some((v:any)=>v.id===p.id))return;
 return {type:'executive',id:b.id,digest:r.digest,round:b.round,version:b.version,decision:b.decision,note:b.note.trim()};
}
async function run(t:any,b:any){
 const op=b.action;
 if(op==='login_start'){
  // Anonymous challenges are short-lived and contain no account identifiers.
  await t`delete from private.enl_pk_challenges where expires<=now()`;
  if(Number((await t`select count(*) as n from private.enl_pk_challenges where purpose='login'`)[0].n)>3000)return fail('limit',429);
  const options=await generateAuthenticationOptions({rpID:rp,userVerification:'required',timeout:90000});
  const nonce=random();
  await t`insert into private.enl_pk_challenges(nonce,purpose,challenge,data) values(${nonce},'login',${options.challenge},'{}')`;
  return reply({nonce,options});
 }
 const login=op==='login_finish';
 const a=b.identity||{},s=login?'':await hash(String(b.deviceSession||''));
 let key=(a.role==='worker'?'worker:':a.role==='field'?'site:':'hq:')+a.id;
 if(login){
  if(typeof b.response?.id!=='string')return fail();
  const [owner]=await t`select account_key from private.enl_passkeys where id=${b.response.id} and revoked_at is null`;
  if(!owner)return fail('invalid_key');
  key=owner.account_key;
 }else if(typeof a.id!=='string'||!a.id||!(/^[a-f0-9]{64}$/.test(b.deviceSession)))return fail();
 if(!login&&!(await t`select 1 from private.enl_device_sessions where token_hash=${s} and account_key=${key} and expires_at>now()`).length)return fail('session');
 const p=await account(t,key);
 if(!p||(!login&&(a.role!==p.role||(p.site_id&&a.siteId!==p.site_id))))return fail();
 if(!login&&!(await t`select 1 from private.enl_device_sessions where token_hash=${s} and account_key=${key} and expires_at>now() for share`).length)return fail('session');
 const [cred]=await t`select * from private.enl_passkeys where account_key=${key} and revoked_at is null for update`;
 if(op==='status')return reply({registered:!!cred,since:cred?.created_at});
 if(op==='issue'||op==='email'){
  const issue=op==='issue';
  let target=key;
  if(issue){
   if(!['field','safety'].includes(p.role)||b.inPerson!==true||typeof b.worker!=='string')return fail();
   target='worker:'+b.worker;
   const w=await account(t,target);
   if(!w||b.workerName!==w.name||b.workerSite!==w.site_id||(p.role==='field'&&group(w.site_id)!==group(p.site_id)))return fail();
  }else if(p.role==='worker'||!/^[^@\s]+@enlife\.co\.kr$/i.test(String(p.email||'').trim()))return fail('email_required',409);
  const [last]=await t`select *,sent>now()-interval '60 seconds' as wait,window_start>now()-interval '1 hour' as fresh
    from private.enl_pk_codes where account_key=${target} for update`;
  if(last?.wait||last?.fresh&&last.sends>=5)return fail('limit',429);
  const code=makeCode(),salt=random(),digest=await hash(salt+code);
  if(!issue)try{await sendEnrollmentCode(p.email.trim(),code)}catch{return fail('mail',502)}
  await t`delete from private.enl_pk_challenges where account_key=${target} and purpose='register'`;
  await t`insert into private.enl_pk_codes(account_key,issuer,session_hash,salt,digest,expires) values(${target},${key},${issue?null:s},${salt},${digest},now()+interval '10 minutes')
   on conflict(account_key) do update set issuer=excluded.issuer,session_hash=excluded.session_hash,digest=excluded.digest,salt=excluded.salt,
   failures=0,sent=now(),expires=excluded.expires,sends=case when ${!!last?.fresh} then enl_pk_codes.sends+1 else 1 end,
   window_start=case when ${!!last?.fresh} then enl_pk_codes.window_start else now() end`;
  await audit(t,target,issue?'face_code':'mail_code',key,null);
  return reply(issue?{code}:{});
 }
 await t`delete from private.enl_pk_challenges where expires<=now()`;
 await t`delete from private.enl_pk_receipts where consumed_at is null and verified_at<now()-interval '2 minutes'`;
 if(op==='register_start'||op==='remove'){
  const [c]=await t`select * from private.enl_pk_codes where account_key=${key} and expires>now() and failures<5 for update`;
  if(!c||(c.session_hash&&c.session_hash!==s))return fail('new_code',409);
  if(!/^\d{6}$/.test(b.code)||await hash(c.salt+b.code)!==c.digest){
   await t`update private.enl_pk_codes set failures=failures+1 where account_key=${key}`;
   return fail('code',403);
  }
  await t`update private.enl_pk_codes set digest='',expires=now() where account_key=${key}`;
  await t`delete from private.enl_pk_challenges where account_key=${key}`;
  if(op==='remove'){
   if(!cred)return fail('invalid_key');
   await t`update private.enl_passkeys set revoked_at=now(),unlock=null where id=${cred.id}`;
   await t`delete from private.enl_device_sessions where account_key=${key} and token_hash<>${s}`;
   await audit(t,key,'remove',c.issuer,cred.id);
   return reply({id:cred.id});
  }
  const options=await generateRegistrationOptions({rpID:rp,rpName:'이앤엘 안전보건관리',userName:p.name+' · '+(p.site_name||'본사'),
   userDisplayName:p.name,timeout:90000,attestationType:'none',supportedAlgorithmIDs:[-7,-257],
   authenticatorSelection:{residentKey:'required',userVerification:'required'}});
  const nonce=random(),unlock=p.role==='worker'?null:random();
  await t`insert into private.enl_pk_challenges(nonce,purpose,account_key,session_hash,challenge,data)
    values(${nonce},'register',${key},${s},${options.challenge},${JSON.stringify({handle:options.user.id,issuer:c.issuer,unlock})}::text::jsonb)`;
  return reply({options,nonce,unlock});
 }
 if(op==='sign_start'){
  if(!cred)return reply({registered:false});
  const doc=await binding(t,p,b);
  if(!doc)return fail('stale',409);
  const nonce=random();
  // Include a unique nonce and the exact document in what the authenticator signs.
  const payload=JSON.stringify([nonce,key,cred.id,doc]);
  const challenge=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload)));
  const options=await generateAuthenticationOptions({rpID:rp,challenge,userVerification:'required',timeout:90000,allowCredentials:[{id:cred.id}]});
  await t`delete from private.enl_pk_challenges where purpose='sign' and session_hash=${s}`;
  await t`insert into private.enl_pk_challenges(nonce,purpose,account_key,session_hash,challenge,data)
   values(${nonce},'sign',${key},${s},${options.challenge},${JSON.stringify({payload,doc,cred:cred.id})}::text::jsonb)`;
  return reply({registered:true,nonce,options});
 }
 if(!['login_finish','register_finish','sign_finish'].includes(op)||typeof b.nonce!=='string'||!b.response?.response)return fail();
 const [challenge]=await t`delete from private.enl_pk_challenges where nonce=${b.nonce} and expires>clock_timestamp()
   and purpose=${op.split('_')[0]} and (purpose='login' or (account_key=${key} and session_hash=${s})) returning *`;
 if(!challenge)return fail('expired',409);
 const opts={response:b.response,expectedChallenge:challenge.challenge,expectedOrigin:origin,expectedRPID:rp,requireUserVerification:true};
 const info=challenge.data;
 if(op==='register_finish'){
  const result=await verifyRegistrationResponse({...opts,supportedAlgorithmIDs:[-7,-257]}).catch(()=>null);
  if(!result?.verified||!result.registrationInfo?.userVerified)return fail('invalid_key');
  const created=result.registrationInfo.credential;
  if(created.id!==b.response.id||(await t`select 1 from private.enl_passkeys where id=${created.id}`).length)return fail('invalid_key');
  if(cred)await t`update private.enl_passkeys set revoked_at=now(),unlock=null where id=${cred.id}`;
  await t`insert into private.enl_passkeys(id,account_key,handle,pub,counter,unlock) values
    (${created.id},${key},${info.handle},${b64.fromBuffer(created.publicKey)},${created.counter},${info.unlock})`;
  await t`delete from private.enl_device_sessions where account_key=${key} and token_hash<>${s}`;
  await audit(t,key,cred?'replace':'register',info.issuer,created.id);
  return reply({replaced:cred?.id});
 }
 if(!cred||cred.id!==b.response.id||(!login&&info.cred!==cred.id))return fail('invalid_key');
 const handle=b.response.response.userHandle;
 if((handle||login)&&cred.handle!==handle)return fail('invalid_key');
 const result=await verifyAuthenticationResponse({...opts,credential:{id:cred.id,publicKey:b64.toBuffer(cred.pub),counter:Number(cred.counter)}}).catch(()=>null);
 if(!result?.verified||!result.authenticationInfo.userVerified)return fail('invalid_key');
 await t`update private.enl_passkeys set counter=${result.authenticationInfo.newCounter},last_used=now() where id=${cred.id}`;
 if(!login){
  const ticket=random();
  const evidence={payload:info.payload,challenge:challenge.challenge,origin,rp,userVerified:true,
   authenticatorData:b.response.response.authenticatorData,clientDataJSON:b.response.response.clientDataJSON,signature:b.response.response.signature};
  await t`insert into private.enl_pk_receipts(id,account_key,cred,session_hash,binding,evidence)
   values(${ticket},${key},${cred.id},${s},${JSON.stringify(info.doc)}::text::jsonb,${JSON.stringify(evidence)}::text::jsonb)`;
  return reply({ticket});
 }
 await audit(t,key,'authentication',null,cred.id);
 const accountKey=clientKey(key);
 // Staff services also require the existing per-user proof. Only the registering
 // browser has the encrypted copy. The passkey server never returns a password hash.
 if(p.role!=='worker'){
  const affiliationId=p.site_name?.trim()?'dept:'+p.site_name.replace(/\s+/g,'').toLocaleLowerCase('ko-KR'):'site:s33';
  return reply({accountKey,unlock:cred.unlock,name:p.name,siteId:p.site_id,affiliationId});
 }
 if(!/^[a-f0-9]{64}$/.test(b.deviceKey))return fail();
 const device=await hash(b.deviceKey),token=hex(bytes());
 await t`insert into private.enl_login_devices(account_key,device_hash,email) values(${key},${device},'') on conflict do nothing`;
 await t`delete from private.enl_device_sessions where account_key=${key} and expires_at<=now()`;
 const [session]=await t`insert into private.enl_device_sessions(token_hash,account_key,device_hash,expires_at)
    values(${await hash(token)},${key},${device},now()+interval '24 hours') returning expires_at`;
 const [policy]=await t`select initial,next_prompt,now() as server_now from private.enl_password_schedule where account_key=${accountKey}`;
 return reply({accountKey,person:{personnel_id:p.id,name:p.name,site_id:p.site_id,site_name:p.site_name,job_title:p.job_title,access_role:p.role,active:true},
  deviceSession:token,expiresAt:session.expires_at,passwordPolicy:{initial:policy?.initial??true,nextPrompt:policy?.next_prompt,serverNow:policy?.server_now}});
}
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 if(req.method!=='POST'||req.headers.get('origin')!==origin||req.headers.get('x-enl-app')!=='incident-report-v2')return fail();
 const raw=await req.text();
 if(raw.length>64000)return fail('size',413);
 let b:any;try{b=JSON.parse(raw)}catch{return fail('json',400)}
 if(b?.action==='health')return reply({version:'passkeys-v1'});
 if(!b||typeof b.action!=='string')return fail();
 const sql=postgres(Deno.env.get('SUPABASE_DB_URL')!,{prepare:false,max:1,connect_timeout:6});
 try{return await sql.begin((tx:any)=>run(tx,b))}
 catch(e){console.error('passkey request failed',(e as any)?.code||'request');return fail('unavailable',503)}
 finally{await sql.end({timeout:1})}
});
async function sendEnrollmentCode(email:string,code:string){
  const key=Deno.env.get('BREVO_API_KEY');
  if(!key)throw Error('provider');
  const headers={'api-key':key,'content-type':'application/json','accept':'application/json'};
  const list=await fetch('https://api.brevo.com/v3/senders',{headers,signal:AbortSignal.timeout(5000)});
  if(!list.ok)throw Error('sender');
  const senders=(await list.json()).senders||[];
  const sender=senders.find((s:any)=>s.active&&s.name==='이앤엘 사고보고')||senders.find((s:any)=>s.active);
  if(!sender?.email)throw Error('sender');
  const response=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers,signal:AbortSignal.timeout(7000),
    body:JSON.stringify({sender:{email:sender.email,name:'이앤엘 사고보고'},to:[{email}],subject:'[이앤엘] 간편 로그인 등록·해제 인증번호',
      textContent:'이앤엘 안전보건관리 통합시스템의 패스키 등록 또는 해제 인증번호는 '+code+'입니다. 10분 내에 본인만 입력하세요. 요청하지 않았다면 사용하지 마세요.'})});
  if(!response.ok||!(await response.json()).messageId)throw Error('delivery');
}

