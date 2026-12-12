-- Cut the console's database egress to stay on Supabase's free plan (#7776, plan 354; Paul 2026-12-12).
--
-- console.db_egress_days: the bytes this process received from the database each UTC day, counted on its own sockets
-- (db.ts) and added in every minute. Health shows today's, yesterday's and the week's average, and warns at 150 MB a
-- day (the free plan allows 5.5 GB a month). Supabase's own count is not reachable from here, so this is our side's.
create table console.db_egress_days (
  day date primary key,
  bytes bigint not null default 0 check (bytes >= 0),
  updated_at timestamptz not null default now()
);
alter table console.db_egress_days enable row level security;

-- console.github_items.text_blockers: the issue numbers an item's own words name as blocking it, worked out when it is
-- stored (facts.ts `textBlockers`: each `#N` on a body line that starts "Blocked by", then a title's "After #N"), so
-- what blocks an issue is read without shipping its body (#7776). Null until worked out; the console fills it at boot.
alter table console.github_items add column text_blockers jsonb;
