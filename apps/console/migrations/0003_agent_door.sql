-- The agent door (src/agent-door.ts): Claude sessions reach the console's
-- tools over MCP at /agent/mcp. These tables are who may come in, and a row
-- for everything that did.
--
-- As in 0001: row level security on, no policy and no grant, so only the
-- console server, which connects as the owner, reads or writes a row.

-- One row for each time a person let a Claude account in. The person names
-- it ("Account A"), and can end it from Settings.
create table console.agent_connections (
  id bigint generated always as identity primary key,
  github_id bigint not null,
  github_login text not null,
  label text not null,
  -- Which client asked: the address of Claude's own description of itself,
  -- or the one client id registered here.
  client_id text not null,
  client_name text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index agent_connections_person_idx on console.agent_connections (github_id);
alter table console.agent_connections enable row level security;
revoke all on console.agent_connections from public;

-- What a connection holds. Only the sha256 of each is kept, so a copy of
-- this table lets nobody in. A code is traded once for the other two; an
-- access token lasts an hour; a refresh token is traded for a new pair.
create table console.agent_tokens (
  token_hash bytea primary key,
  -- The code a token was traded down from: every pair that follows from one
  -- approval carries the same value, so all of them can be removed together
  -- when a spent refresh token comes back.
  family bytea not null,
  connection_id bigint not null references console.agent_connections (id) on delete cascade,
  kind text not null check (kind in ('code', 'access', 'refresh')),
  -- For a code: the challenge its holder must answer, and the address and
  -- resource it was asked for.
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  -- A code or a refresh token is spent once.
  used_at timestamptz
);
create index agent_tokens_connection_idx on console.agent_tokens (connection_id);
create index agent_tokens_expires_at_idx on console.agent_tokens (expires_at);
create index agent_tokens_family_idx on console.agent_tokens (family);
alter table console.agent_tokens enable row level security;
revoke all on console.agent_tokens from public;

-- One row for each MCP session a client opened: which client it said it
-- was, and what the agent last said it is working on (the check_in tool).
create table console.agent_sessions (
  id text primary key,
  connection_id bigint not null references console.agent_connections (id) on delete cascade,
  client_name text,
  client_version text,
  protocol_version text,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  working_on integer,
  branch text,
  session_link text,
  state text,
  checked_in_at timestamptz
);
create index agent_sessions_seen_idx on console.agent_sessions (last_seen_at desc);
alter table console.agent_sessions enable row level security;
revoke all on console.agent_sessions from public;

-- Every request that reached the door, refused ones included. Names, numbers
-- and outcomes only: never what was written, and never a token. The person
-- and the connection's name are written on the row itself, so the log still
-- reads after a connection is gone. Four indexes and no more: the log is
-- written on every call and read by a person now and then.
create table console.agent_calls (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  connection_id bigint,
  github_login text,
  label text,
  session_id text,
  client_name text,
  -- The issue the agent had said it was working on when it called.
  working_on integer,
  -- The MCP method, or "token" for the token endpoint.
  method text not null,
  tool text,
  -- The issue or pull request the call was about.
  target integer,
  outcome text not null check (outcome in ('ok', 'refused', 'invalid', 'failed')),
  -- A short word for why, where it did not end well.
  reason text,
  ms integer not null default 0,
  -- The address the call came from, as the front door saw it.
  source text
);
create index agent_calls_at_idx on console.agent_calls (at desc);
create index agent_calls_session_idx on console.agent_calls (session_id, at desc);
create index agent_calls_target_idx on console.agent_calls (target, at desc) where target is not null;
create index agent_calls_working_on_idx on console.agent_calls (working_on, at desc) where working_on is not null;
alter table console.agent_calls enable row level security;
revoke all on console.agent_calls from public;
