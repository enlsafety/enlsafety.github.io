-- Video bytes are stored separately, behind short-lived URLs issued for visible posts.
alter table private.enl_hub_content add column alert_video uuid
  constraint enl_alert_kind check (alert_video is null or kind='alert');
create unique index enl_alert_video_once on private.enl_hub_content(alert_video) where alert_video is not null;
