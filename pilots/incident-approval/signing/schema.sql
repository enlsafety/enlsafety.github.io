create schema enl_solo_test;
revoke all on schema enl_solo_test from public, anon, authenticated;
create table enl_solo_test.members (
  account_id text primary key, cohort text not null
);
create table enl_solo_test.cases (
  id text primary key, site_id text not null, cohort text not null, author_id text not null,
  draft jsonb not null, created_at timestamptz not null default now()
);
create table enl_solo_test.requests (
  id uuid primary key default gen_random_uuid(), incident_id text not null references enl_solo_test.cases(id),
  recipient text not null, phase text not null check (phase in ('author','review','corrective','executive')),
  round integer not null, digest text not null, snapshot jsonb not null, expires_at timestamptz not null,
  issued_at timestamptz not null default now(), issued_by text not null
);
create table enl_solo_test.receipts (
  request_id uuid primary key references enl_solo_test.requests(id), actor_id text not null, actor_name text not null,
  actor_role text not null, decision text not null, reason text not null, strokes jsonb not null,
  stroke_hash text not null unique, consent text not null, signed_at timestamptz not null default clock_timestamp(),
  document_hash text not null, resulting_version bigint not null
);
create table enl_solo_test.enl_incident_shared (
  incident_id text primary key references enl_solo_test.cases(id), site_id text not null, payload jsonb not null,
  created_at timestamptz not null, updated_at timestamptz not null
);
create view enl_solo_test.enl_incident_active as select * from enl_solo_test.enl_incident_shared;
create table enl_solo_test.enl_incident_audit (
 id uuid primary key default gen_random_uuid(), incident_id text not null, site_id text,
 action text not null, editor_id text, editor_name text, editor_role text, editor_position text,
 changed_at timestamptz not null, before_payload jsonb, after_payload jsonb
);
create table enl_solo_test.enl_document_counters(year integer primary key,last_number integer not null);
create table enl_solo_test.enl_final_documents(incident_id text primary key,document_number text unique,payload jsonb not null,created_at timestamptz not null);
create table enl_solo_test.accounts (
   id text primary key, name text unique not null, role text not null, position text not null, site_id text not null,
   salt uuid not null default gen_random_uuid(), pin_digest text not null default '', invite uuid not null unique default gen_random_uuid()
  );
  create view enl_solo_test.enl_hq_users as select id user_id,name,role,position,true active from enl_solo_test.accounts where site_id='';
  create view enl_solo_test.enl_site_personnel as select id personnel_id,site_id,name,position job_title,role access_role,true active from enl_solo_test.accounts where site_id<>'';
  create table enl_solo_test.enl_site_master(site_id text primary key,site_name text not null,active boolean not null,start_date date not null);
create function enl_solo_test.version_incident() returns trigger language plpgsql as $$
declare previous bigint := case when tg_op='UPDATE' then (old.payload->>'_syncVersion')::bigint else 0 end;
begin
  if coalesce((new.payload->>'_syncBaseVersion')::bigint,0)<>previous then raise exception 'incident_version_changed'; end if;
  new.payload:=jsonb_set(new.payload,'{_syncVersion}',to_jsonb(previous+1));
  return new;
end $$;
create trigger version_incident before insert or update on enl_solo_test.enl_incident_shared for each row execute function enl_solo_test.version_incident();
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname='enl_solo_test' loop
    execute format('alter table enl_solo_test.%I enable row level security',t.tablename);
  end loop;
end $$;
revoke all on all tables in schema enl_solo_test from public,anon,authenticated;
revoke all on all functions in schema enl_solo_test from public,anon,authenticated;
