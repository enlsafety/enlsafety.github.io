-- Handwriting is optional for the existing authenticated submit/approve actions.
-- Keep the original submission separately from the president's later decision.
alter table private.enl_risk_rules add column author_proof jsonb;
