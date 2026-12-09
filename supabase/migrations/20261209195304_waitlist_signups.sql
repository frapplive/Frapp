-- `waitlist_signups`: the marketing site's chapter waitlist (#7520).
--
-- frapp.live asks a chapter for one email address, then, on the page that
-- says it is on the list, for its school and organization, both optional.
-- The first 25 rows by `created_at` are the founding chapters, whose first
-- semester is free; nothing here computes that, the order is enough.
--
-- `site_version` is the version of the site the sign-up came from, the same
-- stamp the site's page views carry, so two versions of the site can be
-- compared by how many chapters each one signed up.
--
-- `edit_token_hash` is the SHA-256 of the token the first join answered,
-- which lets that visitor set the school and organization without an
-- account; it never changes. Joining again with an address already on the
-- list (anyone can type an address) answers a token whose hash goes in
-- `rejoin_token_hash`, replaced on each rejoin, and that token can only fill
-- a detail still empty, never change one. Only hashes are stored.
--
-- RLS on with no policies: only the API, as the service role, reads or
-- writes it.

create table if not exists public.waitlist_signups (
  id uuid primary key default gen_random_uuid(),
  email text not null, -- lower-cased by the API before it is written
  school text,
  organization text,
  site_version text not null,
  edit_token_hash text not null,
  rejoin_token_hash text,
  confirmation_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint waitlist_signups_email_key unique (email),
  constraint waitlist_signups_email_shape check (
    char_length(email) between 3 and 254
    and email = btrim(email)
    and position('@' in email) > 1
  ),
  constraint waitlist_signups_school_len
    check (school is null or char_length(btrim(school)) between 1 and 120),
  constraint waitlist_signups_organization_len
    check (organization is null or char_length(btrim(organization)) between 1 and 120),
  constraint waitlist_signups_site_version_len
    check (char_length(site_version) between 1 and 40),
  constraint waitlist_signups_edit_token_hash_shape
    check (edit_token_hash ~ '^[0-9a-f]{64}$'),
  constraint waitlist_signups_rejoin_token_hash_shape
    check (rejoin_token_hash is null or rejoin_token_hash ~ '^[0-9a-f]{64}$')
);

create unique index if not exists waitlist_signups_edit_token_hash_key
  on public.waitlist_signups (edit_token_hash);
create unique index if not exists waitlist_signups_rejoin_token_hash_key
  on public.waitlist_signups (rejoin_token_hash) where rejoin_token_hash is not null;
create index if not exists idx_waitlist_signups_created_at
  on public.waitlist_signups (created_at);

alter table public.waitlist_signups enable row level security;

comment on table public.waitlist_signups is
  'The marketing site''s chapter waitlist (#7520): one row per address, with the optional school and organization added after joining, and the site version it came from. The first 25 by created_at are the founding chapters. API only (RLS on, no policies).';
