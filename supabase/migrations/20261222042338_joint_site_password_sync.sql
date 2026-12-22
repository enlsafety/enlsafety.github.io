-- Linked field logins share a credential, never permissions, sessions or approvals.
-- The source write has already passed the existing self-change or safety reset check.
create function private.enl_sync_joint_password() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  self_change boolean;
  editor_name text;
  peer record;
begin
  if pg_trigger_depth() <> 1 or new.pin_hash is null or new.pin_hash !~ '^[0-9a-fA-F]{64}$'
      or nullif(btrim(new.name),'') is null or nullif(btrim(new.email),'') is null
      or not exists (select from private.enl_joint_site_email_members
                     where account_key='site:'||new.personnel_id::text)
  then return null; end if;

  self_change := new.updated_by_role='field' and new.updated_by_id=new.personnel_id::text;
  if self_change then
    editor_name := new.name;
  elsif new.updated_by_role='safety' then
    select name into editor_name from public.enl_hq_users
      where user_id::text=new.updated_by_id and role='safety' and active for share;
    if not found then return null; end if;
  else
    return null;
  end if;

  -- Same eligibility as joint_sites. Lock the relationship and affected rows
  -- until commit. A concurrent reset must fail atomically, never split the group.
  for peer in
    select p.personnel_id, other.account_key
    from private.enl_joint_site_email_members mine
    join private.enl_account_email_owners o on o.address=mine.address and o.account_key='joint:'||mine.address
    join public.enl_site_master home on home.site_id=new.site_id and home.active
    join private.enl_joint_site_email_members other on other.address=mine.address and other.account_key<>mine.account_key
    join public.enl_site_personnel p on other.account_key='site:'||p.personnel_id::text
    join public.enl_site_master dest on dest.site_id=p.site_id and dest.active
    where mine.account_key='site:'||new.personnel_id::text and mine.address=lower(btrim(new.email))
      and p.site_id<>new.site_id and p.active and p.access_role='field' and lower(btrim(p.email))=mine.address
      and regexp_replace(lower(p.name),'[[:space:]]','','g')=regexp_replace(lower(new.name),'[[:space:]]','','g')
    order by p.personnel_id
    for share of mine,o,other,home,dest
    for update of p nowait
  loop
    update public.enl_site_personnel
      set pin_hash=new.pin_hash,updated_at=now(),updated_by_id=new.updated_by_id,
          updated_by_name=editor_name,updated_by_role=new.updated_by_role,updated_by_position=new.updated_by_position
      where personnel_id=peer.personnel_id and pin_hash is distinct from new.pin_hash;
    -- Normal password triggers revoke invalid sessions and passkeys. Their
    -- row-local self check sees another site ID, so carry the real policy over.
    update private.enl_password_schedule
      set initial=not self_change,changed_at=now(),next_prompt=now()+interval '1 year',reminder_after=null
      where account_key=peer.account_key;
    update private.enl_password_schedule set reminder_after=null
      where account_key='site:'||new.personnel_id::text and reminder_after is not null;
  end loop;
  return null;
end $$;
revoke all on function private.enl_sync_joint_password() from public,anon,authenticated;
create trigger enl_sync_joint_password after update of pin_hash on public.enl_site_personnel
for each row when (
  old.pin_hash is distinct from new.pin_hash and old.active and new.active
  and old.access_role='field' and new.access_role='field'
  and old.personnel_id=new.personnel_id and old.site_id=new.site_id
  and old.name=new.name and lower(btrim(old.email))=lower(btrim(new.email))
) execute function private.enl_sync_joint_password();

-- Once only: resolve a two-site pair when the verified source also supplies
-- joint-site email verification and its personal change follows a safety reset.
-- Never choose between two personal passwords, or roll a newer reset back.
do $$
declare pair record;
begin
  for pair in
    select a.personnel_id as source_id,b.personnel_id as dest_id,a.name,a.job_title,
           sa.changed_at,sa.next_prompt
    from private.enl_joint_site_email_members x
    join private.enl_account_email_owners o on o.address=x.address and o.account_key='joint:'||x.address
    join private.enl_joint_site_email_members y on y.address=x.address and x.account_key<>y.account_key
    join public.enl_site_personnel a on x.account_key='site:'||a.personnel_id::text
    join public.enl_site_personnel b on y.account_key='site:'||b.personnel_id::text
    join public.enl_site_master ma on ma.site_id=a.site_id and ma.active
    join public.enl_site_master mb on mb.site_id=b.site_id and mb.active
    join private.enl_password_schedule sa on sa.account_key=x.account_key and sa.verified_email=x.address
    join private.enl_password_schedule sb on sb.account_key=y.account_key and (sb.verified_email is null or sb.verified_email=y.address)
    where a.active and b.active and a.access_role='field' and b.access_role='field' and a.site_id<>b.site_id
      and lower(btrim(a.email))=x.address and lower(btrim(b.email))=x.address and a.name=b.name and btrim(a.name)<>''
      and a.updated_by_id=a.personnel_id::text and a.updated_by_role='field' and b.updated_by_role='safety'
      and not sa.initial and sb.initial and sa.changed_at>coalesce(sb.changed_at,b.updated_at) and sa.changed_at>b.updated_at
      and a.pin_hash ~ '^[0-9a-fA-F]{64}$' and a.pin_hash is distinct from b.pin_hash
      and (select count(*) from private.enl_joint_site_email_members m where m.address=x.address)=2
    for update of a,b,sa,sb
  loop
    update public.enl_site_personnel b set pin_hash=a.pin_hash,updated_at=now(),
      updated_by_id=pair.source_id::text,updated_by_name=pair.name,updated_by_role='field',updated_by_position=pair.job_title
      from public.enl_site_personnel a where a.personnel_id=pair.source_id and b.personnel_id=pair.dest_id;
    update private.enl_password_schedule set initial=false,changed_at=pair.changed_at,
      next_prompt=pair.next_prompt,reminder_after=null where account_key='site:'||pair.dest_id::text;
  end loop;
end $$;
