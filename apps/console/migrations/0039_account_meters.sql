-- Each Claude account's last reading of its own usage meter (#7467, src/meter.ts).
--
-- The meter reader reads every account signed in to the machine's CLI every
-- few minutes and keeps one row per account, the same key starting uses
-- (src/starts.ts `accounts`). `full_until` is set while the 5-hour or weekly
-- window is near full (meter.ts SESSION_FULL, WEEKLY_FULL) and says when the
-- latest full window resets; null when the account has room. Starting reads
-- it only from a recent reading (starts.ts METER_FRESH_MINUTES), so a reader
-- that stops never holds an account back. `limits` is what the meter said,
-- for the record and for Settings to draw. This is apart from
-- console.account_limits, which still holds what an agent, a 429 or a person
-- said; the meter never writes or lifts those.
create table console.account_meters (
  github_id bigint not null,
  label text not null,
  read_at timestamptz not null,
  full_until timestamptz,
  limits jsonb not null,
  primary key (github_id, label)
);
alter table console.account_meters enable row level security;
revoke all on console.account_meters from public;
