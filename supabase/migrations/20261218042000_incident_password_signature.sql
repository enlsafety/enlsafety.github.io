-- The job identifies an intended signer. A grant is never a device or general login session.
create table private.enl_signature_limits(account_key text primary key, failures int not null default 0,blocked_until timestamptz);
create table private.enl_signature_grants(
 digest text primary key,job uuid not null references private.enl_talk_jobs(id),scope text not null check(scope in ('change','sign')),
 stage text not null, source_version int not null,source_hash text not null,credential_tag text not null,via_link boolean not null,
 verified_at timestamptz not null default clock_timestamp(), expires timestamptz not null default(clock_timestamp()+interval '10 minutes'));
create index enl_signature_grant_expiry on private.enl_signature_grants(expires);
create table private.enl_password_receipts(
 ink_ref text primary key,job uuid not null references private.enl_talk_jobs(id),stage text not null,account_key text not null,
 signer text not null,affiliation text not null,verified_at timestamptz not null,consumed_at timestamptz not null,
 binding jsonb not null,signed_source text not null,evidence jsonb not null,fingerprint text not null,terms_text text not null,
 consent_id uuid not null,received_at timestamptz not null,unique(job,stage));
create index enl_password_receipt_doc on private.enl_password_receipts((binding->>'id'),(binding->>'version'));
create index enl_password_receipt_terms on private.enl_password_receipts(account_key,fingerprint,received_at);
alter table private.enl_signature_limits enable row level security;
alter table private.enl_signature_grants enable row level security;
alter table private.enl_password_receipts enable row level security;
revoke all on private.enl_signature_limits,private.enl_signature_grants,private.enl_password_receipts from public,anon,authenticated;
create function private.enl_password_receipt_immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'signature_evidence_read_only'; end $$;
revoke all on function private.enl_password_receipt_immutable() from public,anon,authenticated;
create trigger enl_pw_immutable before update or delete on private.enl_password_receipts
 for each row execute function private.enl_password_receipt_immutable();
-- Keep the existing same-round parallel signature checks for both kinds of receipts.
CREATE OR REPLACE FUNCTION private.enl_talk_document(d jsonb, v text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare old_doc jsonb; cycle_key text:=d#>>'{officialRecord,signRequest,cycle}';
begin
 if d->>'_syncVersion'=v then return d; end if;
 if cycle_key is null or d->>'status'<>'approved' or v !~ '^[0-9]{1,9}$' or v::int >= (d->>'_syncVersion')::int then return null; end if;
 select signed_source::jsonb into old_doc from (
   select signed_source,account_key,consumed_at,binding from private.enl_pk_receipts
   union all
   select signed_source,account_key,consumed_at,binding from private.enl_password_receipts
 ) r join private.enl_talk_jobs j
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
end $function$
;
revoke all on function private.enl_talk_document(jsonb,text) from public,anon,authenticated;
