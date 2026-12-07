-- Providers connected from the console (#7072, src/connections.ts).
--
-- The owner connects Sentry and PostHog from Health by pasting a key, which is
-- kept here only after a real call with it passed. The key (and Sentry's
-- optional client secret) is sealed like a start token (src/seal.ts), with a
-- key the database never holds, and bound to its provider, so a sealed value
-- moved to the other row does not open. Nothing reads this table but the
-- console's own process: no agent tool returns it. Left out of the nightly
-- backup, like start addresses: a restored console asks for the key again.
create table console.provider_keys (
  provider text primary key check (provider in ('sentry', 'posthog')),
  key_sealed bytea not null,
  -- Sentry's client secret, which checks its webhook deliveries; null when none was given.
  extra_sealed bytea,
  -- Where the key is sent: PostHog's region host. Null for Sentry, which has one.
  host text check (host is null or host in ('us.posthog.com', 'eu.posthog.com')),
  -- The key's last four characters, shown as "…a1b2" so a person can tell which key it is.
  hint text not null check (char_length(hint) <= 4),
  set_by_login text not null,
  set_at timestamptz not null,
  -- When a call with the key last passed.
  tested_at timestamptz not null
);
alter table console.provider_keys enable row level security;
revoke all on console.provider_keys from public;
