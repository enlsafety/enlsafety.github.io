const clean=(v:any)=>String(v??'').trim();
const enc=new TextEncoder();
const sha=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(v))),b=>b.toString(16).padStart(2,"0")).join("");
// Both a new subscription and a later sign-in must have exactly one owner for this endpoint.
export async function assignPushOwner(sql:any,u:any,body:any,json:any){
  const sub=body.subscription||{},endpoint=clean(sub.endpoint),p256dh=clean(sub.keys?.p256dh),auth=clean(sub.keys?.auth);
  if(!endpoint||!p256dh||!auth)return json({ok:false,message:"invalid_subscription"},400);
  const endpointHash=await sha(endpoint);
  const preferences=body.preferences&&typeof body.preferences==="object"?body.preferences:{};

  await sql`select pg_advisory_xact_lock(hashtextextended(${endpointHash},425))`;
  const former=await sql`delete from public.enl_push_subscriptions
    where endpoint_hash=${endpointHash} and user_id<>${u.id} returning id`;
  await sql`insert into public.enl_push_subscriptions
    (endpoint_hash,endpoint,p256dh,auth,user_id,user_name,role,position,site_id,preferences,user_agent,updated_at,last_seen_at)
    values(${endpointHash},${endpoint},${p256dh},${auth},${u.id},${u.name},${u.role},${u.position},${u.siteId||null},
       ${sql.json(preferences)}::jsonb,${clean(body.userAgent).slice(0,300)},now(),now())
    on conflict(endpoint_hash,user_id) do update set
      endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth=excluded.auth,user_name=excluded.user_name,
      role=excluded.role,position=excluded.position,site_id=excluded.site_id,preferences=excluded.preferences,
      user_agent=excluded.user_agent,updated_at=now(),last_seen_at=now()`;
  return json({ok:true,userId:u.id,role:u.role,transferred:former.length});
}
