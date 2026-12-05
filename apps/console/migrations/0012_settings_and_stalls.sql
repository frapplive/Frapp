-- The console's own settings, and the claims it found stalled (#6884,
-- src/settings.ts, src/stalls.ts).
--
-- console.settings holds what the owner may tighten from the Settings page
-- without a deploy: one row per key, the value as JSON. Three keys today:
--   stall_flag_hours     an issue held this long with no activity is flagged
--   stall_release_hours  and held this long is released back to the backlog
--   stall_rule_since     when the rule arrived: an issue already quiet before
--                        it is only flagged, never released, for its first
--                        week (src/stalls.ts GRACE_DAYS)
-- A key that is missing reads as its default in src/settings.ts, so a row
-- is never required.
create table console.settings (
  key text primary key check (key ~ '^[a-z_]{1,60}$'),
  value jsonb not null,
  set_by_login text,
  set_at timestamptz not null default now()
);
alter table console.settings enable row level security;
revoke all on console.settings from public;

insert into console.settings (key, value, set_by_login) values
  ('stall_flag_hours', '3'::jsonb, null),
  ('stall_release_hours', '12'::jsonb, null),
  ('stall_rule_since', to_jsonb(now()), null);

-- One row per issue the hourly pass found stalled. flagged_at is when it was
-- first seen stalled this time; released_at, when the console (or a person's
-- "Release it") put it back in the backlog. A second pass finds the row and
-- does nothing twice. When an issue that was released is taken up again and
-- goes quiet again, its row starts over.
create table console.stalls (
  number integer primary key,
  flagged_at timestamptz not null,
  released_at timestamptz,
  released_by_login text,
  -- The newest activity the pass found, and the account behind it.
  last_activity_at timestamptz not null,
  last_by text,
  last_github_id bigint,
  branch text,
  pull integer
);
create index stalls_open_idx on console.stalls (flagged_at desc) where released_at is null;
alter table console.stalls enable row level security;
revoke all on console.stalls from public;
