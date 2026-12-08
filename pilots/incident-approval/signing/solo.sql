create table enl_solo_test.campaign(
 singleton boolean primary key default true check(singleton),
 owner_id text not null,case_id text unique references enl_solo_test.cases(id) on delete set null,
 recipient text not null check(recipient ~ '^010[0-9]{8}$'), max_attempts integer not null check(max_attempts between 0 and 9),
 config jsonb not null default '{}', live boolean not null default false
);
create table enl_solo_test.invitations(
 account_id text primary key references enl_solo_test.accounts(id),state text not null default 'waiting' check(state in('waiting','ready','claimed','accepted','unconfirmed')),
 attempted_at timestamptz, group_id text
);
create table enl_solo_test.role_sessions(
 digest text primary key, account_id text not null references enl_solo_test.accounts(id), device_hash text not null,expires_at timestamptz not null
);
create table enl_solo_test.ops(digest text primary key, action text not null, expires_at timestamptz not null);
alter table enl_solo_test.ops enable row level security;
alter table enl_solo_test.campaign enable row level security;
alter table enl_solo_test.invitations enable row level security;
alter table enl_solo_test.role_sessions enable row level security;
revoke all on all tables in schema enl_solo_test from public,anon,authenticated;
alter table enl_solo_test.invitations add column opened_at timestamptz;

create table enl_solo_test.assigned_reviewers (
 case_id text not null references enl_solo_test.cases(id) on delete cascade,
 account_id text not null references enl_solo_test.accounts(id),
 hq_user_id text not null,
 primary key(case_id,account_id), unique(case_id,hq_user_id)
);
alter table enl_solo_test.assigned_reviewers enable row level security;
revoke all on enl_solo_test.assigned_reviewers from public, anon, authenticated;
