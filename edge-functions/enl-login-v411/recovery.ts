import {hashToken,validToken} from '../_shared/device-runtime.ts';

// The recipient and the reset value come exclusively from the locked roster.
export async function recoverPassword(sql:any,b:any,send:any,verifier:any,reply:any){
 const key=String(b.accountKey||''),hq=key.startsWith('hq:'),id=key.slice(key.indexOf(':')+1);
 const verify=b.action==='password_recovery_verify',code=String(b.code||'').trim();
 const fail=(message:string,status=400)=>reply({ok:false,message},status);
 if(!/^(hq|site):.{1,160}$/.test(key)||!validToken(b.deviceKey)||(verify&&!/^\d{6}$/.test(code)))
   return fail('invalid_request');
 return sql.begin(async(t:any)=>{
  const [u]=hq?await t`select h.name,h.role,h.email,h.updated_at::text as stamp,c.phone
   from public.enl_hq_users h left join private.enl_talk_contacts c on c.user_id=h.user_id
    and c.person=h.name and c.email=lower(trim(h.email))
   where h.user_id=${id} and h.active and h.source is distinct from 'role-demonstration' for update of h`:
   await t`select p.name,p.access_role as role,p.email,p.phone,p.job_title,p.updated_at::text as stamp
    from public.enl_site_personnel p join public.enl_site_master s using(site_id)
    where p.personnel_id::text=${id} and p.active and s.active and p.source is distinct from 'role-demonstration' for update of p`;
  const email=String(u?.email||'').trim().toLowerCase(),phone=String(u?.phone||'').replace(/[- ]/g,'');
  if(!u||u.name!==b.name||!/^010\d{8}$/.test(phone)||!/^\S+@enlife\.co\.kr$/.test(email))
   return fail('recovery_contact_required',409);
  if(email!==String(b.email||'').trim().toLowerCase())return fail('recovery_email_mismatch',403);
  const binding=await hashToken(JSON.stringify([key,u.name,u.role,email,phone,u.stamp,b.deviceKey]));
  const [r]=await t`select * from private.enl_password_recovery where account_key=${key} for update`;
  const now=Date.now();
  if(!verify){
   if(r&&now-new Date(r.sent_at).getTime()<60000)return fail('wait_resend',429);
   const fresh=!!r&&now-new Date(r.window_start).getTime()<3600000;
   if(fresh&&r.sends>=5)return fail('send_limit',429);
   const a=new Uint32Array(1);do{crypto.getRandomValues(a)}while(a[0]>=4294000000);
   const otp=String(a[0]%1000000).padStart(6,'0'),salt=crypto.randomUUID(),digest=await verifier(otp,salt);
   try{await send(email,otp,true)}catch{return fail('mail_unavailable',502)}
   await t`insert into private.enl_password_recovery(account_key,binding,salt,digest,sent_at,window_start,sends,failures,expires_at)
     values(${key},${binding},${salt},${digest},now(),now(),1,0,now()+interval '10 minutes')
     on conflict(account_key) do update set binding=excluded.binding,salt=excluded.salt,digest=excluded.digest,
      sent_at=now(),window_start=case when ${fresh} then enl_password_recovery.window_start else now() end,
      sends=case when ${fresh} then enl_password_recovery.sends+1 else 1 end,failures=0,expires_at=excluded.expires_at`;
   return reply({ok:true});
  }
  if(!r||!r.digest||binding!==r.binding||new Date(r.expires_at).getTime()<=now)return fail('code_expired',409);
  if(r.failures>=5)return fail('code_locked',429);
  if(await verifier(code,r.salt)!==r.digest){
   await t`update private.enl_password_recovery set failures=failures+1 where account_key=${key}`;
   return fail(r.failures>=4?'code_locked':'incorrect_code',403);
  }
  // Use the normal account triggers for credential invalidation and joint managers.
  const proof=await hashToken(phone.slice(-4));
  if(hq)await t`update public.enl_hq_users set password_hash=${proof},updated_at=now(),updated_by_id=${id},
   updated_by_role=${u.role},updated_by_name=${u.name} where user_id=${id}`;
  else await t`update public.enl_site_personnel set pin_hash=${proof},updated_at=now(),updated_by_id=${id},
   updated_by_role=${u.role},updated_by_name=${u.name},updated_by_position=${u.job_title} where personnel_id::text=${id}`;
  const keys=[key];
  if(!hq&&u.role==='field'){
   const peers=await t`select other.account_key from private.enl_joint_site_email_members mine
    join private.enl_joint_site_email_members other using(address)
    join public.enl_site_personnel p on 'site:'||p.personnel_id::text=other.account_key
    where mine.account_key=${key} and mine.address=${email} and other.account_key<>${key}
    and p.active and p.access_role='field' and lower(trim(p.email))=${email} and p.pin_hash=${proof}`;
   keys.push(...peers.map((p:any)=>p.account_key));
  }
  for(const k of keys){
   const policy=await t`update private.enl_password_schedule set initial=true,changed_at=now(),next_prompt=now(),
    reminder_after=null where account_key=${k} returning initial`;
   if(!policy.length)throw Error('missing_schedule');
   const wk='worker:'+(k.startsWith('site:')?k.slice(5):k);
   await t`delete from private.enl_login_devices where account_key in (${k},${wk})`;
   await t`delete from private.enl_device_challenge where account_key=${k}`;
   await t`delete from private.enl_email_enrollment_attempts where account_key=${wk}`;
   await t`update private.enl_password_recovery set digest='',binding='',expires_at=now() where account_key=${k}`;
  }
  return reply({ok:true,initial:true});
 });
}
