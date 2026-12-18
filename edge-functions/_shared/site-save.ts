const clean=(value:any)=>String(value??'').trim();
const count=(v:any)=>Math.max(0,Math.trunc(Number(v)||0));
const profileKeys=['corporation','business_number','insurance_number','confirmed_on','original_check'];
const editable=['site_name','source_site_name','site_type','region','start_date','contract_end_date','address',
  'headcount_basis','safety_outsource_status','safety_agency','agency_manager','agency_phone','contract_period',
  'inspection_cycle','course_holes','work_pattern','agency_scope','agency_note','verification_note','source'];
// Both site screens display contacts from the personnel editor or safety card.
// Never replay read-only contact snapshots over a newer assignment.
export async function saveSite(sql:any,body:any,json:any){
  const deny=(message:string,status:number)=>json({ok:false,message},status);
  const a=body.actor||{},p=body.site;
  if(a.role!=='safety'||!a.id||!body.actorPasswordHash)return deny('forbidden',403);
  const [u]=await sql`select user_id,name,position from public.enl_hq_users where user_id=${a.id}
    and active and role='safety' and password_hash=${body.actorPasswordHash} for share`;
  if(!u)return deny('forbidden',403);
  if(!p||typeof p!=='object'||Array.isArray(p))return deny('invalid_site',400);
  const sid=clean(p.site_id)||'site-'+crypto.randomUUID();
  const [old]=await sql`select * from public.enl_site_master where site_id=${sid} for update`;
  if(!clean(p.site_name??old?.site_name))return deny('invalid_site',400);
  const profile=p.safety_card_profile;
  if(profile!==undefined&&(!profile||typeof profile!=='object'||Array.isArray(profile)||
     Object.values(profile).some(v=>typeof v!=='string'||v.length>4000)))return deny('invalid_site_profile',400);
  const fields:any={};
  for(const key of editable)fields[key]=p[key]===undefined?(old?.[key]??''):clean(p[key]);
  fields.source=fields.source||'manual';
  fields.regular_count=count(p.regular_count??old?.regular_count);
  fields.daily_count=count(p.daily_count??old?.daily_count);
  fields.total_count=fields.regular_count+fields.daily_count;
  fields.needs_verification=p.needs_verification===undefined?!!old?.needs_verification:!!p.needs_verification;
  fields.active=p.active===undefined?old?.active!==false:p.active!==false;
  fields.safety_card_profile={...old?.safety_card_profile};
  for(const key of profileKeys)if(profile?.[key]!==undefined)fields.safety_card_profile[key]=clean(profile[key]);
  fields.safety_card_profile=sql.json(fields.safety_card_profile);
  Object.assign(fields,{updated_by_id:u.user_id,updated_by_name:u.name,updated_by_role:'safety',updated_by_position:clean(u.position),updated_at:new Date().toISOString()});
  const [site]=old
    ?await sql`update public.enl_site_master set ${sql(fields,...Object.keys(fields))} where site_id=${sid} returning *`
    :await sql`insert into public.enl_site_master ${sql({...fields,site_id:sid,created_at:fields.updated_at})} returning *`;
  await sql`insert into public.enl_site_audit(site_id,action,editor_id,editor_name,editor_role,editor_position,changed_at,before_payload,after_payload)
    values(${sid},${old?'update':'create'},${u.user_id},${u.name},'safety',${clean(u.position)},now(),
      ${old?sql.json(old):null}::jsonb,${sql.json(site)}::jsonb)`;
  return json({ok:true,site});
}
