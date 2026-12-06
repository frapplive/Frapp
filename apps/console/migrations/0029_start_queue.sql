-- The start queue (#7018, src/queue.ts): every start a person or an agent
-- asks for is a row here, and the runner starts the top one whenever fewer
-- agents are running than the "At a time" setting allows. A start the queue
-- makes is still a row in console.agent_starts (start_id below), with every
-- check starts.ts makes; this table is only the line in front of it.
--
-- As in 0001: row level security on, no policy and no grant, so only the
-- console server, which connects as the owner, reads or writes a row.
create table console.agent_queue (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('plan', 'build', 'answer', 'chore', 'investigate')),
  -- The issue, or the pull request for a chore; null for an answer.
  issue integer,
  -- For an answer: the Hub message it answers.
  message bigint,
  -- For a build: the plan it is the yes to. Not a foreign key: a plan is kept
  -- for as long as its starts, and a row outlives neither, but a restore fills
  -- tables in name order.
  plan_id bigint,
  -- The account the asker named; null lets starts.ts choose.
  account_github_id bigint,
  account_label text,
  -- With none named: the account to use when it can be started (a fix's builder, a plan's author).
  prefer_github_id bigint,
  prefer_label text,
  -- Who asked: a person on a page, or an agent through a tool, which then
  -- names its connection, its name and its session.
  by_github_id bigint not null,
  by_login text not null,
  by_connection_id bigint,
  by_label text,
  by_session text,
  -- For a chore: its job and whether its agent may queue the pull request.
  job text,
  may_queue boolean,
  -- Waits until this issue is closed, or a pull request that closes it merged.
  after_issue integer,
  -- Its place in the line: lowest first. A number, not a rank, so a row can be
  -- moved between two others without renumbering the rest.
  position double precision not null,
  -- needs_yes: a build whose plan waits for a person's yes. waiting: in line.
  -- held: kept out of the line by the owner. starting: the runner is starting
  -- it now. started: start_id names the start. refused: starts.ts refused it,
  -- reason says why. removed: cancelled, or its plan was replaced.
  state text not null check (state in ('needs_yes', 'waiting', 'held', 'starting', 'started', 'refused', 'removed')),
  -- Why it waits (no account has room), or why it was refused or removed, in words.
  reason text,
  start_id bigint,
  created_at timestamptz not null default now(),
  -- When its state last changed.
  changed_at timestamptz not null default now()
);
-- The line: rows still to start, in order.
create index agent_queue_line_idx on console.agent_queue (position, id) where state in ('needs_yes', 'waiting', 'held', 'starting');
create index agent_queue_issue_idx on console.agent_queue (issue, created_at desc) where issue is not null;
create index agent_queue_plan_idx on console.agent_queue (plan_id) where plan_id is not null;
alter table console.agent_queue enable row level security;
revoke all on console.agent_queue from public;
