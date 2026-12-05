-- What the console holds about a pull request beyond what GitHub's list of
-- issues says (src/github-pulls.ts): its checks, its review, how much it
-- changes, whether it conflicts with its base and whether it is in the merge
-- queue. One row per pull request that has been read while it was open; the
-- row stays as last read once the pull request is merged or closed, and goes
-- when its row in console.github_items goes.
--
-- Like the rest of the copy, everything here came from GitHub and can be read
-- from it again, so the nightly backup leaves it out. Row level security on,
-- no policy and no grant, as on every console table.

create table console.github_pulls (
  number integer primary key references console.github_items (number) on delete cascade,
  -- The commit its branch ends at. Checks belong to a commit, so a push makes the ones held here stale.
  head_sha text not null,
  head_ref text,
  base_ref text,
  additions integer not null default 0,
  deletions integer not null default 0,
  changed_files integer not null default 0,
  -- GitHub's own answer on whether it merges into its base without a conflict.
  -- Null until GitHub has said so for this head.
  mergeable boolean,
  -- GitHub's word for whether it may merge now: clean, unstable, blocked,
  -- behind, dirty, draft, has_hooks or unknown. It knows the rules on the base
  -- branch, which the console cannot read.
  mergeable_state text not null default 'unknown',
  -- GitHub answered "not worked out yet" at the last read. What is held above
  -- is then the answer before it, and the pull request is asked about again.
  mergeable_pending boolean not null default false,
  -- The owner has told GitHub to merge it by itself once it may.
  auto_merge boolean not null default false,
  -- Check runs on the head commit, the newest run of each name, skipped ones
  -- left out. All null when the checks could not be read.
  checks_total integer,
  checks_passed integer,
  checks_failed integer,
  checks_running integer,
  -- The names of the failed ones, ten at most.
  failed_checks jsonb not null default '[]'::jsonb,
  -- Each reviewer's newest verdict, taken together. Null when reviews could not be read.
  review text check (review in ('approved', 'changes_requested', 'none')),
  -- Null when the merge queue could not be read.
  in_queue boolean,
  -- The item's own updated_at when this was read: a later one means something changed since.
  item_updated_at timestamptz not null,
  read_at timestamptz not null
);
create index github_pulls_head_idx on console.github_pulls (head_sha);
alter table console.github_pulls enable row level security;
revoke all on console.github_pulls from public;

-- Where the reading of pull request details stands, beside the copy's own state.
alter table console.github_sync
  add column pulls_read_at timestamptz,
  add column pulls_error text,
  add column pulls_error_at timestamptz;
