-- No backfill: only a safety manager's confirmed approval opens a paid round.
create table private.enl_talk_contacts(
 user_id text primary key,person text not null,email text not null,phone text not null check(phone ~ '^010[0-9]{8}$'),
 updated_at timestamptz not null default now(),updated_by text not null
);
create table private.enl_talk_jobs(
 id uuid primary key default gen_random_uuid(),cycle uuid not null,incident text not null,
 stage text not null check(stage in ('author','chief','both','safety','executive','president')),
 actor_key text not null,recipient text not null,phone_hash text not null,
 token uuid unique not null default gen_random_uuid(),state text not null default 'waiting'
 check(state in ('waiting','queued','sending','accepted','failed','unknown','invalid','blocked','cancelled')),
 queued_at timestamptz,attempted_at timestamptz,group_id text,unique(cycle,actor_key)
);
create index enl_talk_queue on private.enl_talk_jobs(state,queued_at) where state in ('queued','sending');
create index enl_talk_incident on private.enl_talk_jobs(incident,cycle);
alter table private.enl_talk_contacts enable row level security;
alter table private.enl_talk_jobs enable row level security;
revoke all on private.enl_talk_jobs,private.enl_talk_contacts from public,anon,authenticated;

create function private.enl_talk_phone(k text,person_name text,site text,duty text) returns text
 language sql stable set search_path='' as $$
 select regexp_replace(coalesce(p.phone,''),'[^0-9]','','g') from public.enl_site_personnel p
 where p.site_id=site and p.active and p.access_role='field' and 'site:'||p.personnel_id::text=k and p.name=person_name
 and ((duty='author' and p.job_title='서무') or (duty in ('chief','both') and p.job_title='현장소장'))
 and coalesce(to_jsonb(p)->>'source','')<>'role-demonstration'
 union all
 select c.phone from public.enl_hq_users h join private.enl_talk_contacts c on c.user_id=h.user_id
 where h.active and 'hq:'||h.user_id=k and c.person=h.name and h.name=person_name and c.email=lower(trim(h.email))
 and coalesce(to_jsonb(h)->>'source','')<>'role-demonstration' and
 ((h.role='safety' and duty='safety') or (h.role='executive' and duty in ('president','executive')
 and (regexp_replace(h.position,'[[:space:]]','','g')='사장')=(duty='president')))
$$;

alter function private.enl_closing_step(jsonb,text) rename to enl_closing_requirements;
create function private.enl_closing_step(doc jsonb,actor_key text) returns jsonb
 language plpgsql stable set search_path='' as $$
declare
 base jsonb:=private.enl_closing_requirements(doc,actor_key);
 req jsonb:=doc#>'{officialRecord,signRequest}'; marks jsonb:=coalesce(doc#>'{officialRecord,siteSigns}','[]');
 duty text; sub boolean; allowed boolean:=false;
begin
 if base is null then return null; end if;
 if req is null or (req->>'version')::int+jsonb_array_length(marks) is distinct from (doc->>'_syncVersion')::int
   or not exists(select 1 from private.enl_talk_jobs where cycle::text=req->>'cycle' and incident=doc->>'id') then
   return base||jsonb_build_object('stage','start','canSign',false,'waiting',true);
 end if;
 sub:=req->>'author'=req->>'chief';
 if actor_key=req->>'author' and not marks @> '[{"stage":"author"}]' then duty:='author';
 elsif actor_key=req->>'chief' and not marks @> '[{"stage":"chief"}]' then duty:='chief';
 elsif actor_key=req->>'safety' and not marks @> '[{"stage":"safety"}]' then duty:='safety'; end if;
 if duty is not null then
  select exists(select 1 from private.enl_talk_jobs j where j.cycle::text=req->>'cycle' and j.incident=doc->>'id'
    and j.actor_key=$2 and (j.stage=duty or j.stage='both' and duty in ('author','chief'))
    and private.enl_talk_phone(j.actor_key,j.recipient,doc->>'siteId',j.stage) is not null) into allowed;
 end if;
 return jsonb_build_object('stage',coalesce(duty,'waiting'),'canSign',allowed and (base->>'ready')::boolean and (base->>'hasChief')::boolean,
  'ready',base->'ready','hasChief',base->'hasChief','substitute',sub,'cycle',req->>'cycle');
end $$;

create function private.enl_talk_current(d jsonb,j private.enl_talk_jobs) returns boolean
language plpgsql stable set search_path='' as $$
declare a jsonb:=d->'executiveApproval';
begin
 if d#>>'{officialRecord,signRequest,cycle}' is distinct from j.cycle::text or d->>'id' is distinct from j.incident
  or d->>'status' is distinct from 'approved' or d#>>'{bulkInvalidation,active}'='true' then return false; end if;
 if j.stage in ('president','executive') then
  return coalesce(d#>>'{corrective,status}'='approved' and a->>'state'='pending'
    and jsonb_array_length(d#>'{officialRecord,siteSigns}')=3 and
    ((j.stage='president' and a->>'stage'='president') or (j.stage='executive' and a->>'stage'='parallel'))
    and exists(select 1 from jsonb_array_elements(a->'roster') u where 'hq:'||(u->>'id')=j.actor_key)
    and not exists(select 1 from jsonb_array_elements(a->'signatures') u where 'hq:'||(u->>'id')=j.actor_key),false);
 end if;
 return coalesce(private.enl_closing_step(d,j.actor_key)->>'canSign'='true',false);
end $$;

-- Other members can finish authenticating the same locked revision in parallel.
-- Only accept an earlier revision already witnessed by this cycle's signed receipts.
create function private.enl_talk_document(d jsonb,v text) returns jsonb language plpgsql stable set search_path='' as $$
declare old_doc jsonb; cycle_key text:=d#>>'{officialRecord,signRequest,cycle}';
begin
 if d->>'_syncVersion'=v then return d; end if;
 if cycle_key is null or d->>'status'<>'approved' or v !~ '^[0-9]{1,9}$' or v::int >= (d->>'_syncVersion')::int then return null; end if;
 select signed_source::jsonb into old_doc from private.enl_pk_receipts r join private.enl_talk_jobs j
  on j.actor_key=r.account_key and j.cycle::text=cycle_key and j.incident=d->>'id'
  where r.consumed_at is not null and r.binding->>'id'=d->>'id' and r.binding->>'version'=v
   and r.binding->>'type' in ('executive','closing') and r.signed_source::jsonb#>>'{officialRecord,signRequest,cycle}'=cycle_key limit 1;
 if old_doc is null or old_doc#>>'{corrective,status}' is distinct from d#>>'{corrective,status}'
  or old_doc#>>'{executiveApproval,round}' is distinct from d#>>'{executiveApproval,round}'
  or old_doc#>>'{executiveApproval,stage}' is distinct from d#>>'{executiveApproval,stage}'
  or (old_doc - array['officialRecord','executiveApproval','_syncVersion','_syncMutationId','_syncBaseVersion','updatedAt','lastModifiedAt','lastModifiedBy','lastModifiedRole','lastModifiedPosition'])
   is distinct from (d - array['officialRecord','executiveApproval','_syncVersion','_syncMutationId','_syncBaseVersion','updatedAt','lastModifiedAt','lastModifiedBy','lastModifiedRole','lastModifiedPosition'])
  then return null; end if;
 return old_doc;
end $$;
create index enl_talk_proof_revision on private.enl_pk_receipts ((binding->>'id'),(binding->>'version')) where consumed_at is not null;
revoke all on function private.enl_closing_step(jsonb,text),private.enl_talk_current(jsonb,private.enl_talk_jobs),
 private.enl_talk_document(jsonb,text),private.enl_talk_phone(text,text,text,text) from public,anon,authenticated;

create or replace function private.enl_pk_consume(k text,session_digest text,ticket text,details jsonb)
returns text language plpgsql set search_path='' as $$
declare c text; consent uuid; source_text text; signer_name text;
 terms jsonb:=private.enl_sign_terms(); proof jsonb; choices jsonb; signed_at timestamptz;
begin
 select id into c from private.enl_passkeys where account_key=k and revoked_at is null for update;
 if c is null then return 'deny'; end if;
 if details->>'type'='worker' and k like 'worker:%' then
  select jsonb_build_object('id',id,'site',site_id,'category',category,'title',title,'content',content,'author',author_name,'created',created_at)::text
  into source_text from private.enl_signature_requests where id::text=details->>'id' and digest=details->>'digest';
 elsif (details->>'type'='executive' and k like 'hq:%') or details->>'type'='closing' then
  select private.enl_talk_document(payload::jsonb,details->>'version')::text into source_text from public.enl_incident_active where incident_id=details->>'id';
  if details->>'type'='closing' and (private.enl_closing_step(source_text::jsonb,k) is distinct from details->'path'
     or (details#>>'{path,canSign}') is distinct from 'true' or (source_text::jsonb->>'_syncVersion') is distinct from details->>'version') then return 'deny'; end if;
  if encode(sha256(convert_to(source_text,'UTF8')),'hex') is distinct from details->>'digest' then return 'deny'; end if;
 else return 'deny'; end if;
 if source_text is null then return 'deny'; end if;
 select (evidence->>'payload')::jsonb,verified_at into proof,signed_at
 from private.enl_pk_receipts where id=ticket and cred=c and account_key=k
 and session_hash=session_digest and binding=details and evidence->'userVerified'='true'::jsonb
 and consumed_at is null and verified_at>clock_timestamp()-interval '90 seconds'
 and exists(select 1 from private.enl_device_sessions s where s.token_hash=session_digest and s.account_key=k and s.expires_at>clock_timestamp())
 for update;
 if proof is null or proof->>1 is distinct from k or proof->>2 is distinct from c or proof->3 is distinct from details then return 'deny'; end if;
 choices:=proof->4;
 signer_name:=nullif(btrim(choices->>'person'),'');
 if signer_name is null or nullif(btrim(choices->>'affiliation'),'') is null
   or choices->>'version' is distinct from terms->>'version'
   or choices->>'digest' is distinct from terms->>'digest'
   or (details->>'type'='worker' and details->>'name' is distinct from signer_name) then return 'deny'; end if;
 select id into consent from private.enl_sign_consent where account_key=k and person=signer_name
  and version=terms->>'version' and fingerprint=terms->>'digest' and terms_text=terms->>'text';
 if consent is null then
  if choices->'accepted' is distinct from 'true'::jsonb then return 'deny'; end if;
  insert into private.enl_sign_consent(account_key,person,affiliation,version,signed_on,fingerprint,collector,collector_name,terms_text,first_receipt,received_at)
   values(k,signer_name,choices->>'affiliation',terms->>'version',(signed_at at time zone 'Asia/Seoul')::date,
    terms->>'digest',k,signer_name,terms->>'text',ticket,signed_at) returning id into consent;
 elsif choices->>'consentId' is distinct from consent::text and choices->'accepted' is distinct from 'true'::jsonb then
  return 'deny';
 end if;
 update private.enl_pk_receipts set consumed_at=clock_timestamp(),signed_source=source_text,signer=signer_name,consent_id=consent where id=ticket;
 return ticket;
end $$;
