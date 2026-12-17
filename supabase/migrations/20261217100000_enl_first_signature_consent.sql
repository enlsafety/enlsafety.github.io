-- Existing paper evidence remains readable. Only the signed document transaction
-- can create a digital acceptance, and only for the version in its challenge.
alter table private.enl_sign_consent
 alter column scan drop not null,
 drop constraint enl_sign_consent_account_key_key,
 add column terms_text text,
 add column first_receipt text unique references private.enl_pk_receipts(id),
 add constraint enl_consent_format check (
  (scan is not null and terms_text is null and first_receipt is null) or
  (scan is null and terms_text is not null and first_receipt is not null
   and fingerprint=encode(sha256(convert_to(terms_text,'UTF8')),'hex'))),
 add unique(account_key,person,version,fingerprint);

create or replace function private.enl_sign_terms() returns jsonb
 language sql stable set search_path='' as $fn$
 select jsonb_build_object('version','ENL-ES-02 v1','text',body,
   'digest',encode(sha256(convert_to(body,'UTF8')),'hex'))
 from (values ($terms$이앤엘은 TBM, 안전보건교육, 위험성평가, 종사자 의견청취와 사고보고·결재에 전자서명을 사용합니다.

본인은 매번 문서 내용을 확인하고 패스키로 직접 서명하며, 이를 본인의 서명으로 사용하는 데 동의합니다.

회사는 서명 사실을 확인하기 위해 동의 내용과 시각, 서명자, 서명 시각, 해당 문서 및 인증 검증 기록을 보관합니다.$terms$)) as terms(body)
$fn$;
revoke all on function private.enl_sign_terms() from public,anon,authenticated;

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
  select payload::jsonb::text into source_text from public.enl_incident_active where incident_id=details->>'id';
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
