-- New errors from Sentry (#6883, src/sentry.ts): one row per Sentry issue
-- in the Frapp projects that is new or came back, with the few facts a row
-- on Health and the Hub shows, and the GitHub issue it was filed as or
-- linked to. Never an event: no stack, locals, breadcrumbs, request, user,
-- email, device or anything a member wrote. The row links to Sentry for
-- the rest. A test pins this table's columns, so adding one is a decision.
--
-- Everything here came from Sentry's API and is read again within minutes,
-- which is why the nightly backup leaves both tables out (backup.ts). A
-- restored console loses `github_issue`, and finds it again: filing looks
-- in the GitHub copy for the short id before it files.
--
-- As in 0001: row level security on, no policy and no grant, so only the
-- console server, which connects as the owner, reads or writes a row.
create table console.sentry_errors (
  -- Sentry's numeric issue id, as text the way its API gives it.
  sentry_id text primary key check (sentry_id ~ '^[0-9]{1,20}$'),
  short_id text not null check (char_length(short_id) between 1 and 60),
  title text not null check (char_length(title) <= 300),
  project text not null check (char_length(project) <= 60),
  -- "production", "staging" or both, as Sentry's environment tag lists them; null until read.
  environment text check (char_length(environment) <= 120),
  level text not null check (char_length(level) <= 20),
  -- unresolved, resolved or ignored; substatus says new, regressed, escalating or ongoing.
  status text not null check (char_length(status) <= 20),
  substatus text check (char_length(substatus) <= 40),
  first_seen timestamptz not null,
  last_seen timestamptz not null,
  events bigint not null check (events >= 0),
  users bigint not null check (users >= 0),
  -- Always https://frapp-live.sentry.io/issues/<sentry_id>/, made by the console, never taken from a payload.
  web_url text not null check (web_url ~ '^https://frapp-live\.sentry\.io/issues/[0-9]{1,20}/$'),
  -- When it was new, or when it came back: what "New errors" and "For you" sort and count by.
  seen_new_at timestamptz not null,
  -- The GitHub issue it was filed as, or linked to; null until a person files or links it.
  github_issue integer,
  updated_at timestamptz not null
);
create index sentry_errors_new_idx on console.sentry_errors (seen_new_at desc) where status = 'unresolved';
alter table console.sentry_errors enable row level security;
revoke all on console.sentry_errors from public;

-- Where the reading of Sentry stands, for Health. One row, made here.
create table console.sentry_sync (
  only_row boolean primary key default true check (only_row),
  last_read_at timestamptz,
  last_delivery_at timestamptz,
  last_error text check (char_length(last_error) <= 300),
  last_error_at timestamptz
);
insert into console.sentry_sync default values;
alter table console.sentry_sync enable row level security;
revoke all on console.sentry_sync from public;
