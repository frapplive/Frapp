-- Starting agents (src/starts.ts): the console starts a Claude Code session
-- in a Claude account by calling that account's scheduled task, and an agent
-- plans before it builds. These tables are where an account can be started,
-- every start that was sent to Anthropic, and the plans waiting for a yes.
--
-- As in 0001: row level security on, no policy and no grant, so only the
-- console server, which connects as the owner, reads or writes a row.

-- Where an agent is started in one Claude account: the address of a
-- scheduled task in that account, and the token that task was given. The
-- account is known by the same person and name as its connection in
-- console.agent_connections, so the two are shown as one thing.
create table console.agent_start_addresses (
  github_id bigint not null,
  github_login text not null,
  label text not null,
  -- Always https://api.anthropic.com/v1/claude_code/routines/<id>/fire: the
  -- server checks it before storing and again before every call.
  url text not null,
  -- The token, sealed with a key that is never in this database (AES-256-GCM:
  -- 12 bytes of nonce, 16 of tag, then the sealed text). A copy of this table
  -- starts nothing.
  token_sealed bytea not null,
  set_at timestamptz not null default now(),
  primary key (github_id, label)
);
alter table console.agent_start_addresses enable row level security;
revoke all on console.agent_start_addresses from public;

-- One row for every start the console sent to Anthropic, whether or not a
-- session came of it. A start the console itself refused (the hour's limit, no
-- plan waiting) made no call and has no row; from a tool it is in the call log.
create table console.agent_starts (
  id bigint generated always as identity primary key,
  -- Which account: the person and name of its start address. The login is kept
  -- here because the address row goes when its person removes it.
  account_github_id bigint not null,
  account_login text not null,
  account_label text not null,
  -- test: from Settings, to see that the address works. plan: read the issue
  -- and post a plan. build: do the work of a plan a person said yes to.
  kind text not null check (kind in ('test', 'plan', 'build')),
  issue integer,
  -- Who asked: a person on a page, or an agent through a tool, which then
  -- names its connection and its session.
  by_github_id bigint not null,
  by_login text not null,
  by_connection_id bigint,
  by_session text,
  -- asked: the call is with Anthropic. It is written before the call, so a
  -- second press in those seconds finds it and is refused.
  outcome text not null check (outcome in ('asked', 'started', 'failed')),
  -- A short code for a failure (http_401, no_answer), never what was sent.
  reason text,
  -- What Anthropic answered: the session's id and its page on claude.ai.
  session_id text,
  session_url text,
  created_at timestamptz not null default now()
);
create index agent_starts_account_idx on console.agent_starts (account_github_id, account_label, created_at desc);
create index agent_starts_issue_idx on console.agent_starts (issue, created_at desc) where issue is not null;
create index agent_starts_created_idx on console.agent_starts (created_at desc);
alter table console.agent_starts enable row level security;
revoke all on console.agent_starts from public;

-- A plan an agent posted on an issue, and what became of it. Its words are
-- kept here as well as in the comment on GitHub: a yes is to this text, and a
-- build is handed this row's number, so a comment anyone can write or edit on
-- a public repository cannot stand in for the plan a person read.
create table console.agent_plans (
  id bigint generated always as identity primary key,
  issue integer not null,
  body text not null,
  by_github_id bigint not null,
  by_login text not null,
  by_label text not null,
  by_session text,
  posted_at timestamptz not null default now(),
  -- waiting: no build has been started from it. built: one has.
  -- replaced: a newer plan was posted on the same issue.
  state text not null default 'waiting' check (state in ('waiting', 'built', 'replaced')),
  -- Checked at the end of a transaction, so a backup, which is put back one
  -- table after another by name, can hold a plan before the start it names.
  build_start_id bigint references console.agent_starts (id) on delete set null deferrable initially deferred,
  decided_by_login text,
  decided_at timestamptz
);
create index agent_plans_issue_idx on console.agent_plans (issue, posted_at desc);
create index agent_plans_waiting_idx on console.agent_plans (posted_at desc) where state = 'waiting';
alter table console.agent_plans enable row level security;
revoke all on console.agent_plans from public;

-- Which sessions belong to a connection, newest check-in first: what an
-- account's agents are working on is read for every account on an issue's page.
create index agent_sessions_connection_idx on console.agent_sessions (connection_id, checked_in_at desc);
