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
async function targetAccount(t:any,p:any,b:any){
 if(!b.worker)return p;
 if(!['field','safety'].includes(p.role)||typeof b.worker!=='string')return;
 const w=await account(t,'worker:'+b.worker);
 if(!w||b.workerName!==w.name||b.workerSite!==w.site_id||(p.role==='field'&&group(w.site_id)!==group(p.site_id)))return;
 return w;
}
async function state(t:any,w:any){
 const [previous]=await t`select id,revoked_at from private.enl_passkeys where account_key=${w.key} order by created_at desc limit 1`;
 const [job]=await t`select id,operation,requester,approved,expires from private.enl_sign_recovery
  where account_key=${w.key} and person=${w.name} and affiliation=${w.site_name||'본사'} and prior=${previous?.id||''}
   and expires>now() and used_at is null order by requested_at desc limit 1`;
 return {previous,job};
}
async function office(t:any,p:any,b:any){
 const op=b.action;
 if(op==='queue'){
  if(p.role!=='safety')return fail();
  return reply({rows:await t`select id,person,affiliation,operation,requested_by,requested_at from private.enl_sign_recovery
   where reviewer is null and expires>now() and used_at is null and account_key<>${p.key} and requester<>${p.key} order by requested_at`});
 }
 const w=await targetAccount(t,p,b);
 if(!w)return fail();
 const {previous,job}=await state(t,w);
 if(op==='enrollment_status')return reply({name:w.name,site:w.site_name||'본사',prior:!!previous,
  active:!!previous&&!previous.revoked_at,job:job&&{operation:job.operation,approved:job.approved,own:job.requester===p.key}});
 if(op==='recover'){
  if(!previous||w.role==='worker'&&(p.role!=='field'||b.inPerson!==true)||
    !['replace','remove'].includes(b.operation)||previous.revoked_at&&b.operation==='remove'||job&&job.approved!==false)return fail('recovery',409);
  await t`insert into private.enl_sign_recovery(account_key,person,affiliation,prior,operation,requester,requested_by)
    values(${w.key},${w.name},${w.site_name||'본사'},${previous.id},${b.operation},${p.key},${p.name})`;
  return reply();
 }
 return fail();
}
async function officeBinding(t:any,p:any,b:any){
 if(p.role!=='safety'||b.confirm!==true)return;
 if(b.kind==='scan'&&typeof b.id==='string'&&/^[a-f0-9-]{36}$/.test(b.id))return {type:'scan',id:b.id};
 if(b.kind==='review'&&typeof b.approve==='boolean'){
  const [r]=await t`select id,person,affiliation,operation,requested_by from private.enl_sign_recovery where id::text=${String(b.id)}
   and requester<>${p.key} and account_key<>${p.key} and reviewer is null and expires>now() and used_at is null`;
  if(r)return {type:'review',...r,approve:b.approve};
 }
 if(b.kind==='export'&&/^\d{4}-\d\d-\d\d$/.test(b.from)&&/^\d{4}-\d\d-\d\d$/.test(b.to)&&
   Number.isFinite(Date.parse(b.to)-Date.parse(b.from))&&b.from<=b.to&&Date.parse(b.to)-Date.parse(b.from)<=31*86400000)
   return {type:'export',from:b.from,to:b.to};
}
async function secureOffice(t:any,p:any,b:any,s:string,cred:any){
 const doc=await officeBinding(t,p,b);
 if(!doc||!cred||typeof b.ticket!=='string')return fail();
 const [r]=await t`update private.enl_pk_receipts set consumed_at=clock_timestamp(),signer=${p.name}
   where account_key=${p.key} and session_hash=${s} and cred=${cred.id} and id=${b.ticket} and binding=${JSON.stringify(doc)}::text::jsonb
   and consumed_at is null and verified_at>clock_timestamp()-interval '90 seconds' returning id`;
 if(!r)return fail();
 if(doc.type==='scan'){
  const [item]=await t`select scan,fingerprint from private.enl_sign_consent where scan is not null and id::text=${b.id}`;
  return item&&await hash(item.scan)===item.fingerprint?reply(item):fail();
 }
 if(doc.type==='review'){
  const [row]=await t`update private.enl_sign_recovery set reviewer=${p.key},reviewed_by=${p.name},reviewed_at=now(),approved=${b.approve}
   where id::text=${String(b.id)} and reviewer is null and expires>now() and requester<>${p.key} and account_key<>${p.key} returning id`;
  return row?reply():fail();
 }
 const rows=await t`select r.signer,r.verified_at,r.consumed_at,r.binding,r.signed_source,r.evidence,k.pub,
    c.id consent_id,c.terms_text,c.first_receipt is not null and c.first_receipt=r.id as first_signature,
    first_proof.binding->>'id' as first_document, c.fingerprint,c.signed_on,c.version,c.collector_name,c.received_at,c.affiliation,
    (select jsonb_agg(jsonb_build_object('event',e.event,'time',e.created_at,'by',e.issuer) order by e.created_at)
     from private.enl_pk_events e where e.account_key=r.account_key and e.event<>'authentication' and e.created_at<=r.verified_at) as registration,
    (select jsonb_agg(jsonb_build_object('operation',h.operation,'requested',h.requested_at,'requester',h.requested_by,'reviewer',h.reviewed_by,'approved',h.approved,'reviewed',h.reviewed_at,'used',h.used_at))
     from private.enl_sign_recovery h where h.account_key=r.account_key and h.requested_at<=r.verified_at) as recovery
   from private.enl_pk_receipts r join private.enl_passkeys k on k.id=r.cred join private.enl_sign_consent c on c.id=r.consent_id left join private.enl_pk_receipts first_proof on first_proof.id=c.first_receipt
   where r.consumed_at>=${b.from}::date::timestamp at time zone 'Asia/Seoul' and r.consumed_at<(${b.to}::date+1)::timestamp at time zone 'Asia/Seoul'
    and r.signed_source is not null order by r.consumed_at limit 1001`;
 const passwordRows=await t`select r.signer,r.verified_at,r.consumed_at,r.binding,r.signed_source,r.evidence,r.ink_ref,
   r.consent_id,r.terms_text,r.received_at=r.consumed_at as first_signature,r.fingerprint,r.received_at,r.affiliation,
   '사고보고 비밀번호 인증 1' as version,
   (select p.binding->>'id' from private.enl_password_receipts p where p.consent_id=r.consent_id order by p.consumed_at limit 1) as first_document
   from private.enl_password_receipts r
   where r.consumed_at>=${b.from}::date::timestamp at time zone 'Asia/Seoul' and r.consumed_at<(${b.to}::date+1)::timestamp at time zone 'Asia/Seoul'
   order by r.consumed_at limit 1001`;
 const workerRows=await t`select a.signed_name signer,a.signed_at verified_at,a.signed_at consumed_at,
    jsonb_build_object('id',a.request_id,'type','worker','digest',a.signed_digest) binding,
    a.signature_proof->>'source' signed_source,a.signature_proof-'source' evidence,
    a.signature_proof->>'consentId' consent_id,a.signature_proof->>'consent' terms_text,
    a.signature_proof->>'fingerprint' fingerprint,a.signed_at received_at,a.signature_proof->>'affiliation' affiliation,
    '근로자 문서별 동의 1' as version
   from private.enl_signature_recipients a where a.signature_proof is not null
    and a.signed_at>=${b.from}::date::timestamp at time zone 'Asia/Seoul' and a.signed_at<(${b.to}::date+1)::timestamp at time zone 'Asia/Seoul'
   order by a.signed_at limit 1001`;
 if(rows.length+passwordRows.length+workerRows.length>1000)return fail('narrow',409);
 rows.push(...passwordRows,...workerRows);
 rows.sort((a:any,b:any)=>Date.parse(a.consumed_at)-Date.parse(b.consumed_at));
 return reply({rows});
}

// A fixed coordinate system keeps the signature independent of device size.
// Never accept an uploaded image, a remote URL or executable drawing commands.
function validInk(ink:any){
 if(!Array.isArray(ink)||!ink.length||ink.length>64)return false;
 let points=0,length=0,left=1000,right=0,top=460,bottom=0;
 for(const line of ink){
  if(!Array.isArray(line)||line.length<2||line.length%2||(points+=line.length/2)>3500)return false;
  for(let i=0;i<line.length;i+=2){
   const x=line[i],y=line[i+1];
   if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>1000||y<0||y>460)return false;
   if(i)length+=Math.hypot(x-line[i-2],y-line[i-1]);
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
 }
 return length>=60&&Math.max(right-left,bottom-top)>=32;
}
async function binding(t:any,p:any,b:any){
 if(b.kind==='closing'){
  if(!['field','safety'].includes(p.role)||b.confirm!==true||typeof b.id!=='string'||typeof b.note!=='string'||b.note.length>2000)return;
  const [r]=await t`select site_id,private.enl_closing_step(payload::jsonb,${p.key}) route,
    private.enl_talk_document(payload,${String(b.version)})->>'_syncVersion' as version,encode(sha256(convert_to(private.enl_talk_document(payload,${String(b.version)})::text,'UTF8')),'hex') digest
    from public.enl_incident_active where incident_id=${b.id}`;
  if(!r?.route?.canSign||b.version!==Number(r.version)||r.route.stage!==b.stage||p.role==='field'&&(p.site_id!==r.site_id||b.note))return;
  return {type:'closing',id:b.id,version:b.version,path:r.route,note:b.note.trim(),digest:r.digest};
 }
 if(b.kind)return officeBinding(t,p,b);
 if(b.confirm!==true||typeof b.id!=='string'||!b.id)return;
 if(p.role==='worker'){
  const [r]=await t`select r.id,r.category,r.title,r.content,r.digest,r.site_id from private.enl_signature_requests r
   join private.enl_signature_recipients a on a.request_id=r.id where r.id::text=${b.id} and a.worker_id=${p.id}
   and a.signed_at is null and r.site_id=${group(p.site_id)}`;
  if(!r||r.digest!==b.digest||await hash(JSON.stringify([r.id,r.site_id,r.category,r.title,r.content]))!==r.digest)return;
  return {type:'worker',id:r.id,digest:r.digest,name:p.name};
 }
 if(p.role!=='executive'||!['approve','reject'].includes(b.decision)||typeof b.note!=='string'||b.note.length>2000)return;
 const [r]=await t`select payload,encode(sha256(convert_to(private.enl_talk_document(payload,${String(b.version)})::text,'UTF8')),'hex') as digest
  from public.enl_incident_active where incident_id=${b.id}`;
 const doc=typeof r?.payload==='string'?JSON.parse(r.payload):r?.payload,a=doc?.executiveApproval;
 if(!doc||a?.state!=='pending'||a.round!==b.round||!r.digest||!Number.isSafeInteger(b.version)||!a.roster?.some((v:any)=>v.id===p.id))return;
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
 if(['enrollment_status','queue','recover'].includes(op))return office(t,p,b);
 if(op==='office')return secureOffice(t,p,b,s,cred);
 if(op==='status')return reply({registered:!!cred,since:cred?.created_at});
 if(op==='issue'||op==='email'){
  const issue=op==='issue';
  let target=key;
  if(issue){
   if(!['field','safety'].includes(p.role)||b.inPerson!==true||typeof b.worker!=='string')return fail();
   target='worker:'+b.worker;

  }else if(p.role==='worker'||!/^[^@\s]+@enlife\.co\.kr$/i.test(String(p.email||'').trim()))return fail('email_required',409);
  const w=issue&&b.worker?await targetAccount(t,p,b):issue?null:p;
  if(!w||target!==w.key)return fail();
  const {previous,job}=await state(t,w);
  if(previous&&(!job?.approved||job.requester!==key))return fail('recovery',409);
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
  await t`update private.enl_pk_codes set recovery_id=${job?.id||null} where account_key=${target}`;
  await audit(t,target,issue?'face_code':'mail_code',key,null);
  return reply(issue?{code}:{});
 }
 await t`delete from private.enl_pk_challenges where expires<=now()`;
 await t`delete from private.enl_pk_receipts where consumed_at is null and verified_at<now()-interval '2 minutes'`;
 if(op==='register_start'||op==='remove'){
  const [c]=await t`select * from private.enl_pk_codes where account_key=${key} and expires>now() and failures<5 for update`;
  if(!c||(c.session_hash&&c.session_hash!==s))return fail('new_code',409);
  const {previous,job}=await state(t,p);
  if(previous&&(!job?.approved||c.recovery_id!==job.id||c.issuer!==job.requester||job.operation!==(op==='remove'?'remove':'replace')))return fail('recovery',409);
  if(!/^\d{6}$/.test(b.code)||await hash(c.salt+b.code)!==c.digest){
   await t`update private.enl_pk_codes set failures=failures+1 where account_key=${key}`;
   return fail('code',403);
  }
  await t`update private.enl_pk_codes set digest='',expires=now() where account_key=${key}`;
  await t`delete from private.enl_pk_challenges where account_key=${key}`;
  if(op==='remove'){
   if(!cred||!job)return fail('invalid_key');
   await t`update private.enl_sign_recovery set used_at=now() where id=${job.id}`;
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
    values(${nonce},'register',${key},${s},${options.challenge},${JSON.stringify({handle:options.user.id,issuer:c.issuer,unlock,prior:previous?.id||null,recovery:job?.id||null})}::text::jsonb)`;
  return reply({options,nonce,unlock});
 }
 if(op==='sign_start'){
  if(!cred)return fail('passkey_required');
  const doc=await binding(t,p,b);
  if(!doc)return fail('stale',409);
  const handwritten=doc.type==='closing'||doc.type==='executive';
  if(handwritten&&b.inkUI!==1)return fail('update_required',409);
  const nonce=random();
  let consent;
  if(['worker','executive','closing'].includes(doc.type)){
   const [{terms,prior}]=await t`select terms,c.id as prior from (select private.enl_sign_terms() as terms) v
      left join private.enl_sign_consent c on c.account_key=${key} and c.person=${p.name.trim()}
      and c.version=terms->>'version' and c.fingerprint=terms->>'digest' and c.terms_text=terms->>'text'`;
   const identity={person:p.name.trim(),affiliation:p.site_name?.trim()||'본사'};
   const base={version:terms.version,digest:terms.digest,...identity};
   if(!prior){
    if(b.consentUI!==1)return fail('update_required',409);
    const scope=await hash(JSON.stringify([key,cred.id,doc,base]));
    if(!b.acceptance)return reply({needsConsent:true,terms,scope,...identity});
    if(b.acceptance.checked!==true||b.acceptance.scope!==scope||b.acceptance.version!==terms.version||b.acceptance.digest!==terms.digest)return fail('stale',409);
    consent={...base,accepted:true};
   }else consent={...base,consentId:prior};
  }
  // The assertion covers the document, consent and the exact strokes for this action.
  const parts:any[]=consent?[nonce,key,cred.id,doc,consent]:[nonce,key,cred.id,doc];
  if(handwritten){
   if(b.ink===undefined)return reply({needsInk:true});
   if(!validInk(b.ink))return fail('invalid_ink',400);
   parts.push(b.ink);
  }
  const payload=JSON.stringify(parts);
  const challenge=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload)));
  const options=await generateAuthenticationOptions({rpID:rp,challenge,userVerification:'required',timeout:90000,allowCredentials:[{id:cred.id}]});
  await t`delete from private.enl_pk_challenges where purpose='sign' and session_hash=${s}`;
  await t`insert into private.enl_pk_challenges(nonce,purpose,account_key,session_hash,challenge,data)
   values(${nonce},'sign',${key},${s},${options.challenge},${JSON.stringify({payload,doc,cred:cred.id})}::text::jsonb)`;
  return reply({registered:true,nonce,options,inkBound:handwritten});
 }
 if(!['login_finish','register_finish','sign_finish'].includes(op)||typeof b.nonce!=='string'||!b.response?.response)return fail();
 const [challenge]=await t`delete from private.enl_pk_challenges where nonce=${b.nonce} and expires>clock_timestamp()
   and purpose=${op.split('_')[0]} and (purpose='login' or (account_key=${key} and session_hash=${s})) returning *`;
 if(!challenge)return fail('expired',409);
 const opts={response:b.response,expectedChallenge:challenge.challenge,expectedOrigin:origin,expectedRPID:rp,requireUserVerification:true};
 const info=challenge.data;
 if(op==='register_finish'){
  const {previous,job}=await state(t,p);
  if((previous?.id||null)!==info.prior||previous&&(!job?.approved||job.id!==info.recovery||job.operation!=='replace'))return fail('recovery',409);
  const result=await verifyRegistrationResponse({...opts,supportedAlgorithmIDs:[-7,-257]}).catch(()=>null);
  if(!result?.verified||!result.registrationInfo?.userVerified)return fail('invalid_key');
  const created=result.registrationInfo.credential;
  if(created.id!==b.response.id||(await t`select 1 from private.enl_passkeys where id=${created.id}`).length)return fail('invalid_key');
  if(job)await t`update private.enl_sign_recovery set used_at=now() where id=${job.id}`;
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
  if(['worker','executive','closing'].includes(info.doc.type)){
   const parts=JSON.parse(info.payload),identity=parts[4];
   if(info.doc.type!=='worker'&&!validInk(parts[5]))return fail('update_required',409);
   if(!identity||identity.person!==p.name.trim()||identity.affiliation!==(p.site_name?.trim()||'본사'))return fail('stale',409);
  }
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
 if(b?.action==='health')return reply({version:'passkeys-v6'});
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

