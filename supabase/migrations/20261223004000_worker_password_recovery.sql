-- Separate from login verification. A login code cannot authorize a password reset.
create table private.enl_password_recovery(
 account_key text primary key, binding text not null, salt text not null, digest text not null,
 sent_at timestamptz not null, window_start timestamptz not null,
 sends int not null, failures int not null, expires_at timestamptz not null
);
alter table private.enl_password_recovery enable row level security;
revoke all on private.enl_password_recovery from public,anon,authenticated;

-- Applies to every worker signing path, including previously issued passkey receipts.
create function private.enl_require_changed_worker_password() returns trigger
language plpgsql set search_path='' as $$
declare k text:=case when left(new.worker_id,3)='hq:' then new.worker_id else 'site:'||new.worker_id end;
begin
 if not exists (select 1 from private.enl_password_schedule where account_key=k and initial=false for share) then
  raise exception 'password_change_required';
 end if;
 return new;
end $$;
revoke all on function private.enl_require_changed_worker_password() from public,anon,authenticated;
create trigger enl_worker_password_before_sign before update of signed_at on private.enl_signature_recipients
 for each row when (old.signed_at is null and new.signed_at is not null)
 execute function private.enl_require_changed_worker_password();
