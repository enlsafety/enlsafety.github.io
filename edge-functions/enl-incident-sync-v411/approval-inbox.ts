import {policyProvider} from './policy-management.ts';
const digest=async(text:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
const url='https://safety.enlife.co.kr/?sign=inbox_#{서명토큰}';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const dateKR=(at:any)=>new Date(new Date(at).getTime()+32400000).toISOString().slice(0,16).replace('T',' ').replaceAll('-','.');
async function template(pin?:string):Promise<any>{
 const channel=Deno.env.get('SOLAPI_PFID');
 if(!channel||!Deno.env.get('SOLAPI_API_KEY')||!Deno.env.get('SOLAPI_API_SECRET'))return {state:'config'};
 try{
  const list=pin?[await policyProvider('/kakao/v2/templates/'+encodeURIComponent(pin))]:
   (await policyProvider('/kakao/v2/templates/?channelId='+encodeURIComponent(channel)+'&limit=100')).templateList;
  const choices=list.filter((t:any)=>t.channelId===channel&&!t.isHidden&&!t.isDeleted&&
   ['이앤엘통합결재대기안내','통합결재대기안내'].includes(String(t.name).replace(/[\s_]/g,'')));
  if(choices.length!==1)return {state:choices.length?'ambiguous':'missing'};
  const t=choices[0];
  if(t.status!=='APPROVED')return {state:t.status==='REJECTED'?'rejected':'inspecting'};
  const btn=t.buttons?.[0],fields=['성명','기준일시','대기건수','최초요청일'],body=String(t.content||'');
  const full=JSON.stringify([body,t.buttons,t.header,t.emphasizeTitle,t.emphasizeSubtitle,t.extra,t.item,t.highlight,t.quickReplies]);
  if(!t.templateId||pin&&t.templateId!==pin||!body.includes('결재')||!body.includes('전자서명')||
   fields.some(k=>!body.includes('#{'+k+'}'))||body.includes('#{서명토큰}')||
   (full.match(/#\{[^}]+\}/g)||[]).some(v=>![...fields,'서명토큰'].includes(v.slice(2,-1)))||
   t.buttons?.length!==1||btn.buttonType!=='WL'||btn.linkMo!==url||btn.linkPc!==url||
   btn.linkIos||btn.linkAnd||t.quickReplies?.length||full.split('#{서명토큰}').length!==3)return {state:'mismatch'};
  return {state:'approved',id:t.templateId,channel,body};
 }catch{return {state:'unavailable'}}
}
async function recipients(sql:any,key:string){
 const rows=await sql`select p.actor_key,p.recipient,p.position,p.phone,s.site_name,
  min(p.at_time) first_at, jsonb_agg(jsonb_build_object('ref',p.ref,'module',p.module,'title',p.title,'at',p.at_time) order by p.at_time,p.ref) items,
  n.state,n.requested_at,n.requested_at>now()-interval '24 hours' recent
  from private.enl_inbox_pending p left join public.enl_site_master s on p.home=s.site_id
  left join lateral (select requested_at,state from private.enl_inbox_notices where actor_key=p.actor_key and state<>'cancelled' order by requested_at desc limit 1) n on true
  where (${key}::text='' or p.actor_key=${key}) and p.role<>'safety'
  group by p.actor_key,p.recipient,p.position,p.phone,s.site_name,n.state,n.requested_at order by min(p.at_time),p.actor_key`;
 return Promise.all(rows.map(async(r:any)=>{
  const stamp=await digest(JSON.stringify([r.actor_key,r.recipient,r.phone,r.items]));
  return {...r,stamp,valid:/^010[0-9]{8}$/.test(r.phone||'')&&!!r.first_at};
 }));
}
export async function inboxAction(sql:any,a:any,b:any,reply:any){
 const deny=()=>reply({ok:false,message:'inbox_forbidden'},403);
 const changed=()=>reply({ok:false,message:'inbox_changed'},409);
 const self=(a.role==='field'?'site:':'hq:')+a.id;
 if(['manager','worker'].includes(a.role)&&b.link===undefined&&['inbox_list','inbox_count'].includes(b.action))return reply({ok:true,items:[],count:0});
 if(!['safety','field','executive'].includes(a.role))return deny();
 if(b.action==='inbox_count'&&a.role!=='safety'){
  const [r]=await sql`select count(*)::int as count from private.enl_inbox_pending
    where actor_key=${self} and recipient=${a.name} and role=${a.role} and (home is null or home=${a.siteId||''})`;
  return reply({ok:true,count:r.count});
 }
 if(b.action==='inbox_list'){
  if(b.link!==undefined){
   if(typeof b.link!=='string'||!uuid.test(b.link))return deny();
   const [notice]=await sql`select 1 from private.enl_inbox_notices where actor_key=${self} and recipient=${a.name}
    and link_hash=${await digest(b.link)} and requested_at>now()-interval '7 days'
    and state in ('accepted','unknown','sending')`;
   if(!notice)return deny();
  }
  const items=await sql`select module,title,at_time as at,target from private.enl_inbox_pending
    where actor_key=${self} and recipient=${a.name} and role=${a.role} and (home is null or home=${a.siteId||''}) order by at_time,ref`;
  return reply({ok:true,items});
 }
 if(a.role!=='safety'||!['inbox_preview','inbox_send','inbox_overview','inbox_count'].includes(b.action))return deny();
 const [owner]=await sql`select 1 from public.enl_hq_users h where user_id=${a.id} and active and role='safety'
  and name=${a.name} and coalesce(to_jsonb(h)->>'source','')<>'role-demonstration'`;
 if(!owner)return deny();
 if(b.action==='inbox_count'||b.action==='inbox_overview'){
  if(b.action==='inbox_count'){
   const [r]=await sql`select count(*)::int as count from private.enl_inbox_pending`;
   return reply({ok:true,count:r.count});
  }
  // One document can be waiting on several parallel signers. Never return contact details.
  const rows=await sql`select p.actor_key as person,p.recipient as name,p.position,coalesce(s.site_name,'본사') as site,
    p.module,p.title,p.at_time as at,p.target->>'day' as day,
    case when p.module='incident' then p.target->>'incident' else p.ref end as document
   from private.enl_inbox_pending p left join public.enl_site_master s on p.home=s.site_id
   order by p.at_time,p.title,p.recipient,p.ref`;
  return reply({ok:true,rows});
 }
 if(b.action==='inbox_preview'){
  const [spec,rows]=await Promise.all([template(),recipients(sql,'')]);
  return reply({ok:true,spec:{state:spec.state,id:spec.id,body:spec.body},people:rows.map(r=>({
   key:r.actor_key,name:r.recipient,position:r.position,site:r.site_name||'본사',first:r.first_at,
   items:r.items.map(({title,at,module}:any)=>({title,at,module})),stamp:r.stamp,valid:r.valid,
   recent:!!r.recent,last:r.requested_at,state:r.state}))});
 }
 if(b.confirmPaid!==true||b.count!==1||typeof b.key!=='string'||!b.key||b.key.length>180||b.key===self||
    typeof b.templateId!=='string'||!/^[A-Za-z0-9_-]{5,100}$/.test(b.templateId)||!Number.isSafeInteger(b.documents)||b.documents<1)return deny();
 const spec=await template(b.templateId);
 if(spec.state!=='approved')return reply({ok:true,state:'blocked'});
 // Serialize claims; never hold a transaction across a paid network operation.
 const token=crypto.randomUUID();
 const claim=await sql.begin(async(t:any)=>{
  await t`select pg_advisory_xact_lock(hashtext('enl-inbox'),hashtext(${b.key}))`;
  const [r]=await recipients(t,b.key);
  if(!r||!r.valid||r.recent||r.stamp!==b.stamp||r.recipient!==b.name||r.items.length!==b.documents)return null;
  const [saved]=await t`insert into private.enl_inbox_notices(actor_key,recipient,phone_hash,link_hash,requested_by,item_count,snapshot,template_id,state)
   values(${r.actor_key},${r.recipient},${await digest(r.phone)},${await digest(token)},${a.id},${r.items.length},${r.stamp},${spec.id},'sending') returning id,requested_at`;
  return {...saved,r};
 });
 if(!claim)return changed();
 const {r}=claim;
 const [latest]=await recipients(sql,b.key);
 if(!latest||latest.stamp!==r.stamp){
  await sql`update private.enl_inbox_notices set state='cancelled' where id=${claim.id}`;
  return changed();
 }
 const variables={'#{성명}':r.recipient,'#{기준일시}':dateKR(claim.requested_at),'#{대기건수}':String(r.items.length),
  '#{최초요청일}':dateKR(r.first_at).slice(0,10),'#{서명토큰}':token};
 let state='unknown',group=null;
 try{
  const result=await policyProvider('/messages/v4/send-many/detail',{messages:[{to:r.phone,type:'ATA',
   kakaoOptions:{pfId:spec.channel,templateId:spec.id,disableSms:true,variables}}]});
  group=result.groupInfo?.groupId||null;
  if(result.failedMessageList?.length)state='failed';
  else if(group&&Array.isArray(result.failedMessageList))state='accepted';
 }catch(e){if(/^provider_4(00|01|03|04|22)$/.test((e as Error).message))state='failed'}
 await sql`update private.enl_inbox_notices set state=${state},group_id=${group} where id=${claim.id} and state='sending'`;
 return reply({ok:true,state});
}
