-- Private paired editions. Originals are provisioned separately, never bundled in Pages.
create table private.enl_policy_editions (
  id uuid primary key default gen_random_uuid(),
  policy_year int unique not null, effective_date date not null,
  check(extract(year from effective_date)=policy_year),
  signer_name text not null, signer_id text not null,
  status text not null default 'draft' check(status in ('draft','requested','signed','published')),
  requested_at timestamptz, requested_by text, issuer text, template_id text, verified_at timestamptz,
  delivery text check(delivery in ('sending','accepted','failed','unknown')),
  attempt int not null default 0, group_id text,
  signed_at timestamptz, published_at timestamptz, published_by text,
  release_revision int unique references private.enl_policy_settings_history(revision) deferrable initially deferred,
  check(status='draft' or (verified_at is not null and requested_by is not null and requested_at is not null and template_id is not null)),
  check((status in ('signed','published'))=(signed_at is not null)),
  check((status='published')=(release_revision is not null))
);
create table private.enl_policy_editions_pdf (
  edition uuid not null references private.enl_policy_editions(id),
  kind text not null check(kind in ('policy','objectives')),
  original bytea not null check(substring(original from 1 for 5)=decode('255044462d','hex')),
  original_hash text generated always as (encode(sha256(original),'hex')) stored,
  signed_pdf bytea, proof jsonb, signed_at timestamptz,
  primary key(edition,kind),
  check((signed_pdf is null)=(proof is null) and (proof is null)=(signed_at is null)),
  check(proof is null or (proof->>'hash' is not distinct from original_hash))
);
create table private.enl_policy_poster_archive(
 revision int not null references private.enl_policy_settings_history(revision) deferrable initially deferred,
 document_kind text not null, pdf bytea not null, changed_at timestamptz not null,
 primary key(revision,document_kind)
);
alter table private.enl_policy_editions enable row level security;
alter table private.enl_policy_editions_pdf enable row level security;
alter table private.enl_policy_poster_archive enable row level security;
revoke all on private.enl_policy_editions,private.enl_policy_editions_pdf,private.enl_policy_poster_archive from public,anon,authenticated;
-- A legacy client cannot advance the year in place of publishing the signed pair.
create function private.enl_policy_edition_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from private.enl_policy_editions e where
  (e.status<>'published' and new.policy_year>=e.policy_year)
  or (e.status='published' and (new.policy_year<e.policy_year or (new.policy_year=e.policy_year and new.effective_date<>e.effective_date)))) then
   raise exception 'policy_approval_required';
 end if;
 return new;
end $$;
revoke all on function private.enl_policy_edition_guard() from public,anon,authenticated;
create trigger policy_edition_guard before update on private.enl_policy_settings
 for each row execute function private.enl_policy_edition_guard();
