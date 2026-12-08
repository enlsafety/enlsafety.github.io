alter table enl_solo_test.receipts add column decision_fields jsonb not null default '{}';
create index signature_requests_case on enl_solo_test.requests(incident_id,recipient,phase,round,issued_at desc);
