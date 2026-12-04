-- The console's own copy of this repository's issues and pull requests, so
-- its pages read Postgres and not GitHub (src/github-copy.ts). Everything in
-- these tables came from GitHub and can be read from it again, which is why
-- the nightly backup leaves them out. Nothing of a chapter's is here: the
-- repository is public and this is its tracker.
--
-- As in 0001: row level security on, no policy and no grant, so only the
-- console server, which connects as the owner, reads or writes a row.

create table console.github_items (
  -- An issue and a pull request share one run of numbers on GitHub.
  number integer primary key,
  is_pull boolean not null,
  title text not null,
  state text not null check (state in ('open', 'closed')),
  -- completed, not_planned, duplicate or reopened, where GitHub says.
  state_reason text,
  draft boolean not null default false,
  merged_at timestamptz,
  author_login text,
  -- Logins, in GitHub's order.
  assignees jsonb not null default '[]'::jsonb,
  -- [{"name": "...", "color": "rrggbb"}]
  labels jsonb not null default '[]'::jsonb,
  -- The issue this one is a sub-issue of: its epic.
  parent_number integer,
  comments integer not null default 0,
  body text,
  -- Read from the body each time it is stored: the name on its "Asked by:"
  -- line, and the issues a pull request's body says it closes ("Fixes #12").
  asked_by text,
  closes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null,
  -- GitHub's own clock for the item. A change older than the row is not applied.
  updated_at timestamptz not null,
  closed_at timestamptz,
  copied_at timestamptz not null default now()
);
create index github_items_open_idx on console.github_items (is_pull, updated_at desc) where state = 'open';
create index github_items_parent_idx on console.github_items (parent_number) where parent_number is not null;
create index github_items_updated_idx on console.github_items (updated_at desc);
alter table console.github_items enable row level security;
revoke all on console.github_items from public;

-- Where the copy stands. One row, made here.
create table console.github_sync (
  only_row boolean primary key default true check (only_row),
  -- Every change GitHub made up to this moment has been read.
  caught_up_to timestamptz,
  -- When everything was last read from start to end; null until the first
  -- whole copy has finished.
  full_copy_at timestamptz,
  last_read_at timestamptz,
  last_delivery_at timestamptz,
  last_error text,
  last_error_at timestamptz
);
insert into console.github_sync default values;
alter table console.github_sync enable row level security;
revoke all on console.github_sync from public;

-- The deliveries already taken, by GitHub's id for each, so one sent twice
-- is applied once. Kept a week.
create table console.github_deliveries (
  id text primary key,
  event text not null,
  received_at timestamptz not null default now()
);
create index github_deliveries_received_idx on console.github_deliveries (received_at);
alter table console.github_deliveries enable row level security;
revoke all on console.github_deliveries from public;
