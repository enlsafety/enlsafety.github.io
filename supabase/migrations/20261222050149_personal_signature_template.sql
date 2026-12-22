-- Optional reusable strokes only. No link to the immutable signed records.
create table private.enl_signature_templates (
 account_key text primary key,
 signer text not null,
 ink jsonb not null check (jsonb_typeof(ink)='array' and jsonb_array_length(ink) between 1 and 64 and octet_length(ink::text)<=48000),
 revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now()
);
alter table private.enl_signature_templates enable row level security;
revoke all on private.enl_signature_templates from public, anon, authenticated, service_role;
