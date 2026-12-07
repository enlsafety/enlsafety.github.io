alter table enl_signature_pilot.receipts add column decision_fields jsonb not null default '{}';
create index signature_requests_case on enl_signature_pilot.requests(incident_id,recipient,phase,round,issued_at desc);
