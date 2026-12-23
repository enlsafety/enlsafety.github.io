-- Keep incident signers separate from the executive visibility role.
alter table public.enl_hq_users drop constraint enl_hq_users_role_check;
alter table public.enl_hq_users add constraint enl_hq_users_role_check
 check (role in ('safety','manager','executive','final','hq_worker'));

create or replace function private.enl_hq_worker_state() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op<>'INSERT' then
   if tg_op='DELETE' or old.role is distinct from new.role or old.active is distinct from new.active
      or old.email is distinct from new.email then
     delete from private.enl_login_devices where account_key='worker:hq:'||old.user_id;
   elsif old.password_hash is distinct from new.password_hash then
     delete from private.enl_device_sessions where account_key='worker:hq:'||old.user_id;
   end if;
 end if;
 if tg_op<>'DELETE' and new.role='executive' and (tg_op='INSERT' or old.role is distinct from new.role) then
   insert into private.enl_incident_approval_exclusions(user_id,reason)
    values(new.user_id,'경영진 권한과 별도로 사고보고 결재선을 유지합니다.') on conflict(user_id) do nothing;
 end if;
 return null;
end $$;
revoke all on function private.enl_hq_worker_state() from public,anon,authenticated;
create trigger enl_hq_worker_state after insert or update or delete on public.enl_hq_users
 for each row execute function private.enl_hq_worker_state();

CREATE OR REPLACE FUNCTION public.enl_notify_first_incident_view()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_name text; v_role text; v_site text; v_count integer;
begin
  if new.document_type not in ('incident_report','corrective_action','final_pdf') then return new; end if;
  select name,role
    into v_name,v_role from public.enl_hq_users
    where user_id=new.viewer_id and active=true;
  if v_role is distinct from 'executive' then return new; end if;
  select site_id into v_site from public.enl_incident_shared
    where incident_id=new.incident_id
      and payload->>'status' in ('reported','supplement','supplement_submitted','approved','closed','rejected')
      and not coalesce(payload->'bulkInvalidation'->>'active'='true',false);
  if not found then return new; end if;
  if exists(select 1 from public.enl_document_views
    where incident_id=new.incident_id and viewer_id=new.viewer_id and id<>new.id) then return new; end if;

  insert into public.enl_push_events(event_key,incident_id,site_id,user_id,kind,title,body,data)
  select 'view:'||new.incident_id||':incident_report:'||new.viewer_id||':'||u.user_id,
    new.incident_id,v_site,u.user_id,'management_view_report',
    '[사고 최초 조회] '||coalesce(v_name,'본사 사용자'),
    coalesce(v_name,'본사 사용자')||' (경영진)님이 사고보고를 최초 조회했습니다.',
    pg_catalog.jsonb_build_object('view','incident','viewerId',new.viewer_id,'viewerName',v_name,'viewerRole',v_role,'documentType',new.document_type)
  from public.enl_hq_users u where u.active=true and u.role='safety'
  on conflict(event_key) do nothing;
  get diagnostics v_count = row_count;
  if v_count>0 then
    -- pg_net sends after commit. A queueing failure must not lose the view/event;
    -- the scheduled retry below picks up any still-pending view notification.
    begin
      perform public.enl_dispatch_pending_management_views();
    exception when others then
      raise warning 'Management view push queued; dispatch will retry (SQLSTATE %)',sqlstate;
    end;
  end if;
  return new;
end;
$function$;
