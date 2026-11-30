-- Nullable for existing evidence: never invent past training methods or hours.
alter table private.enl_supervisor_certificates
  add column training_method text,
  add column training_hours numeric,
  add constraint certificate_course_details_valid check (
    (training_method is null and training_hours is null) or
    (training_method is not null and training_hours is not null and
     training_method in ('classroom','online','remote','other') and
     training_hours > 0 and training_hours <= 1000)
  );
