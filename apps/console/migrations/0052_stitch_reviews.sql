-- Stitch pull requests reviewed by lane from the Work page (#7758, plan 344; Paul 2026-12-11).
--
-- console.stitch_pulls: the paths of each pull request Stitch opened (author google-labs-stitch[bot]), read from
-- `/pulls/{n}/files` only when its head commit moved (github-pulls.ts), and the lane they put it in (stitch-lanes.ts).
-- Part of the console's copy of GitHub: a restored console reads it again, so a backup leaves it out.
create table console.stitch_pulls (
  number integer primary key,
  head_sha text not null check (head_sha ~ '^[0-9a-f]{7,64}$'),
  paths text[] not null default '{}',
  -- The workflow files whose patch only moves action pins (stitch-lanes.ts `pinOnly`).
  pin_only text[] not null default '{}',
  lane text not null check (lane in ('fast', 'core', 'hold')),
  -- The paths whose own lane is the pull request's, and the groups of rules they matched.
  deciding text[] not null default '{}',
  groups text[] not null default '{}',
  -- True when GitHub listed more files than the console reads (3,000): the lane is then never lower than Core.
  partial boolean not null default false,
  read_at timestamptz not null
);
alter table console.stitch_pulls enable row level security;
revoke all on console.stitch_pulls from public;

-- console.stitch_reviews: each review start on a Stitch pull request, the head it reviewed, and what came of it. A
-- Core review files the work's issue (`issue`); a Hold pull request turned into an issue has a row with no start.
-- Not foreign keys, as the other start columns are not: starts are pruned while this record outlives them.
create table console.stitch_reviews (
  id bigint generated always as identity primary key,
  pull integer not null,
  start_id bigint,
  head_sha text check (head_sha is null or head_sha ~ '^[0-9a-f]{7,64}$'),
  lane text not null check (lane in ('fast', 'core', 'hold')),
  -- clean or changes, from the review session's check_in; null while it runs. `issue` for a Hold turned into an issue.
  verdict text check (verdict in ('clean', 'changes', 'issue')),
  issue integer,
  by_login text not null,
  created_at timestamptz not null,
  verdict_at timestamptz
);
create index stitch_reviews_pull on console.stitch_reviews (pull, created_at desc);
create unique index stitch_reviews_start on console.stitch_reviews (start_id) where start_id is not null;
-- One Turn into issue per pull request: a second press racing the first finds its issue (stitch.ts `turnIntoIssue`).
create unique index stitch_reviews_one_issue on console.stitch_reviews (pull) where verdict = 'issue';
alter table console.stitch_reviews enable row level security;
revoke all on console.stitch_reviews from public;

-- console.repo_writers: whether a GitHub login may write to the repository, read from
-- `/collaborators/{login}/permission` at most once a day. A review goes only to an account whose login may: Stitch
-- answers comments only from people with write access. Read again from GitHub, so a backup leaves it out.
create table console.repo_writers (
  login text primary key,
  may_write boolean not null,
  read_at timestamptz not null
);
alter table console.repo_writers enable row level security;
revoke all on console.repo_writers from public;

-- A review is a start of its own kind, on the pull request (`issue` is its number, as a fix's is).
alter table console.agent_starts drop constraint agent_starts_kind_check;
alter table console.agent_starts add constraint agent_starts_kind_check check (kind in ('test', 'plan', 'build', 'answer', 'chore', 'investigate', 'resume', 'job', 'review'));
alter table console.agent_queue drop constraint agent_queue_kind_check;
alter table console.agent_queue add constraint agent_queue_kind_check check (kind in ('plan', 'build', 'answer', 'chore', 'investigate', 'resume', 'job', 'review'));
