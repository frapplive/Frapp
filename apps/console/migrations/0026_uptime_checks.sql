-- Uptime on Health (#7071, src/uptime.ts).
--
-- The console checks four services itself: the console, the production API, and
-- the web app in production and staging. Production and the console are checked
-- every minute, web staging every 15 minutes. The staging API is not checked:
-- it scales to zero and a regular check would keep it billed. One row per check. Health draws a 30-day
-- strip per service from these rows and a status chip from the newest ones.
-- The hourly job deletes rows older than 31 days.
create table console.uptime_checks (
  target text not null check (target ~ '^[a-z-]{1,40}$'),
  at timestamptz not null,
  up boolean not null,
  -- The round trip in milliseconds; for a timeout, the time waited.
  ms integer not null check (ms >= 0),
  -- The HTTP status, or null when no answer came (a timeout, a refused connection).
  status smallint
);
create index uptime_checks_target_at_idx on console.uptime_checks (target, at);
create index uptime_checks_at_idx on console.uptime_checks (at);
alter table console.uptime_checks enable row level security;
revoke all on console.uptime_checks from public;
