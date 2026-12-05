-- The call log, rebuilt (src/call-log.ts): a row now carries what a console
-- log is read for. 0003 kept "names, numbers and outcomes only"; the owner
-- asked on 2026-12-04 for the data itself ("record all of that"). What a
-- tracker tool carries is already public on GitHub. A token, an
-- Authorization header, a code and a cookie are still never written.
--
-- Sized for 2,000 calls a day (ten agents, two hundred calls each), inside a
-- 500 MB database that also holds the copy of GitHub:
--   * the row, kept 180 days: 360,000 rows of about 250 bytes, and their
--     indexes, is near 200 MB at the most;
--   * what was sent and what came back, kept 30 days and never more than the
--     newest 30,000: 2 KB each after Postgres compresses it is near 60 MB.
-- The two are separate tables so the list never reads a payload and each has
-- its own keep. Both are trimmed by the hourly sweep a few thousand rows at a
-- time. Past ten times this, the row table is the one to partition by month.

alter table console.agent_calls
  -- A client's handshake that went as it should (initialize, the tool list,
  -- a token traded, the first request with no token, a probe for a method the
  -- console does not have). Kept, and out of the log's first view.
  add column quiet boolean not null default false,
  -- The JSON-RPC id the client gave the request.
  add column rpc_id text,
  add column http_status smallint,
  add column client_version text,
  add column protocol_version text,
  add column request_bytes integer,
  add column response_bytes integer;

update console.agent_calls
set quiet = true
where method <> 'tools/call' and (outcome = 'ok' or reason in ('no_token', 'not_post', 'unknown_method'));

-- The log is read newest first and paged by id, so each filter that narrows
-- the log a lot on its own (person, connection, session, tool, issue, what
-- did not end well) has an index that ends in the id. Two filters together
-- walk one of them and check the other on each row. `at` keeps its own, for
-- today's counts and for the sweep.
drop index console.agent_calls_session_idx;
drop index console.agent_calls_target_idx;
drop index console.agent_calls_working_on_idx;
create index agent_calls_loud_idx on console.agent_calls (id desc) where not quiet;
create index agent_calls_not_ok_idx on console.agent_calls (id desc) where outcome <> 'ok';
create index agent_calls_person_idx on console.agent_calls (github_login, id desc) where github_login is not null;
create index agent_calls_connection_idx on console.agent_calls (connection_id, id desc) where connection_id is not null;
create index agent_calls_session_idx on console.agent_calls (session_id, id desc) where session_id is not null;
create index agent_calls_tool_idx on console.agent_calls (tool, id desc) where tool is not null;
create index agent_calls_target_idx on console.agent_calls (target, id desc) where target is not null;
create index agent_calls_working_on_idx on console.agent_calls (working_on, id desc) where working_on is not null;

-- What a call sent and what it was answered, as text cut to a bound, with
-- the size of the whole beside each. Read only when one call is opened.
create table console.agent_call_details (
  call_id bigint primary key references console.agent_calls (id) on delete cascade,
  at timestamptz not null,
  arguments text,
  arguments_bytes integer,
  result text,
  result_bytes integer,
  -- The error as the console had it, where the call did not end well.
  error text,
  user_agent text,
  -- Milliseconds spent in each part: finding the caller, reading the body, answering, and the tool itself.
  parts jsonb
);
create index agent_call_details_at_idx on console.agent_call_details (at);
alter table console.agent_call_details enable row level security;
revoke all on console.agent_call_details from public;
