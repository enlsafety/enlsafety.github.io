-- Safety notices are separate from public posts, signatures and course completions.
create table private.enl_safety_briefs (
 id uuid primary key, author text not null, author_name text not null,
 kind text not null check(kind in ('video','ppe','safety')),
 title text not null check(length(title) between 1 and 60),
 body text not null check(length(body) between 1 and 4000),
 media text check(media in ('mp4','pdf','jpg','png')),
 created_at timestamptz not null default now()
);
create table private.enl_safety_brief_targets (
 brief_id uuid not null references private.enl_safety_briefs(id),
 account_key text not null, recipient text not null, affiliation text not null,
 state text not null check(state in ('sending','accepted','failed','unknown')),
 group_id text, opened_at timestamptz,
 primary key(brief_id,account_key)
);
create index enl_safety_inbox on private.enl_safety_brief_targets(account_key,opened_at);
create index enl_safety_outbox on private.enl_safety_briefs(created_at desc);
alter table private.enl_safety_briefs enable row level security;
alter table private.enl_safety_brief_targets enable row level security;
revoke all on private.enl_safety_briefs,private.enl_safety_brief_targets from public,anon,authenticated;
-- Account keys match the device session namespace, including HQ workers.
create view private.enl_safety_directory with (security_invoker=true) as
 select case when u.role='hq_worker' then 'worker:hq:' else 'hq:' end||u.user_id as account_key,
 u.name,coalesce(nullif(u.department,''),'본사') as affiliation,u.position as job,
 case when u.role='final' then 'manager' else u.role end as role,
 regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') as phone
 from public.enl_hq_users u left join private.enl_talk_contacts c
 on c.user_id=u.user_id and c.person=u.name and c.email=lower(trim(u.email))
 where u.active and u.role in ('executive','manager','final','safety','hq_worker') and u.source is distinct from 'role-demonstration'
 union all
 select (case when p.access_role='worker' then 'worker:' else 'site:' end)||p.personnel_id::text,
 p.name,s.site_name,p.job_title,p.access_role,regexp_replace(coalesce(p.phone,''),'[^0-9]','','g')
 from public.enl_site_personnel p join public.enl_site_master s on s.site_id=p.site_id and s.active
 where p.active and p.access_role in ('field','worker') and p.source is distinct from 'role-demonstration';
revoke all on private.enl_safety_directory from public,anon,authenticated;
