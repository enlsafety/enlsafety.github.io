-- Closed workplaces retain their records. Never create an operational account or a new report from a stale picker.
create or replace function private.enl_closed_workplace_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='enl_incident_shared' and tg_op='UPDATE' then
    if old.site_id in ('s06','s09','s27','s32') and old.payload->'siteClosure'->>'state'='archived' and
       (new.site_id is distinct from old.site_id or
        (new.payload - array['readReceipts','updatedAt','_syncVersion','_syncBaseVersion','_syncMutationId']) is distinct from
        (old.payload - array['readReceipts','updatedAt','_syncVersion','_syncBaseVersion','_syncMutationId'])) then
      raise exception 'site_closed_archive_read_only' using errcode='23514';
    end if;
    if new.site_id=old.site_id then
      if new.payload->'siteClosure' is distinct from old.payload->'siteClosure' and not exists (
        select from private.enl_preapproved_transfers t join public.enl_site_master m on m.site_id=old.site_id
        where t.incident_id=old.incident_id and not m.active and old.payload->>'status'='approved'
      ) then raise exception 'invalid_site_archive' using errcode='23514'; end if;
      return new;
    end if;
  end if;
  if new.site_id in ('s06','s09','s27','s32') and
     exists(select 1 from public.enl_site_master where site_id=new.site_id and active is false) then
    if tg_table_name='enl_site_personnel' then
      if not new.active then
        new.pin_hash:=null;
        new.push_enabled:=false;
        new.email_enabled:=false;
        return new;
      end if;
    end if;
    raise exception 'site_closed' using errcode='23514';
  end if;
  return new;
end
$$;
revoke all on function private.enl_closed_workplace_guard() from public,anon,authenticated;
create trigger z_enl_closed_site_accounts before insert or update on public.enl_site_personnel
  for each row when (new.site_id in ('s06','s09','s27','s32')) execute function private.enl_closed_workplace_guard();
create trigger z_enl_closed_site_reports before insert on public.enl_incident_shared
  for each row when (new.site_id in ('s06','s09','s27','s32')) execute function private.enl_closed_workplace_guard();
create trigger z_enl_closed_site_archive before update on public.enl_incident_shared
  for each row when ((old.site_id in ('s06','s09','s27','s32') and (old.payload ? 'siteClosure' or new.payload ? 'siteClosure')) or new.site_id is distinct from old.site_id) execute function private.enl_closed_workplace_guard();
