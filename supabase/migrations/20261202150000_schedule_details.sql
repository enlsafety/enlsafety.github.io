-- Existing events and access controls are preserved.
alter table private.enl_hub_content add column if not exists event_details jsonb not null default '{}'::jsonb;
