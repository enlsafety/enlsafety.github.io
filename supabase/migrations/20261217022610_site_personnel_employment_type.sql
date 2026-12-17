-- NULL means the person's employment type has not been recorded.
alter table public.enl_site_personnel
  add column employment_type text
  constraint enl_site_personnel_employment_check check (employment_type in ('상용직','일용직'));
