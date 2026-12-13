-- The API's own speed record (#7512, src/api-speed.ts): what the API's recorder counted, every request and exactly, sent
-- here once a minute to `POST /ingest/api-speed` and added into hours. Only route templates, counts, times and the calling
-- app and version: never a member, an address, a concrete path or a body. Not in the nightly copy (backup.ts): a copy
-- would read every row each night, past the egress the free plan allows, and the record starts again from the next minute.

-- Each instance's minutes already added, so a minute sent twice (a post that landed but whose answer was lost) counts
-- once. Kept 8 days, which also gives the 7-day view its cold starts and instances.
create table console.api_speed_minutes (
  env text not null check (env in ('staging', 'production')),
  instance text not null check (instance ~ '^[0-9a-f]{8}$'),
  at timestamptz not null,
  -- The instance started in this minute.
  cold boolean not null,
  revision text not null check (length(revision) <= 100),
  primary key (env, instance, at)
);
create index api_speed_minutes_at_idx on console.api_speed_minutes (at);
alter table console.api_speed_minutes enable row level security;
revoke all on console.api_speed_minutes from public;

-- One row per route per hour (`at`, the hour's start). Times are summed so averages and shares stay right when hours are
-- added; the time buckets (`bucket_ix`, `bucket_n`: only the buckets that counted something, as the API's
-- speed-buckets.ts numbers them) give the median and slowest 5% over any span. Kept 31 days.
create table console.api_speed_hours (
  env text not null check (env in ('staging', 'production')),
  at timestamptz not null,
  route text not null check (length(route) between 1 and 200),
  calls_2xx bigint not null default 0,
  calls_3xx bigint not null default 0,
  calls_4xx bigint not null default 0,
  calls_5xx bigint not null default 0,
  bucket_ix smallint[] not null,
  bucket_n bigint[] not null,
  total_ms double precision not null default 0,
  wait_ms double precision not null default 0,
  checks_ms double precision not null default 0,
  db_ms double precision not null default 0,
  code_ms double precision not null default 0,
  db_calls bigint not null default 0,
  auth_calls bigint not null default 0,
  storage_calls bigint not null default 0,
  other_calls bigint not null default 0,
  held_hits bigint not null default 0,
  held_misses bigint not null default 0,
  -- Calls from a browser tab that was hidden when it called.
  hidden bigint not null default 0,
  primary key (env, at, route)
);
create index api_speed_hours_at_idx on console.api_speed_hours (at);
alter table console.api_speed_hours enable row level security;
revoke all on console.api_speed_hours from public;

-- Calls by app (web, desktop, mobile, other) and version per hour, and how many came from hidden tabs. Kept 31 days.
create table console.api_speed_callers (
  env text not null check (env in ('staging', 'production')),
  at timestamptz not null,
  app text not null check (length(app) between 1 and 40),
  version text not null check (length(version) <= 40),
  calls bigint not null default 0,
  hidden bigint not null default 0,
  primary key (env, at, app, version)
);
create index api_speed_callers_at_idx on console.api_speed_callers (at);
alter table console.api_speed_callers enable row level security;
revoke all on console.api_speed_callers from public;
