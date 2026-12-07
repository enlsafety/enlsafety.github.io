-- Isolated incident records on enl-incident-staging. No delivery triggers.
do $$ begin
  if to_regnamespace('enl_final_qa_20261013') is null then raise exception 'staging fixture required'; end if;
end $$;
create schema enl_signature_pilot;
revoke all on schema enl_signature_pilot from public, anon, authenticated;
create table enl_signature_pilot.members (
  account_id text primary key, cohort text not null
);
create table enl_signature_pilot.cases (
  id text primary key, site_id text not null, cohort text not null, author_id text not null,
  draft jsonb not null, created_at timestamptz not null default now()
);
create table enl_signature_pilot.requests (
  id uuid primary key default gen_random_uuid(), incident_id text not null references enl_signature_pilot.cases(id),
  recipient text not null, phase text not null check (phase in ('author','review','corrective','executive')),
  round integer not null, digest text not null, snapshot jsonb not null, expires_at timestamptz not null,
  issued_at timestamptz not null default now(), issued_by text not null
);
create table enl_signature_pilot.receipts (
  request_id uuid primary key references enl_signature_pilot.requests(id), actor_id text not null, actor_name text not null,
  actor_role text not null, decision text not null, reason text not null, strokes jsonb not null,
  stroke_hash text not null unique, consent text not null, signed_at timestamptz not null default clock_timestamp(),
  document_hash text not null, resulting_version bigint not null
);
create table enl_signature_pilot.enl_incident_shared (
  incident_id text primary key references enl_signature_pilot.cases(id), site_id text not null, payload jsonb not null,
  created_at timestamptz not null, updated_at timestamptz not null
);
create view enl_signature_pilot.enl_incident_active as select * from enl_signature_pilot.enl_incident_shared;
create table enl_signature_pilot.enl_incident_audit
  (like enl_final_qa_20261013.enl_incident_audit including defaults);
create table enl_signature_pilot.enl_document_counters(year integer primary key,last_number integer not null);
create table enl_signature_pilot.enl_final_documents(incident_id text primary key,document_number text unique,payload jsonb not null,created_at timestamptz not null);
create view enl_signature_pilot.enl_hq_users as
  select h.* from public.enl_hq_users h join enl_signature_pilot.members m on m.account_id=h.user_id
  where m.cohort=current_setting('enl.signature_cohort',true);
create view enl_signature_pilot.enl_site_personnel as
  select p.* from public.enl_site_personnel p join enl_signature_pilot.members m on m.account_id=p.personnel_id::text
  where m.cohort=current_setting('enl.signature_cohort',true);
create view enl_signature_pilot.enl_site_master as select * from public.enl_site_master;
create function enl_signature_pilot.version_incident() returns trigger language plpgsql as $$
declare previous bigint := case when tg_op='UPDATE' then (old.payload->>'_syncVersion')::bigint else 0 end;
begin
  if coalesce((new.payload->>'_syncBaseVersion')::bigint,0)<>previous then raise exception 'incident_version_changed'; end if;
  new.payload:=jsonb_set(new.payload,'{_syncVersion}',to_jsonb(previous+1));
  return new;
end $$;
create trigger version_incident before insert or update on enl_signature_pilot.enl_incident_shared for each row execute function enl_signature_pilot.version_incident();
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname='enl_signature_pilot' loop
    execute format('alter table enl_signature_pilot.%I enable row level security',t.tablename);
  end loop;
end $$;
revoke all on all tables in schema enl_signature_pilot from public,anon,authenticated;
revoke all on all functions in schema enl_signature_pilot from public,anon,authenticated;
