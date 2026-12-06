-- Speed data for Metrics (#7111, src/speed.ts).
--
-- Every five minutes the console reads how fast the app answers: the API's
-- requests by route from Sentry's traces, and the web app's server responses
-- by route from Vercel's observability. Staging and production each.
-- The Metrics page draws from these tables only, so it never waits on a provider.
-- Only numbers and route names are kept: never a request, a user, a token or a response body.

-- One row per route per closed five-minute window: the chart's points. Kept 31 days (`pruneSpeed`).
create table console.speed_windows (
  source text not null check (source in ('api', 'web')),
  env text not null check (env in ('staging', 'production')),
  route text not null check (length(route) between 1 and 200),
  at timestamptz not null,
  calls integer not null check (calls >= 0),
  p50_ms integer check (p50_ms >= 0),
  p95_ms integer check (p95_ms >= 0),
  -- Answers with a 5xx status: the app broken, not a caller's mistake.
  failed integer not null check (failed >= 0),
  primary key (source, env, route, at)
);
create index speed_windows_source_env_at_idx on console.speed_windows (source, env, at);
create index speed_windows_at_idx on console.speed_windows (at);
alter table console.speed_windows enable row level security;
revoke all on console.speed_windows from public;

-- The provider's own figures over each range, replaced whole on every pass: the tiles and the
-- slowest-requests table read an exact p95 over the range, never an average of five-minute p95s.
create table console.speed_summaries (
  source text not null check (source in ('api', 'web')),
  env text not null check (env in ('staging', 'production')),
  range text not null check (range in ('1h', '6h', '24h', '7d')),
  route text not null check (length(route) between 1 and 200),
  calls integer not null check (calls >= 0),
  p50_ms integer check (p50_ms >= 0),
  p95_ms integer check (p95_ms >= 0),
  failed integer not null check (failed >= 0),
  read_at timestamptz not null,
  primary key (source, env, range, route)
);
create index speed_summaries_source_env_at_idx on console.speed_summaries (source, env, read_at);
alter table console.speed_summaries enable row level security;
revoke all on console.speed_summaries from public;

-- How the last read of each source and environment went, for Health. One row each, overwritten.
create table console.speed_reads (
  source text not null check (source in ('api', 'web')),
  env text not null check (env in ('staging', 'production')),
  at timestamptz not null,
  ok boolean not null,
  -- Why it did not read: a key not stored, or the provider's refusal by status. Never a response body.
  reason text check (length(reason) <= 300),
  primary key (source, env)
);
create index speed_reads_source_env_at_idx on console.speed_reads (source, env, at);
alter table console.speed_reads enable row level security;
revoke all on console.speed_reads from public;
