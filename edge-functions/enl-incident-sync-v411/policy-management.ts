import {validDocumentEvidence,documentEvidenceUrl} from './document-evidence.ts';
// E&L CEO safety policy and objectives: globally dated posters, site-specific proof and approval.
// Routed only after index.ts has verified the actor with current credentials.
const policyKinds = new Set(['policy','objectives']);
const policyText = (value:unknown, max=128) =>
  typeof value==='string' && value.trim().length>0 && value.trim().length<=max && !/[\u0000-\u001f\u007f]/.test(value);
const policyStatus = (value:any) => value?.review_state || 'empty';
function settingsPublic(s:any){
  return {year:Number(s.policy_year),date:s.effective_date,revision:Number(s.revision),updatedAt:s.updated_at,updatedBy:s.updated_by_name};
}
export async function policyRequest(sql:any,actor:any,body:any,reply:any){
  const action=body.action,admin=actor.role==='safety',field=actor.role==='field';
  const siteScoped=field||actor.role==='worker';
  if(!admin&&!['field','worker','manager','executive'].includes(actor.role))
    return reply({ok:false,message:'forbidden'},403);

  if(action.startsWith("platform_policy_ceo_"))return policyEdition(sql,actor,body,reply);
  if(action.startsWith('platform_policy_folder_')){
    if(!admin)return reply({ok:false,message:'forbidden'},403);
    const op=action.slice('platform_policy_folder_'.length),id=body.siteId;
    if(!['create','rename','delete'].includes(op)||!policyText(id)||id==='site-hq'||
       !Number.isSafeInteger(body.folderRevision)||body.folderRevision<0||
       (op!=='delete'&&!policyText(body.name,72)))return reply({ok:false,message:'invalid_folder'},400);
    return sql.begin(async(tx:any)=>{
      await tx`select pg_advisory_xact_lock(hashtextextended(${id},2913))`;
      const [target]=await tx`select site_id from public.enl_site_master where site_id=${id} for share`;
      if(!target)return reply({ok:false,message:'site_unavailable'},404);
      const [prev]=await tx`select deleted,revision from private.enl_policy_folders where site_id=${id} for update`;
      if((prev?.revision??0)!==body.folderRevision||Boolean(prev?.deleted)!==(op==='create'))
        return reply({ok:false,message:'folder_changed'},409);
      await tx`insert into private.enl_policy_folders(site_id,display_name,deleted)
        values(${id},${op==='delete'?null:body.name.trim()},${op==='delete'})
        on conflict(site_id) do update set display_name=excluded.display_name,
        deleted=excluded.deleted,revision=enl_policy_folders.revision+1`;
      return reply({ok:true});
    });
  }

  if(action==='platform_policy_list'){
    const [settings]=await sql`select policy_year,effective_date::text as effective_date,revision,updated_at,updated_by_name
      from private.enl_policy_settings where singleton`;
    const visible=siteScoped?sql`s.site_id=${actor.siteId}`:sql`true`;
    const sites=await sql`select s.site_id,s.site_name,s.active,coalesce(pf.display_name,f.display_name,s.site_name) as folder_name,
      coalesce(pf.revision,0) as folder_revision,p.id as policy_proof_id,p.review_state as policy_state,
      o.id as objectives_proof_id,o.review_state as objectives_state
      from public.enl_site_master s left join private.enl_org_folders f on f.site_id=s.site_id and not f.deleted
      left join private.enl_policy_folders pf on pf.site_id=s.site_id
      left join lateral (
        select id,review_state from private.enl_policy_evidence
        where site_id=s.site_id and settings_revision=${settings.revision} and document_kind='policy'
        order by id desc limit 1
      ) p on true
      left join lateral (
        select id,review_state from private.enl_policy_evidence
        where site_id=s.site_id and settings_revision=${settings.revision} and document_kind='objectives'
        order by id desc limit 1
      ) o on true
      where pf.deleted is not true and s.site_id <> 'site-hq' and ${visible}
      order by (s.active is false),s.site_name,s.site_id`;
    const candidates=admin&&body.manageFolders===true?await sql`
      select s.site_id,s.site_name,pf.revision as folder_revision
      from private.enl_policy_folders pf join public.enl_site_master s on pf.site_id=s.site_id
      where pf.deleted and s.site_id<>'site-hq' order by s.site_name`:[];
    const sortKo=(a:string,b:string)=>a.trim().localeCompare(b.trim(),'ko',{numeric:true});
    sites.sort((a:any,b:any)=>sortKo(a.folder_name,b.folder_name)||sortKo(a.site_name,b.site_name));
    return reply({ok:true,settings:settingsPublic(settings),candidates,sites:sites.map((s:any)=>({
      folder_revision:s.folder_revision,siteId:s.site_id,siteName:s.site_name,folderName:s.folder_name,active:s.active!==false,
      policyState:s.policy_state||'empty',objectivesState:s.objectives_state||'empty',
      complete:s.active!==false && s.policy_state==='approved' && s.objectives_state==='approved'
    }))});
  }

  if(action==='platform_policy_global_update'){
    if(!admin)return reply({ok:false,message:'forbidden'},403);
    const year=body.year,date=body.date,expected=body.revision;
    if(!Number.isInteger(year)||year<2000||year>2100||
      typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||
      !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
      !Number.isInteger(expected)||expected<1)
      return reply({ok:false,message:'invalid_settings'},400);
    return sql.begin(async(tx:any)=>{
      const [prior]=await tx`select revision,policy_year,effective_date::text as effective_date
        from private.enl_policy_settings where singleton for update`;
      if(prior.revision!==expected)return reply({ok:false,message:'settings_changed'},409);
      if(prior.policy_year===year&&prior.effective_date===date)return reply({ok:true,unchanged:true,settings:{year,date,revision:expected}});
      const [saved]=await tx`update private.enl_policy_settings
        set policy_year=${year},effective_date=${date}::date,revision=revision+1,
          updated_at=now(),updated_by_id=${actor.id},updated_by_name=${actor.name}
        where singleton returning revision,policy_year,effective_date::text as effective_date,updated_at,updated_by_name`;
      await tx`insert into private.enl_policy_settings_history
        (revision,policy_year,effective_date,updated_at,updated_by_id,updated_by_name)
        values (${saved.revision},${year},${date}::date,${saved.updated_at},${actor.id},${actor.name})`;
      return reply({ok:true,settings:settingsPublic(saved)});
    });
  }

  const siteId=body.siteId,kind=body.kind;
  if(!policyText(siteId)||!policyKinds.has(kind) || siteScoped&&siteId!==actor.siteId)
    return reply({ok:false,message:'forbidden'},403);
  const visible=siteScoped?sql`s.site_id=${actor.siteId}`:sql`true`;
  const [site]=await sql`select s.site_id,s.site_name,s.active,coalesce(pf.display_name,f.display_name,s.site_name) as folder_name
    from public.enl_site_master s left join private.enl_org_folders f on f.site_id=s.site_id and not f.deleted
      left join private.enl_policy_folders pf on pf.site_id=s.site_id
    where pf.deleted is not true and s.site_id=${siteId} and s.site_id<>'site-hq' and ${visible}`;
  if(!site)return reply({ok:false,message:'site_unavailable'},404);

  if(action==='platform_policy_open'){
    // Read the edition and its PDF in the same database snapshot during a rollout.
    const [settings]=await sql`select s.policy_year,s.effective_date::text as effective_date,s.revision,s.updated_at,s.updated_by_name,
      encode(p.pdf,'base64') as pdf,p.changed_at from private.enl_policy_settings s
      left join private.enl_policy_posters p on p.document_kind=${kind} and ${body.includePoster===true}::boolean where s.singleton`;
    const poster=settings.pdf?{pdf:settings.pdf,changed_at:settings.changed_at}:null;
    const [proof]=await sql`select id,review_state,submitted_by_name,submitted_at,reviewed_by_name,reviewed_at,
      review_note,encode(photo_jpeg,'base64') as jpeg
      from private.enl_policy_evidence
      where site_id=${siteId} and document_kind=${kind} and settings_revision=${settings.revision}
      order by id desc limit 1`;
    return reply({ok:true,settings:settingsPublic(settings),site:{
      siteId:site.site_id,siteName:site.site_name,folderName:site.folder_name,active:site.active!==false
    },kind,poster:poster||null,proof:proof?{
      id:Number(proof.id),state:policyStatus(proof),submittedBy:proof.submitted_by_name,
      submittedAt:proof.submitted_at,reviewedBy:proof.reviewed_by_name,
      reviewedAt:proof.reviewed_at,reviewNote:proof.review_note,
      photo:documentEvidenceUrl(proof.jpeg)
    }:null});
  }

  const revision=body.revision;
  if(!Number.isInteger(revision)||revision<1)return reply({ok:false,message:'invalid_revision'},400);
  if(action==='platform_policy_submit'){
    if(!field||site.active===false)return reply({ok:false,message:'forbidden'},403);
    if(!validDocumentEvidence(body.photo))return reply({ok:false,message:'photo_required'},400);
    return sql.begin(async(tx:any)=>{
      await tx`select pg_advisory_xact_lock(hashtextextended(${siteId+':'+kind},9142026))`;
      const [settings]=await tx`select revision,policy_year,effective_date::text as effective_date
        from private.enl_policy_settings where singleton for share`;
      const [currentSite]=await tx`select active from public.enl_site_master
        where site_id=${siteId} and site_id<>'site-hq' for share`;
      if(!currentSite?.active)return reply({ok:false,message:'site_unavailable'},409);
      if(settings.revision!==revision)return reply({ok:false,message:'settings_changed'},409);
      const [prior]=await tx`select review_state from private.enl_policy_evidence where
        site_id=${siteId} and document_kind=${kind} and settings_revision=${revision}
        order by id desc limit 1`;
      if(prior&&prior.review_state!=='rejected')return reply({ok:false,message:'review_state_changed'},409);
      const [saved]=await tx`insert into private.enl_policy_evidence
        (site_id,document_kind,settings_revision,policy_year,effective_date,photo_jpeg,submitted_by_id,submitted_by_name)
        values(${siteId},${kind},${revision},${settings.policy_year},${settings.effective_date}::date,
          decode(${body.photo},'base64'),${actor.id},${actor.name}) returning id`;
      return reply({ok:true,id:Number(saved.id),state:'pending'});
    });
  }

  if(action==='platform_policy_decide'){
    if(!admin)return reply({ok:false,message:'forbidden'},403);
    const decision=body.decision,evidenceId=body.evidenceId,note=typeof body.note==='string'?body.note.trim():'';
    if(!['approved','rejected'].includes(decision)||!Number.isSafeInteger(evidenceId)||evidenceId<1||
      (decision==='rejected'&&!policyText(note,300))||note.length>300)
      return reply({ok:false,message:'invalid_decision'},400);
    return sql.begin(async(tx:any)=>{
      await tx`select pg_advisory_xact_lock(hashtextextended(${siteId+':'+kind},9142026))`;
      const [settings]=await tx`select revision from private.enl_policy_settings where singleton for share`;
      if(settings.revision!==revision)return reply({ok:false,message:'settings_changed'},409);
      const [latest]=await tx`select id,review_state from private.enl_policy_evidence where
        site_id=${siteId} and document_kind=${kind} and settings_revision=${revision}
        order by id desc limit 1 for update`;
      if(!latest||Number(latest.id)!==evidenceId||latest.review_state!=='pending')
        return reply({ok:false,message:'review_state_changed'},409);
      await tx`update private.enl_policy_evidence
        set review_state=${decision},reviewed_by_id=${actor.id},reviewed_by_name=${actor.name},
          reviewed_at=now(),review_note=${note||null} where id=${evidenceId}`;
      return reply({ok:true,state:decision});
    });
  }
  return reply({ok:false,message:'invalid_action'},400);
}

// A single paid notice covers a pair. Each PDF has its own explicit consent,
// source hash and signed artifact. President review is stored separately from the CEO's poster signature.
const policyConsent='문서 내용을 확인했으며 대표이사로서 이 문서에 전자서명하는 데 동의합니다.';
const presidentConsent='문서 내용을 확인했으며 사장으로서 이 문서에 1차 결재 전자서명하는 데 동의합니다.';
const policyTemplateName='이앤엘_안전보건경영방침및목표전자결재';
const policyLegacyTemplateName='이앤엘_안전보건경영방침및목표전자서명';
const policyVariables=['성명','직책','적용연도','시행일','결재단계','요청자','서명토큰'];
const policyLink='https://safety.enlife.co.kr/?sign=#{서명토큰}';
const policyEnv=(k:string)=>Deno.env.get('SOLAPI_'+k)||'';
export async function policyProvider(path:string,body?:any){
 const date=new Date().toISOString(),salt=crypto.randomUUID(),enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode(policyEnv('API_SECRET')),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(date+salt))),b=>b.toString(16).padStart(2,'0')).join('');
 const r=await fetch('https://api.solapi.com'+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),
  headers:{Authorization:'HMAC-SHA256 apiKey='+policyEnv('API_KEY')+', date='+date+', salt='+salt+', signature='+signature,'Content-Type':'application/json'},
  body:body?JSON.stringify(body):undefined});
 if(!r.ok)throw Error('provider_'+r.status);
 return r.json();
}
async function policyTemplate(pin?:string):Promise<any>{
 const channel=policyEnv('PFID');
 if(!channel||!policyEnv('API_KEY')||!policyEnv('API_SECRET'))return {state:'config'};
 try{
  const list=pin?[await policyProvider('/kakao/v2/templates/'+encodeURIComponent(pin))]:
   (await policyProvider('/kakao/v2/templates/?channelId='+encodeURIComponent(channel)+'&limit=100')).templateList;
  const candidates=list.filter((t:any)=>t.channelId===channel&&!t.isHidden&&!t.isDeleted);
  const named=candidates.filter((t:any)=>t.name===policyTemplateName);
  const choices=named.length?named:candidates.filter((t:any)=>t.name===policyLegacyTemplateName);
  if(choices.length!==1)return {state:choices.length?'ambiguous':'missing'};
  const t=choices[0];
  if(t.status!=='APPROVED')return {state:t.status==='REJECTED'?'rejected':'inspecting'};
  const all=JSON.stringify([t.content,t.buttons,t.header,t.emphasizeTitle,t.emphasizeSubtitle,t.extra,t.item,t.highlight,t.quickReplies]);
  const vars=[...new Set((all.match(/#\{[^}]+\}/g)||[]).map(v=>v.slice(2,-1)))];
  const btn=t.buttons?.[0],text=String(t.content||'').replace(/\s/g,'');
  if(!t.templateId||(pin&&pin!==t.templateId)||t.templateId===policyEnv('TEMPLATE_SIGN')||
    !text.includes('경영방침')||!text.includes('목표')||!text.includes('전자서명')||/사고보고|실시규정/.test(all)||
    policyVariables.some(k=>!vars.includes(k))||vars.some(k=>!policyVariables.includes(k))||
    !text.includes('#{성명}#{직책}님')||!text.includes('#{결재단계}')||
    t.buttons?.length!==1||btn.buttonType!=='WL'||btn.linkMo!==policyLink||btn.linkPc!==policyLink||
    btn.linkAnd||btn.linkIos||t.quickReplies?.length)return {state:'mismatch'};
  return {state:'approved',id:t.templateId,vars,content:t.content};
 }catch{return {state:'unavailable'}}
}
// Original PDFs contain a reserved 40,000-byte blank stream. Only validated
// integer coordinates enter it. Preserving its length keeps the xref intact.
function policyInkStream(kind:string,ink:number[][]){
 const filled=(globalThis as any).ENLSignature.isOutline(ink);
 const x=kind==='policy'?453:443;
 let s='q 1 1 1 rg '+x+' 65 104 52 re f 0.1 0 0 -0.1 '+(x+2)+' 114 cm 0.055 0.13 0.27 rg 0.055 0.13 0.27 RG 10 w 1 J 1 j\n';
 for(const line of ink){
  for(let j=0;j<line.length;j+=2)s+=line[j]+' '+line[j+1]+(j?' l\n':' m\n');
  s+=filled?'h f\n':'S\n';
 }
 s+='Q\n';
 if(s.length>40000)throw Error('signature_too_large');
 return s;
}
async function policyEdition(sql:any,a:any,b:any,reply:any){
 const admin=a.role==='safety',ceo=a.role==='executive'&&a.position==='대표이사',
  president=a.role==='executive'&&a.position==='사장',op=b.action.slice('platform_policy_ceo_'.length);
 const forbid=()=>reply({ok:false,message:'forbidden'},403),conflict=()=>reply({ok:false,message:'policy_changed'},409);
 const hidden=()=>op==='summary'?reply({ok:true,edition:null}):forbid();
 if(!admin&&!ceo&&!president)return hidden();
 const [e]=await sql`select e.*,effective_date::text as day,coalesce(h.active and h.role='executive' and h.position='대표이사'
  and h.name=e.signer_name and coalesce(to_jsonb(h)->>'source','')<>'role-demonstration',false) eligible
  from private.enl_policy_editions e left join public.enl_hq_users h on h.user_id=e.signer_id
  where exists(select 1 from public.enl_hq_users z where z.user_id=${a.id} and z.active and z.role=${a.role}
   and z.name=${a.name} and coalesce(to_jsonb(z)->>'source','')<>'role-demonstration')
  order by policy_year desc limit 1`;
 if(!e)return hidden();
 const candidates=await sql`select user_id,name from public.enl_hq_users where active and role='executive' and position='사장'
  and coalesce(to_jsonb(enl_hq_users)->>'source','')<>'role-demonstration'
  and (${e.president_id||null}::text is null or (user_id=${e.president_id||null} and name=${e.president_name||null}))`;
 const p=candidates.length===1?candidates[0]:null;
 if(ceo&&(!e.eligible||e.signer_id!==a.id||e.status==='draft'))return hidden();
 if(president&&(!e.president_required||!p||p.user_id!==a.id||!e.president_requested_at))return hidden();
 if(b.link&&b.link!==e.id)return forbid();
 const rows=await sql`select kind,original_hash hash,signed_at,president_signed_at from private.enl_policy_editions_pdf where edition=${e.id} order by kind desc`;
 if(rows.length!==2)return conflict();
 const hashes=rows.map((v:any)=>v.hash).join('.');
 const pComplete=!!e.president_signed_at&&rows.every((v:any)=>v.president_signed_at);
 const pPending=e.president_required&&!!e.president_requested_at&&!pComplete&&e.status==='draft';
 const own=e.requested_by===a.id, pOwn=e.president_requested_by===a.id;
 const canSign=president&&pPending||ceo&&e.status==='requested'&&(!e.president_required||pComplete);
 const consent=president?presidentConsent:policyConsent;
 const stage=e.status==='published'?'published':e.status==='signed'?'signed':e.status==='requested'?'ceo_requested':
  !e.president_required||pComplete?'ceo_ready':pPending?'president_requested':'president_ready';
 const edition={id:e.id,year:e.policy_year,date:e.day,signer:e.signer_name,status:e.status,stage,
  presidentRequired:e.president_required,president:e.president_name||p?.name||'',presidentEligible:!!p,presidentRequested:e.president_requested_at,
  presidentIssuer:e.president_issuer,presidentSigned:e.president_signed_at,presidentOwn:pOwn,presidentDelivery:e.president_delivery,
  presidentAttempt:e.president_attempt,roleStage:president?'president':ceo?'ceo':null,canSign,
  requested:e.requested_at,issuer:e.issuer,signed:e.signed_at,published:e.published_at,own,delivery:e.delivery,
  attempt:e.attempt,rows,hashes,consent,template:policyTemplateName,url:policyLink};
 if(op==='summary')return reply({ok:true,edition});
 if(op==='read'){
  if(!policyKinds.has(b.kind))return forbid();
  const [doc]=await sql`select encode(coalesce(signed_pdf,original),'base64') pdf,original_hash hash,signed_at,
    president_signed_at,president_proof->'ink' president_ink from private.enl_policy_editions_pdf where edition=${e.id} and kind=${b.kind}`;
  if(!doc)return forbid();
  return reply({ok:true,edition,doc});
 }
 if(b.id!==e.id||b.hashes!==hashes)return conflict();
 if(op==='sign'){
  if(!canSign||b.stage!==(president?'president':'ceo')||!policyKinds.has(b.kind)||b.consent!==consent||
     ![0,1,2,4].includes(b.style)||!(globalThis as any).ENLSignature.matches(a.name,b.style,b.ink))return forbid();
  const proof={name:a.name,id:a.id,position:a.position,method:a.proof,style:b.style,ink:b.ink,consent,hash:b.hash};
  if(president){
   return sql.begin(async(t:any)=>{
    const [locked]=await t`select id from private.enl_policy_editions where id=${e.id} and status='draft' and president_required
      and president_id=${a.id} and president_name=${a.name} and president_verified_at is not null
      and president_signed_at is null and president_template_id is not null
      and exists(select 1 from public.enl_hq_users h where h.user_id=${a.id} and h.active and h.name=${a.name} and h.role='executive' and h.position='사장') for update`;
    if(!locked)return conflict();
    const [doc]=await t`update private.enl_policy_editions_pdf set president_signed_at=now(),president_proof=${t.json(proof)}::jsonb
     where edition=${e.id} and kind=${b.kind} and original_hash=${b.hash} and president_signed_at is null returning kind`;
    if(!doc)return conflict();
    await t`update private.enl_policy_editions set president_signed_at=now() where id=${e.id} and
     (select count(*) from private.enl_policy_editions_pdf where edition=${e.id} and president_signed_at is not null
       and president_proof->>'id'=${a.id} and president_proof->>'hash'=original_hash)=2`;
    return reply({ok:true});
   });
  }
  const path=policyInkStream(b.kind,b.ink);
  return sql.begin(async(t:any)=>{
   const [locked]=await t`select id from private.enl_policy_editions where id=${e.id} and status='requested' and signer_id=${a.id}
    and verified_at is not null and template_id is not null and (not president_required or
      (president_signed_at is not null and (select count(*) from private.enl_policy_editions_pdf d where d.edition=${e.id}
       and d.president_signed_at is not null and d.president_proof->>'id'=president_id and d.president_proof->>'hash'=d.original_hash)=2)) for update`;
   if(!locked)return conflict();
   const [doc]=await t`update private.enl_policy_editions_pdf set signed_at=now(),proof=${t.json(proof)}::jsonb,
     signed_pdf=overlay(original placing convert_to(${path},'UTF8') from position(convert_to(E'%ENL_CEO_SIGNATURE_V1\n','UTF8') in original)+22 for ${path.length})
     where edition=${e.id} and kind=${b.kind} and original_hash=${b.hash} and signed_at is null
      and position(convert_to(E'%ENL_CEO_SIGNATURE_V1\n'||repeat(' ',40000)||E'\n%END_ENL_CEO_SIGNATURE','UTF8') in original)>0 returning kind`;
   if(!doc)return conflict();
   await t`update private.enl_policy_editions set status='signed',signed_at=now() where id=${e.id}
     and (select count(*) from private.enl_policy_editions_pdf where edition=${e.id} and signed_pdf is not null)=2`;
   return reply({ok:true});
  });
 }
 if(!admin)return forbid();
 if(op==='publish'){
  if(!own||e.status!=='signed'||!e.verified_at||b.confirm!==true||e.president_required&&!pComplete)return forbid();
  return sql.begin(async(t:any)=>{
   const [prior]=await t`select revision,policy_year from private.enl_policy_settings where singleton for update`;
   if(prior.revision!==b.revision||prior.policy_year>=e.policy_year)return conflict();
   const [blocked]=await t`select 1 from public.enl_site_master s join private.enl_policy_folders f using(site_id)
    where s.active and s.site_id<>'site-hq' and f.deleted limit 1`;
   if(blocked)return reply({ok:false,message:'policy_hidden_sites'},409);
   const [locked]=await t`update private.enl_policy_editions set status='published',published_at=now(),published_by=${a.id},
    release_revision=${prior.revision+1} where id=${e.id} and status='signed' and requested_by=${a.id}
    and verified_at is not null and signed_at is not null and (select count(*) from private.enl_policy_editions_pdf d where d.edition=${e.id}
     and d.signed_pdf is not null and d.proof->>'id'=${e.signer_id} and d.proof->>'hash'=d.original_hash
     and (not president_required or (d.president_signed_at is not null and d.president_proof->>'id'=president_id
       and d.president_proof->>'hash'=d.original_hash)))=2 returning id`;
   if(!locked)return conflict();
   await t`insert into private.enl_policy_poster_archive select ${prior.revision},document_kind,pdf,changed_at from private.enl_policy_posters`;
   const updated=await t`update private.enl_policy_posters p set pdf=d.signed_pdf,changed_at=now() from private.enl_policy_editions_pdf d
    where d.edition=${e.id} and p.document_kind=d.kind returning p.document_kind`;
   if(updated.length!==2)throw Error('policy_changed');
   await t`update private.enl_policy_settings set policy_year=${e.policy_year},effective_date=${e.day}::date,revision=revision+1,
    updated_at=now(),updated_by_id=${a.id},updated_by_name=${a.name} where singleton`;
   await t`insert into private.enl_policy_settings_history select revision,policy_year,effective_date,updated_at,updated_by_id,updated_by_name
    from private.enl_policy_settings where singleton`;
   return reply({ok:true});
  });
 }
 if(!['check','request','retry'].includes(op)||!['president','ceo'].includes(b.stage))return forbid();
 const first=b.stage==='president';
 const allowed=first?e.president_required&&e.status==='draft'&&!pComplete&&!!p&&
    (op==='request'?!e.president_requested_at:op==='retry'?pOwn&&e.president_delivery==='failed':true):
    e.eligible&&(!e.president_required||pComplete)&&(op==='request'?e.status==='draft':op==='retry'?own&&e.delivery==='failed'&&e.status==='requested':['draft','requested'].includes(e.status));
 if(!allowed)return conflict();
 if(op!=='check'&&(b.paid!==true||b.attempt!==(first?e.president_attempt:e.attempt)))return conflict();
 const recipient=first?p:{user_id:e.signer_id,name:e.signer_name},position=first?'사장':'대표이사',phoneStage=first?'president':'executive';
 const spec=await policyTemplate(first?e.president_template_id:e.template_id||e.president_template_id);
 const [r]=await sql`select private.enl_talk_phone(${'hq:'+recipient.user_id},${recipient.name},'site-hq',${phoneStage}) phone`;
 const ready=/^010[0-9]{8}$/.test(r?.phone||'');
 if(op==='check'||!ready||spec.state!=='approved'||spec.id!==b.templateId)return reply({ok:true,check:spec,ready});
 // Lock each stage before paid calls. No automatic CEO request; no retry of uncertain acceptance.
 const [claim]=first?await sql`update private.enl_policy_editions set president_id=${recipient.user_id},president_name=${recipient.name},
   president_delivery='sending',president_attempt=president_attempt+1,president_verified_at=now(),president_template_id=${spec.id},
   president_requested_at=coalesce(president_requested_at,now()),president_requested_by=${a.id},president_issuer=${a.name}
   where id=${e.id} and status='draft' and president_required and president_signed_at is null and president_attempt=${e.president_attempt}
   and (president_requested_at is null or (president_delivery='failed' and president_requested_by=${a.id}))
   and (president_id is null or president_id=${recipient.user_id} and president_name=${recipient.name})
   and (select count(*) from public.enl_hq_users h where h.active and h.role='executive' and h.position='사장'
    and coalesce(to_jsonb(h)->>'source','')<>'role-demonstration' and (${e.president_id||null}::text is null or h.user_id=${recipient.user_id}))=1
   and exists(select 1 from public.enl_hq_users h where h.user_id=${recipient.user_id} and h.active and h.name=${recipient.name} and h.position='사장' and h.role='executive')
   and private.enl_talk_phone(${'hq:'+recipient.user_id},${recipient.name},'site-hq','president')=${r.phone} returning president_attempt as attempt`:
 await sql`update private.enl_policy_editions set status='requested',delivery='sending',attempt=attempt+1,
  verified_at=now(),template_id=${spec.id},requested_at=coalesce(requested_at,now()),requested_by=${a.id},issuer=${a.name}
  where id=${e.id} and attempt=${e.attempt} and (status='draft' or (status='requested' and delivery='failed' and requested_by=${a.id}))
  and (not president_required or (president_signed_at is not null and (select count(*) from private.enl_policy_editions_pdf d
    where d.edition=${e.id} and d.president_signed_at is not null and d.president_proof->>'id'=president_id
      and d.president_proof->>'hash'=d.original_hash)=2))
  and exists(select 1 from public.enl_hq_users h where h.user_id=signer_id and h.active and h.name=signer_name and h.position='대표이사' and h.role='executive')
  and private.enl_talk_phone('hq:'||signer_id,signer_name,'site-hq','executive')=${r.phone} returning attempt`;
 if(!claim)return conflict();
 const vals:Record<string,string>={'성명':recipient.name,'직책':position,'적용연도':String(e.policy_year),'시행일':e.day,
  '결재단계':first?'1차 결재':'최종 결재','요청자':a.name,'서명토큰':'policy_'+e.id};
 const variables=Object.fromEntries(spec.vars.map((k:string)=>['#{'+k+'}',vals[k]]));
 let result='unknown',group=null;
 try{
  const res=await policyProvider('/messages/v4/send-many/detail',{messages:[{to:r.phone,type:'ATA',kakaoOptions:{pfId:policyEnv('PFID'),templateId:spec.id,disableSms:true,variables}}]});
  group=res.groupInfo?.groupId||null;
  if(res.failedMessageList?.length)result='failed';
  else if(group&&Array.isArray(res.failedMessageList))result='accepted';
 }catch(err:any){if(/^provider_4(00|01|03|04|22)$/.test(err.message))result='failed'}
 if(first)await sql`update private.enl_policy_editions set president_delivery=${result},president_group_id=${group}
   where id=${e.id} and president_attempt=${claim.attempt} and president_delivery='sending'`;
 else await sql`update private.enl_policy_editions set delivery=${result},group_id=${group} where id=${e.id} and attempt=${claim.attempt} and delivery='sending'`;
 return reply({ok:true,delivery:result});
}
