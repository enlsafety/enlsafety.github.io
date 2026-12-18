-- Keep all existing push events and sign jobs. The incident email bridge only forwards emergencies.
create or replace function public.enl_email_from_push_trigger()
returns trigger
language plpgsql
set search_path=''
as $function$
begin
  if new.kind='urgent_incident' and coalesce(new.incident_id,'')<>'' then
    insert into public.enl_email_events(source_push_event_id,event_key,incident_id,site_id,user_id,kind)
    values(new.id,'email:'||new.event_key,new.incident_id,new.site_id,new.user_id,new.kind)
    on conflict (source_push_event_id) where kind <> 'executive_approval_test_copy' do nothing;
  end if;
  return new;
end;
$function$;

update public.enl_push_config set approval_email_test_copy_enabled=false
where id=1 and approval_email_test_copy_enabled is true;
