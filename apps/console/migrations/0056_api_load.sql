-- Load beside speed (#7513, src/api-load.ts and src/db-load.ts): how busy the API and its database were, so Speed › API
-- can say whether busy-hour slowness matches the API's CPU. Numbers only: no member, no address, no query's values. Not
-- in the nightly copy (backup.ts): every row is read again from Google Cloud, Supabase and PostHog.

-- The API's Cloud Run service per minute, read from Cloud Monitoring every 10 minutes (the last 15 minutes each time, so
-- a minute read before it was complete is written again). CPU and memory are the slowest-5% share across instances, 0 to
-- 1; latency is Cloud Run's own, at its front door. Kept 8 days.
create table console.api_load_minutes (
  env text not null check (env in ('staging', 'production')),
  at timestamptz not null,
  cpu_p95 double precision,
  memory_p95 double precision,
  instances integer,
  requests_2xx bigint not null default 0,
  requests_3xx bigint not null default 0,
  requests_4xx bigint not null default 0,
  requests_5xx bigint not null default 0,
  latency_p95_ms double precision,
  cold_starts integer not null default 0,
  startup_p95_ms double precision,
  primary key (env, at)
);
create index api_load_minutes_at_idx on console.api_load_minutes (at);
alter table console.api_load_minutes enable row level security;
revoke all on console.api_load_minutes from public;

-- The same per hour (`at`, the hour's start), rolled up from the minutes each time they are written, plus the members
-- active in PostHog that hour (a count, never an id). Kept 90 days.
create table console.api_load_hours (
  env text not null check (env in ('staging', 'production')),
  at timestamptz not null,
  minutes integer not null default 0,
  cpu_p95_peak double precision,
  cpu_p95_mean double precision,
  memory_p95_peak double precision,
  instances_peak integer,
  requests_2xx bigint not null default 0,
  requests_3xx bigint not null default 0,
  requests_4xx bigint not null default 0,
  requests_5xx bigint not null default 0,
  -- The minutes' slowest 5%, weighed by their requests.
  latency_p95_ms double precision,
  latency_p95_peak double precision,
  cold_starts integer not null default 0,
  active_members integer,
  primary key (env, at)
);
create index api_load_hours_at_idx on console.api_load_hours (at);
alter table console.api_load_hours enable row level security;
revoke all on console.api_load_hours from public;

-- The database's costliest statements, read hourly through console_reader's `top_queries` (supabase/migrations,
-- 20261213234541). pg_stat_statements counts from its last reset, so each hour keeps the running totals and, beside
-- them, what the hour added (`calls_delta`, `ms_delta`; null for an hour with nothing before it to subtract, or after a
-- reset). The text is Postgres's normalized statement, cut to 300 characters, with quoted strings blanked. Kept 31 days.
create table console.db_top_queries (
  env text not null check (env in ('staging', 'production')),
  at timestamptz not null,
  queryid bigint not null,
  role_name text not null check (length(role_name) <= 63),
  query text not null check (length(query) <= 300),
  calls bigint not null,
  total_ms double precision not null,
  calls_delta bigint,
  ms_delta double precision,
  primary key (env, at, queryid, role_name)
);
create index db_top_queries_at_idx on console.db_top_queries (at);
alter table console.db_top_queries enable row level security;
revoke all on console.db_top_queries from public;

-- Every statement together per hour, as `statement_totals` answers: all the time and calls, and the part in Realtime's
-- `realtime.list_changes` polling, with what the hour added. Kept 31 days.
create table console.db_query_totals (
  env text not null check (env in ('staging', 'production')),
  at timestamptz not null,
  total_ms double precision not null,
  calls bigint not null,
  realtime_ms double precision not null,
  reset_at timestamptz,
  ms_delta double precision,
  calls_delta bigint,
  realtime_delta double precision,
  primary key (env, at)
);
create index db_query_totals_at_idx on console.db_query_totals (at);
alter table console.db_query_totals enable row level security;
revoke all on console.db_query_totals from public;

-- How the last read of each load source went, so the page says "Needs access" or why it failed instead of drawing nothing.
create table console.api_load_reads (
  source text not null check (source in ('cloud-run', 'database', 'members')),
  env text not null check (env in ('staging', 'production')),
  at timestamptz not null,
  ok boolean not null,
  -- refused: the console's identity or key was turned away (the owner's setup step); failed: anything else.
  refused boolean not null default false,
  reason text check (length(reason) <= 300),
  primary key (source, env)
);
alter table console.api_load_reads enable row level security;
revoke all on console.api_load_reads from public;
