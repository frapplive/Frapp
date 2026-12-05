-- Keys that make an agent's write safe to send again (#6886, src/tool-keys.ts).
--
-- An agent whose call came back as a 502 or a timeout cannot tell whether
-- the console made the change. The writing tools (post_plan, create_issue,
-- add_comment, post_note, send_message, start_agent) take an optional `key`
-- the agent makes up once per intended write. The first call with a key
-- holds a 'pending' row while it runs and leaves its answer as 'done'; a
-- second call with the same key is handed that answer and writes nothing.
-- A call refused before it wrote anything takes its row away, so sending it
-- again really writes. One that failed partway, or never finished (the
-- process stopped), is 'unknown': the change may or may not have been made,
-- so the key is never run a second time and the agent is told to check.
-- The hourly pass sweeps rows older than a day.
create table console.tool_keys (
  connection_id bigint not null references console.agent_connections (id) on delete cascade,
  tool text not null check (tool ~ '^[a-z_]{1,64}$'),
  key text not null check (key ~ '^[!-~]{8,100}$'),
  -- What the call carried besides its key: the same key with other arguments is refused.
  args_hash text not null check (args_hash ~ '^[0-9a-f]{64}$'),
  state text not null check (state in ('pending', 'done', 'unknown')),
  -- The first call's answer as the JSON text it was sent as (jsonb would
  -- reorder its keys), and the issue or pull request it was about, for the log.
  result text,
  target integer,
  created_at timestamptz not null,
  primary key (connection_id, tool, key)
);
create index tool_keys_created_idx on console.tool_keys (created_at);
alter table console.tool_keys enable row level security;
revoke all on console.tool_keys from public;
