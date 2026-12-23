-- Existing inbox items retain their original label, content and attachment.
alter table private.enl_safety_briefs add column distribution jsonb;
