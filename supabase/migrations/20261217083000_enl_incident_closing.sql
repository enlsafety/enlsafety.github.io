-- Called only from authenticated server handlers. Versions are assigned by the optimistic sync trigger.
create or replace function private.enl_closing_step(doc jsonb, actor_key text)
returns jsonb language plpgsql stable set search_path='' as $$
declare
 site text:=doc->>'siteId'; c jsonb:=doc->'corrective'; marks jsonb:=doc#>'{officialRecord,siteSigns}';
 has_clerk boolean; has_chief boolean; ready boolean; n integer:=0; step text; permitted boolean:=false;
begin
 if (doc->>'status'='approved' and c->>'status'='submitted') is not true or
    coalesce(doc#>>'{executiveApproval,state}','') in ('pending','approved') then return null; end if;
 select coalesce(bool_or(job_title='서무'),false),coalesce(bool_or(job_title='현장소장'),false)
 into has_clerk,has_chief from public.enl_site_personnel where site_id=site and active and access_role='field';
 ready:=coalesce(length(trim(c->>'actionDetail'))>0 and length(trim(c->>'planDetail'))>0
   and c->>'actionCompletedDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and c->>'actionCompletedDate'>=c->>'actionDate'
   and c->>'actionCompletedDate'<=to_char(now() at time zone 'Asia/Seoul','YYYY-MM-DD')
   and length(trim(c->>'actionOwner'))>0 and jsonb_array_length(c->'afterPhotos')>0 and c->>'submittedAt' is not null,false);
 if jsonb_typeof(marks)='array' and marks->-1->>'version'=doc->>'_syncVersion' then n:=jsonb_array_length(marks); end if;
 step:=case n when 0 then 'author' when 1 then 'chief' when 2 then 'safety' else null end;
 if step is null then return null; end if;
 if step='safety' then
  select exists(select 1 from public.enl_hq_users where 'hq:'||user_id=actor_key and role='safety' and active) into permitted;
 else
  select exists(select 1 from public.enl_site_personnel where 'site:'||personnel_id::text=actor_key and site_id=site and active and access_role='field'
    and job_title=case when step='author' and has_clerk then '서무' else '현장소장' end) into permitted;
 end if;
 return jsonb_build_object('stage',step,'canSign',permitted and ready and has_chief,'ready',ready,'hasChief',has_chief,'substitute',not has_clerk);
end $$;
revoke all on function private.enl_closing_step(jsonb,text) from public,anon,authenticated;

create or replace function private.enl_pk_consume(k text,session_digest text,ticket text,details jsonb)
returns text language plpgsql set search_path='' as $$
declare c text; saved text; consent uuid; source_text text; signer_name text;
begin
 select id into c from private.enl_passkeys where account_key=k and revoked_at is null for share;
 if c is null then return 'deny'; end if;
 select id,person into consent,signer_name from private.enl_sign_consent where account_key=k;
 if consent is null then return 'deny'; end if;
 if details->>'type'='worker' and k like 'worker:%' then
  select jsonb_build_object('id',id,'site',site_id,'category',category,'title',title,'content',content,'author',author_name,'created',created_at)::text
  into source_text from private.enl_signature_requests where id::text=details->>'id' and digest=details->>'digest';
 elsif (details->>'type'='executive' and k like 'hq:%') or details->>'type'='closing' then
  select payload::jsonb::text into source_text from public.enl_incident_active where incident_id=details->>'id';
  if details->>'type'='closing' and (private.enl_closing_step(source_text::jsonb,k) is distinct from details->'path'
     or (details#>>'{path,canSign}') is distinct from 'true' or (source_text::jsonb->>'_syncVersion') is distinct from details->>'version') then return 'deny'; end if;
  if encode(sha256(convert_to(source_text,'UTF8')),'hex') is distinct from details->>'digest' then return 'deny'; end if;
 else return 'deny'; end if;
 if source_text is null then return 'deny'; end if;
 update private.enl_pk_receipts set consumed_at=clock_timestamp(), signed_source=source_text, signer=signer_name,consent_id=consent
 where id=ticket and cred=c and account_key=k and session_hash=session_digest and binding=details
 and consumed_at is null and verified_at>clock_timestamp()-interval '90 seconds'
 and exists(select 1 from private.enl_device_sessions s where s.token_hash=session_digest and s.account_key=k and s.expires_at>clock_timestamp())
 returning id into saved;
 return coalesce(saved,'deny');
end $$;
