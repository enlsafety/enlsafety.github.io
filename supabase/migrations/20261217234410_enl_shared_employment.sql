-- Pending workers need to retain their classification until a site is assigned.
alter table private.enl_shared_roster add column if not exists employment_type text
  check (employment_type in ('상용직','일용직'));
