create or replace function public.enl_executive_record_guard() returns trigger language plpgsql set search_path='' as $$
declare p jsonb:=old.payload; q jsonb:=new.payload; a jsonb:=nullif(current_setting('enl.actor',true),'')::jsonb;
        recall_note text:=nullif(current_setting('enl.recall_reason',true),'');
        safety_name text; rec jsonb; archived jsonb; ap jsonb:=p->'executiveApproval';
begin
 -- A recall command changes only the sync envelope. The database builds the
 -- business transition from the locked old row, including the original round.
 if recall_note is not null then
  if a->>'role' is distinct from 'safety' or length(btrim(recall_note)) not between 1 and 1000
     or p->>'status' is distinct from 'approved' or ap->>'state' is distinct from 'pending'
     or p#>>'{corrective,status}' is distinct from 'approved'
     or p#>>'{bulkInvalidation,active}'='true'
     or (new.incident_id,new.site_id) is distinct from (old.incident_id,old.site_id)
     or q - '_syncBaseVersion' - '_syncMutationId' is distinct from p - '_syncBaseVersion' - '_syncMutationId'
     or q->>'_syncBaseVersion' is distinct from p->>'_syncVersion'
     or q->>'_syncMutationId' is null or q->>'_syncMutationId' not like 'recall:%'
     or q->>'_syncMutationId' is not distinct from p->>'_syncMutationId' then
   raise exception 'invalid_approval_recall';
  end if;
  select name into strict safety_name from public.enl_hq_users where user_id=a->>'id' and role='safety' and active for share;
  rec:=jsonb_build_object('id',a->>'id','name',safety_name,'at',new.updated_at,'note',btrim(recall_note));
  archived:=(ap-'history')||jsonb_build_object('state','recalled','recall',rec,
      'safetyActionApproval',p#>'{officialRecord,safetyActionApproval}');
  new.payload:=(q #- '{officialRecord,safetyActionApproval}')||jsonb_build_object(
      'executiveApproval',jsonb_build_object('state','recalled','round',ap->'round','recall',rec,
          'history',coalesce(ap->'history','[]'::jsonb)||jsonb_build_array(archived)),
      'corrective',((p->'corrective')-'reviewedAt'-'reviewedBy'-'reviewedById'-'reviewNote')||jsonb_build_object('status','submitted'),
      'updatedAt',new.updated_at,'lastModifiedAt',new.updated_at,'lastModifiedBy',safety_name,'lastModifiedRole','safety');
  return new;
 end if;
 if p->>'status'='closed' and (p->'executiveApproval' is distinct from q->'executiveApproval' or p->'officialRecord'->'documentNumber' is distinct from q->'officialRecord'->'documentNumber') then raise exception 'closure_history_immutable'; end if;
 if p->'executiveApproval'->>'state'='pending' and p is distinct from q and coalesce(current_setting('enl.executive_decision',true),'')<>'1' then raise exception 'executive_review_in_progress'; end if;
 if p->'executiveApproval'->>'state'='pending' and p is distinct from q then
  if a->>'role' is distinct from 'executive' or not public.enl_executive_can_decide(p->'executiveApproval',a->>'id') then raise exception 'approval_turn_not_ready'; end if;
  if (p->'executiveApproval'->'roster',p->'executiveApproval'->'round',p->'executiveApproval'->'requestedAt',p->'executiveApproval'->'finalApproverId') is distinct from (q->'executiveApproval'->'roster',q->'executiveApproval'->'round',q->'executiveApproval'->'requestedAt',q->'executiveApproval'->'finalApproverId') then raise exception 'approval_plan_immutable'; end if;
 end if;
 if p->>'status'<>'closed' and q->>'status'='closed' and not coalesce(q->'historicalImport'->>'workflowExempt'='true',false) then
  if coalesce(current_setting('enl.executive_decision',true),'')<>'1' or a->>'role' is distinct from 'executive' or q->'executiveApproval'->>'state' is distinct from 'approved' or jsonb_array_length(q->'executiveApproval'->'roster')<1 then raise exception 'executive_approval_required'; end if;
  if public.enl_executive_final_id(p->'executiveApproval') is null or a->>'id' is distinct from public.enl_executive_final_id(p->'executiveApproval') then raise exception 'president_final_approval_required'; end if;
  if exists(select 1 from jsonb_array_elements(q->'executiveApproval'->'roster') r where not exists(select 1 from jsonb_array_elements(q->'executiveApproval'->'signatures') v where v->>'id'=r->>'id' and v->>'decision'='approve')) then raise exception 'all_executive_approvals_required'; end if;
 end if;
 return new;
end; $$;
revoke all on function public.enl_executive_record_guard() from public,anon,authenticated;


-- Retain the audit constraint's existing action set.
do $migration$
declare existing text;
begin
 select pg_get_expr(conbin,conrelid) into strict existing from pg_constraint
 where conrelid='public.enl_incident_audit'::regclass and conname='enl_incident_audit_action_check';
 alter table public.enl_incident_audit drop constraint enl_incident_audit_action_check;
 execute format('alter table public.enl_incident_audit add constraint enl_incident_audit_action_check check ((%s) or action=%L)',existing,'approval_recall');
end $migration$;

-- Returning a request is not a new field submission. Preserve every other notification.
do $migration$
declare body text:=pg_get_functiondef('public.enl_incident_push_trigger()'::regprocedure);
 before_clause text:=$old$new_action='submitted' and coalesce(newp->'executiveApproval'->>'state','')<>'rejected'$old$;
 after_clause text:=$new$new_action='submitted' and coalesce(newp->'executiveApproval'->>'state','') not in ('rejected','recalled')$new$;
begin
 if strpos(body,before_clause)=0 then raise exception 'unexpected_push_trigger_definition'; end if;
 execute replace(body,before_clause,after_clause);
end $migration$;
