-- Original passkey receipts and completed requests are left untouched.
alter table private.enl_signature_recipients add column if not exists signature_proof jsonb;
