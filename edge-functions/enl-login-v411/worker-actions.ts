import "../../signature-model.js";
import { hashToken } from "../_shared/device-runtime.ts";

// The device runtime has already checked the role-specific session key.
export async function workerActions(sql:any,b:any,verify:any,reply:any){
 const siteKey=(id:string)=>id==='s16'?'s15':id;
 const {action,actor}=b, forbidden=()=>reply({ok:false,message:'forbidden'},403);
 const invalid=()=>reply({ok:false,message:'invalid_request'},400);
 const uuid=(s:any)=>typeof s==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s);
 if(action==='worker_list'||action==='worker_sign'){
  if(actor?.role!=='worker')return forbidden();
  return sql.begin(async(tx:any)=>{
   const [person]=String(actor.id).startsWith('hq:')?
    await tx`select 'hq' as site_id,name,coalesce(nullif(department,''),'본사') as site_name
     from public.enl_hq_users where user_id=${actor.id.slice(3)} and active and role='hq_worker' for share`:
    await tx`select p.site_id,p.name,m.site_name from public.enl_site_personnel p
     join public.enl_site_master m on p.site_id=m.site_id and m.active
     where p.personnel_id::text=${actor.id} and p.active and p.access_role='worker'
     and p.job_title not in ('현장소장','서무','파트장') for share of p`;
   if(!person||person.site_id!==actor.siteId)return forbidden();
   const policyKey=String(actor.id).startsWith('hq:')?actor.id:'site:'+actor.id;
   const [policy]=await tx`select initial from private.enl_password_schedule where account_key=${policyKey} for share`;
   if(!policy||policy.initial!==false)return reply({ok:false,message:'password_change_required'},403);
   const workerSite=siteKey(person.site_id);
   if(workerSite==='s15')person.site_name='알펜시아';
   if(action==='worker_list'){
    const rows=await tx`select r.id,r.category,r.title,r.content,r.digest,r.created_at,r.author_name,a.signed_at,a.signed_name,exists(select 1 from private.enl_pk_receipts e where e.account_key='worker:'||a.worker_id and e.binding->>'id'=r.id::text and e.consumed_at is not null) as passkey
      from private.enl_signature_recipients a join private.enl_signature_requests r on r.id=a.request_id
      where a.worker_id=${actor.id} and r.site_id=${workerSite} and (r.site_id<>'hq' or r.category in ('education','risk'))
      order by a.signed_at is not null,r.created_at desc`;
    const [activeKey]=await tx`select 1 from private.enl_passkeys where account_key=${'worker:'+actor.id} and revoked_at is null`;
    return reply({ok:true,rows,person,passkey:!!activeKey});
   }
   if(!uuid(b.id)||!b.digest||b.confirm!==true||b.signature!==person.name)return invalid();
   const [pending]=await tx`select r.site_id,r.category,r.title,r.content from private.enl_signature_recipients a
     join private.enl_signature_requests r on a.request_id=r.id where r.id=${b.id} and r.site_id=${workerSite} and (r.site_id<>'hq' or r.category in ('education','risk'))
     and a.worker_id=${actor.id} and a.signed_at is null and r.digest=${b.digest} for update of a,r`;
   if(!pending||await hashToken(JSON.stringify([b.id,pending.site_id,pending.category,pending.title,pending.content]))!==b.digest)
    return reply({ok:false,message:'not_pending'},409);
   const signature=(globalThis as any).ENLSignature;
   if(b.consent!==signature.consent||!signature.matches(person.name,b.signatureStyle,b.ink))return invalid();
   const proof={method:'device_session',signatureStyle:b.signatureStyle??0,ink:b.ink,affiliation:person.site_name,
     account:'worker:'+actor.id,consent:b.consent,fingerprint:await hashToken(b.consent),consentId:crypto.randomUUID(),
     source:JSON.stringify([b.id,pending.site_id,pending.category,pending.title,pending.content])};
   const [saved]=await tx`update private.enl_signature_recipients a
     set signed_at=now(),signed_name=${person.name},signed_digest=r.digest,signature_proof=${JSON.stringify(proof)}::text::jsonb
     from private.enl_signature_requests r where a.request_id=r.id and r.id=${b.id}
     and r.site_id=${workerSite} and (r.site_id<>'hq' or r.category in ('education','risk')) and a.worker_id=${actor.id} and a.signed_at is null and r.digest=${b.digest}
     returning a.signed_at,a.signed_name`;
   return saved?reply({ok:true,...saved,passkey:false}):reply({ok:false,message:'not_pending'},409);
  });
 }
 const staff=await verify();
 if(!staff||!['field','safety'].includes(staff.role))return forbidden();
 const scope=staff.role==='field'?siteKey(staff.siteId):'';
 if(staff.role==='field'&&(!scope||(b.siteId&&siteKey(b.siteId)!==scope)))return forbidden();
 const sites=await sql`select distinct case when site_id='s16' then 's15' else site_id end site_id,
     case when site_id in ('s15','s16') then '알펜시아' else site_name end site_name from public.enl_site_master
    where active and (${scope}='' or site_id=${scope} or (${scope}='s15' and site_id='s16')) order by site_name`;
 if(staff.role==='safety')sites.push({site_id:'hq',site_name:'본사'});
 const site=siteKey(b.siteId)||sites[0]?.site_id;
 if(!sites.some((s:any)=>s.site_id===site))return forbidden();
 if(action==='sign_targets'){
  const people=site==='hq'?await sql`select 'hq:'||user_id as id,name,position as job_title
   from public.enl_hq_users where active and role='hq_worker' order by name`:
   await sql`select personnel_id::text as id,name,job_title from public.enl_site_personnel
    where (site_id=${site} or (${site}='s15' and site_id='s16')) and active and access_role='worker' and nullif(pin_hash,'') is not null
    and job_title not in ('현장소장','서무','파트장') order by name`;
  const requests=await sql`select r.id,r.title,r.category,r.content,r.created_at,r.author_name,
    json_agg(json_build_object('name',a.assigned_name,'signed_at',a.signed_at,'signed_name',a.signed_name,
      'passkey',exists(select 1 from private.enl_pk_receipts e where e.account_key='worker:'||a.worker_id and e.binding->>'id'=r.id::text and e.consumed_at is not null))
      order by a.assigned_name) as recipients
    from private.enl_signature_requests r join private.enl_signature_recipients a on r.id=a.request_id
    where r.site_id=${site} group by r.id order by r.created_at desc`;
  return reply({ok:true,sites,site,people,requests});
 }
 const title=typeof b.title==='string'?b.title.trim():'',content=typeof b.content==='string'?b.content.trim():'';
 const ids=b.ids;
 if(action!=='sign_create'||!b.siteId||!uuid(b.id)||!Array.isArray(ids)||!ids.length||ids.length>1000||
    ids.some(id=>typeof id!=='string'||!id||id.includes(','))||!title||title.length>120||!content||content.length>16000||
    !(site==='hq'?['education','risk']:['tbm','education','risk','opinion']).includes(b.category))return invalid();
 const digest=await hashToken(JSON.stringify([b.id,site,b.category,title,content]));
 return sql.begin(async(tx:any)=>{
  const selected=site==='hq'?await tx`select 'hq:'||user_id as id from public.enl_hq_users
    where active and role='hq_worker' and 'hq:'||user_id=any(string_to_array(${ids.join(',')},',')) for share`:
    await tx`select personnel_id::text as id from public.enl_site_personnel where active and (site_id=${site} or (${site}='s15' and site_id='s16'))
   and access_role='worker' and job_title not in ('현장소장','서무','파트장') and nullif(pin_hash,'') is not null
   and personnel_id::text=any(string_to_array(${ids.join(',')},',')) for share`;
  if(selected.length!==ids.length)return forbidden();
  const [created]=await tx`insert into private.enl_signature_requests(id,site_id,category,title,content,digest,author_id,author_name,author_role)
   values(${b.id},${site},${b.category},${title},${content},${digest},${staff.id},${staff.name},${staff.role})
   on conflict do nothing returning id`;
  if(!created)return reply({ok:false,message:'duplicate_request'},409);
  if(site==='hq')await tx`insert into private.enl_signature_recipients(request_id,worker_id,assigned_name)
    select ${b.id},'hq:'||user_id,name from public.enl_hq_users
    where active and role='hq_worker' and 'hq:'||user_id=any(string_to_array(${ids.join(',')},','))`;
  else await tx`insert into private.enl_signature_recipients(request_id,worker_id,assigned_name)
    select ${b.id},personnel_id::text,name from public.enl_site_personnel where (site_id=${site} or (${site}='s15' and site_id='s16'))
      and personnel_id::text=any(string_to_array(${ids.join(',')},','))`;
  return reply({ok:true,count:ids.length});
 });
}
