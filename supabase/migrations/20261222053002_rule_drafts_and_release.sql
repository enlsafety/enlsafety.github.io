-- A president's signature is not publication. Only 'approve' is live to sites.
alter table private.enl_risk_rules
 drop constraint enl_risk_rules_decision_check,
 add constraint enl_risk_rules_decision_check check(decision in ('approve','return','awaiting_release')),
 add column released_at timestamptz, add column released_by text, add column released_by_id text;
create table private.enl_risk_rule_drafts(
 author_id text primary key, author text not null, base_revision integer not null check(base_revision>=0),
 token uuid not null default gen_random_uuid(), saved_at timestamptz not null default now(),
 body jsonb not null, author_proof jsonb, document_hash text not null
);
alter table private.enl_risk_rule_drafts enable row level security;
revoke all on private.enl_risk_rule_drafts from public,anon,authenticated;
-- Lock the roster for the duration of a sample lookup. Never infer joint duty from a name alone.
create function private.enl_ink_members(k text, signer text) returns table(member text,member_name text)
language sql set search_path='' as $$
 select peer.account_key,b.name
 from private.enl_joint_site_email_members mine
 join private.enl_account_email_owners owner on owner.address=mine.address and owner.account_key='joint:'||mine.address
 join public.enl_site_personnel a on mine.account_key='site:'||a.personnel_id::text and lower(btrim(a.email))=mine.address
 join public.enl_site_master home on home.site_id=a.site_id and home.active
 join private.enl_joint_site_email_members peer on peer.address=mine.address
 join public.enl_site_personnel b on peer.account_key='site:'||b.personnel_id::text and lower(btrim(b.email))=mine.address
 join public.enl_site_master dest on dest.site_id=b.site_id and dest.active
 where mine.account_key=k and a.name=signer and btrim(a.name)<>'' and a.active and b.active
  and a.access_role='field' and b.access_role='field' and (a.site_id<>b.site_id or peer.account_key=k)
  and regexp_replace(lower(a.name),'[[:space:]]','','g')=regexp_replace(lower(b.name),'[[:space:]]','','g')
 order by peer.account_key for share of mine,owner,a,home,peer,b,dest
$$;
revoke all on function private.enl_ink_members(text,text) from public,anon,authenticated;
