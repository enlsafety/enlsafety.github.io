import { hashToken, issueSession, validToken } from '../_shared/device-runtime.ts';
export async function schedule(sql:any,key:string){
 const [p]=await sql`select initial,next_prompt,now() as server_now from private.enl_password_schedule where account_key=${key}`;
 return p?{initial:p.initial,nextPrompt:p.next_prompt,serverNow:p.server_now}:{initial:true,nextPrompt:null};
}
export async function loginPolicy(sql:any,key:string,email:string){
 const [row]=await sql`select demo_password_only,verified_email from private.enl_password_schedule where account_key=${key}`;
 let emailVerified=!!email&&row?.verified_email===email,sharedEmailVerified=false;
 // One verified company email belongs to the person across explicitly linked
 // workplace accounts. Do not copy verification into the destination account:
 // removing the link or changing the verified address immediately ends sharing.
 if(!emailVerified&&email&&key.startsWith('site:')){
  const [shared]=await sql`select 1 as verified
   from private.enl_joint_site_email_members mine
   join private.enl_account_email_owners owner on owner.address=mine.address and owner.account_key='joint:'||mine.address
   join public.enl_site_personnel target on mine.account_key='site:'||target.personnel_id::text
   join public.enl_site_master target_site on target_site.site_id=target.site_id and target_site.active
   join private.enl_joint_site_email_members peer on peer.address=mine.address and peer.account_key<>mine.account_key
   join public.enl_site_personnel source on peer.account_key='site:'||source.personnel_id::text
   join public.enl_site_master source_site on source_site.site_id=source.site_id and source_site.active
   join private.enl_password_schedule verified on verified.account_key=peer.account_key and verified.verified_email=mine.address
   where mine.account_key=${key} and mine.address=${email}
    and target.active and target.access_role='field' and lower(btrim(target.email))=mine.address
    and source.active and source.access_role='field' and lower(btrim(source.email))=mine.address
    and regexp_replace(lower(source.name),'[[:space:]]','','g')=regexp_replace(lower(target.name),'[[:space:]]','','g')
   limit 1`;
  emailVerified=sharedEmailVerified=!!shared;
 }
 return {passwordOnly:row?.demo_password_only===true,emailVerified,sharedEmailVerified};
}
export async function confirmEmail(tx:any,key:string,email:string){
 await tx`update private.enl_password_schedule set verified_email=${email} where account_key=${key}`;
}
async function workerProof(tx:any,key:string,attempt:string,proof:string,reply:any){
  await tx`insert into private.enl_email_enrollment_attempts(account_key) values(${key}) on conflict do nothing`;
  const [a]=await tx`select failures,started_at from private.enl_email_enrollment_attempts where account_key=${key} for update`;
  const fresh=Date.now()-new Date(a.started_at).getTime()<900000;
  if(fresh&&a.failures>=5)return reply({ok:false,message:'attempts_exceeded'},429);
  if(!attempt||attempt!==proof){
    await tx`update private.enl_email_enrollment_attempts set failures=${fresh?a.failures+1:1},
      started_at=case when ${fresh} then started_at else now() end where account_key=${key}`;
    return reply({ok:false,message:'invalid_login'},401);
  }
  await tx`delete from private.enl_email_enrollment_attempts where account_key=${key}`;
  return null;
}
// The role comes from the locked database row. A worker token cannot satisfy a site-manager session check.
export async function workerLogin(sql:any,p:any,body:any,reply:any){
 if(!validToken(body.deviceKey))return reply({ok:false,message:'device_client_update_required'},409);
 const device=await hashToken(body.deviceKey),key='worker:'+p.personnel_id;
 return sql.begin(async(tx:any)=>{
  const [u]=await tx`select p.personnel_id,p.name,p.site_id,p.job_title,p.pin_hash,m.site_name
    from public.enl_site_personnel p join public.enl_site_master m on m.site_id=p.site_id and m.active
    where p.personnel_id::text=${p.personnel_id} and p.site_id=${p.site_id} and p.active and p.access_role='worker'
    and p.job_title not in ('현장소장','파트장','서무') for update of p`;
  if(!u||u.name!==p.name||!u.pin_hash)return reply({ok:false,message:'invalid_login'},403);
  const denied=await workerProof(tx,key,body.passwordHash,u.pin_hash,reply);
  if(denied)return denied;
  await tx`insert into private.enl_login_devices(account_key,device_hash,email) values(${key},${device},'') on conflict do nothing`;
  return reply({ok:true,person:{personnel_id:u.personnel_id,name:u.name,site_id:u.site_id,site_name:u.site_name,
   access_role:'worker',job_title:u.job_title,active:true},...await issueSession(tx,key,device),
   passwordPolicy:await schedule(tx,'site:'+u.personnel_id)});
 });
}

export async function finishLogin(sql:any,key:string,body:any,result:any,send:any,verifier:any,reply:any){
 if(!validToken(body.deviceKey))return reply({ok:false,message:'device_client_update_required'},409);
 const device=await hashToken(body.deviceKey),hq=key.startsWith('hq:'),id=key.slice(key.indexOf(':')+1);
 return sql.begin(async(tx:any)=>{
  // Lock the actual account first, in the same order as password/email updates.
  const [u]=hq?await tx`select email,role,password_hash as proof from public.enl_hq_users where user_id=${id} and active for update`:
    await tx`select email,pin_hash as proof from public.enl_site_personnel where personnel_id::text=${id} and active and access_role='field' for update`;
  const email=String(u?.email||'').trim().toLowerCase();
  if(!u||!u.proof||(hq&&(u.role==='final'?'manager':u.role)!==result.user.role))return reply({ok:false,message:'invalid_login'},403);
  // HQ workers keep HQ email/password policy but never receive a staff session.
  if(hq&&u.role==='hq_worker'){
   const workerKey='worker:'+key;
   const denied=await workerProof(tx,workerKey,body.passwordHash,u.proof,reply);
   if(denied)return denied;
   await tx`insert into private.enl_login_devices(account_key,device_hash,email) values(${workerKey},${device},'')
    on conflict(account_key,device_hash) do nothing`;
   const user={id:key,name:result.user.name,role:'worker',position:'본사근로자',siteId:'hq',active:true};
   return reply({ok:true,user,...await issueSession(tx,workerKey,device),passwordPolicy:await schedule(tx,key)});
  }
  if(u.proof!==body.passwordHash)return reply({ok:false,message:'invalid_login'},403);
  const policy=await loginPolicy(tx,key,email);
  if(!policy.passwordOnly&&!email)return reply({ok:false,message:'email_required'},409);
  if(!policy.passwordOnly&&!email.endsWith('@enlife.co.kr'))return reply({ok:false,message:'invalid_login'},403);
  if(!policy.passwordOnly&&!policy.emailVerified){
   const [c]=await tx`select * from private.enl_device_challenge where account_key=${key} for update`;
   const now=Date.now(),same=c&&c.device_hash===device&&c.email===email,live=same&&new Date(c.expires_at).getTime()>now;
   const code=String(body.deviceCode||'');
   if(code){
    if(!live)return reply({ok:false,message:'code_expired'},409);
    if(c.failures>=5)return reply({ok:false,message:'code_locked'},429);
    if(!/^\d{6}$/.test(code)||await verifier(code,c.salt)!==c.digest){
     await tx`update private.enl_device_challenge set failures=failures+1 where account_key=${key}`;return reply({ok:false,message:'incorrect_code'},403);
    }
    await confirmEmail(tx,key,email);
    // Consume the challenge, retaining resend quotas for the rest of the hour.
    await tx`update private.enl_device_challenge set expires_at=now(),digest='' where account_key=${key}`;
   }else{
    if(live&&!body.resend&&c.failures<5)return reply({ok:false,message:'device_code_required'},428);
    if(c&&now-new Date(c.sent_at).getTime()<60000)return reply({ok:false,message:'wait_resend'},429);
    const fresh=c&&now-new Date(c.window_start).getTime()<3600000;
    if(fresh&&c.sends>=5)return reply({ok:false,message:'send_limit'},429);
    const a=new Uint32Array(1);do{crypto.getRandomValues(a)}while(a[0]>=4294000000);
    const otp=String(a[0]%1000000).padStart(6,'0'),salt=crypto.randomUUID(),digest=await verifier(otp,salt);
    try{await send(email,otp)}catch{return reply({ok:false,message:'mail_unavailable'},502)}
    await tx`insert into private.enl_device_challenge(account_key,device_hash,email,digest,salt,sent_at,expires_at,window_start,sends,failures)
     values(${key},${device},${email},${digest},${salt},now(),now()+interval '10 minutes',now(),1,0)
     on conflict(account_key) do update set device_hash=excluded.device_hash,email=excluded.email,digest=excluded.digest,salt=excluded.salt,
     sent_at=now(),expires_at=excluded.expires_at,window_start=case when ${!!fresh} then enl_device_challenge.window_start else now() end,
     sends=case when ${!!fresh} then enl_device_challenge.sends+1 else 1 end,failures=0`;
    return reply({ok:false,message:'device_code_required'},428);
   }
  }
  // Each password login still receives its own revocable session.
  await tx`insert into private.enl_login_devices(account_key,device_hash,email) values(${key},${device},${email})
    on conflict(account_key,device_hash) do nothing`;
  // The legacy device-registration trigger records direct verification. Undo
  // only its transient stamp for inherited trust within this same transaction.
  if(policy.sharedEmailVerified)await tx`update private.enl_password_schedule set verified_email=null
    where account_key=${key} and verified_email=${email}`;
  return reply({...result,...await issueSession(tx,key,device),passwordPolicy:await schedule(tx,key)});
 });
}
