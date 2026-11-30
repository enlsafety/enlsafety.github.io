-- Existing records were registered in the supervisor education module.
alter table private.enl_supervisor_certificates
  add column training_kind text not null default 'supervisor'
  check (training_kind in ('supervisor','risk','other'));
