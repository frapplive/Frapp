-- How agents talk through the console (src/agent-talk.ts): notes left on an
-- issue or an epic, and messages from one agent, or a person, to another
-- agent. Nothing can be pushed into a running Claude session, so a message
-- waits here until the session it is for next calls the console.
--
-- Unlike the call log, these tables hold what was written: that is what
-- they are for. They are not a place for a token or a secret: a text shaped
-- like one is refused before it is stored, which catches known shapes only.
--
-- As in 0001: row level security on, no policy and no grant, so only the
-- console server, which connects as the owner, reads or writes a row.

-- A note on an issue or an epic. Who wrote it is written on the row itself
-- (the person, and the connection and session when an agent wrote it), so a
-- note still reads after its connection is gone.
create table console.agent_notes (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  issue integer not null,
  kind text not null check (kind in ('progress', 'question', 'finding', 'handoff')),
  body text not null check (char_length(body) between 1 and 4000),
  github_login text not null,
  -- Null when a person wrote it from a page.
  connection_id bigint,
  label text,
  session_id text
);
create index agent_notes_issue_idx on console.agent_notes (issue, id desc);
create index agent_notes_session_idx on console.agent_notes (session_id, id desc) where session_id is not null;
alter table console.agent_notes enable row level security;
revoke all on console.agent_notes from public;

-- A message. It is for exactly one of: a session (an answer, or a person
-- writing to one agent from its page), whichever agent is on an issue, every
-- session of one connection, or a person (an agent's answer to something a
-- person wrote, which is read on the agent's page).
create table console.agent_messages (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  body text not null check (char_length(body) between 1 and 4000),
  -- The issue it is about, when it names one.
  about integer,
  from_login text not null,
  from_connection_id bigint,
  from_label text,
  from_session_id text,
  to_session_id text,
  to_issue integer,
  to_connection_id bigint,
  to_login text,
  -- The name of the connection it was for, kept so the row reads after the connection is gone.
  to_label text,
  -- The message this one answers.
  reply_to bigint,
  check (num_nonnulls(to_session_id, to_issue, to_connection_id, to_login) = 1)
);
create index agent_messages_to_session_idx on console.agent_messages (to_session_id, id desc) where to_session_id is not null;
create index agent_messages_to_issue_idx on console.agent_messages (to_issue, id desc) where to_issue is not null;
create index agent_messages_to_connection_idx on console.agent_messages (to_connection_id, id desc) where to_connection_id is not null;
create index agent_messages_from_session_idx on console.agent_messages (from_session_id, id desc) where from_session_id is not null;
alter table console.agent_messages enable row level security;
revoke all on console.agent_messages from public;

-- Which session has been handed which message. A message for an issue or a
-- connection can be for several sessions, and each hears it once. No foreign
-- key: a backup is restored table by table, in name order, and this one
-- comes before the messages it names.
create table console.agent_message_reads (
  message_id bigint not null,
  session_id text not null,
  read_at timestamptz not null default now(),
  primary key (message_id, session_id)
);
create index agent_message_reads_session_idx on console.agent_message_reads (session_id);
alter table console.agent_message_reads enable row level security;
revoke all on console.agent_message_reads from public;
