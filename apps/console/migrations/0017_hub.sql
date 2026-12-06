-- The Hub's channels (src/hub.ts, #6866 step 1): people write in a channel,
-- and an `@Claude` in a message starts an agent in a Claude account that
-- answers under it. Text and replies only: no files, no reactions.
--
-- These rows hold what was written, as agent_notes do: that is what they
-- are for. A text shaped like a token or a key is refused before it is
-- stored (secret-shapes.ts). Nothing a chapter member wrote is ever here:
-- the console has no door into the members' database.
--
-- The channels themselves are a list in code (hub.ts `CHANNELS`), not a
-- table: a seeded row would stop a backup from being restored, since a
-- restore only fills empty tables. A later step that makes channels on
-- first use (one per epic) adds their table.
--
-- As in 0001: row level security on, no policy and no grant, so only the
-- console server, which connects as the owner, reads or writes a row.

-- A message, or a reply under one. A reply is one level deep: the code
-- refuses a reply to a reply. No foreign key on reply_to: a backup is put
-- back one table at a time, and its rows in any order.
create table console.hub_messages (
  id bigint generated always as identity primary key,
  channel text not null check (channel ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  body text not null check (char_length(body) between 1 and 4000),
  reply_to bigint,
  -- Who wrote it, on the row itself so it reads after a connection is gone:
  -- a person on a page (github_id), or an agent (connection_id, label and
  -- session), with the login it acts for. Exactly one of the two.
  github_id bigint,
  github_login text not null,
  connection_id bigint,
  label text,
  session_id text,
  -- For an agent's reply: the answer start it was written for. One reply each.
  start_id bigint unique,
  -- For a message that asked `@Claude`: the start made for it, or, when none
  -- could be made, the one line saying why.
  answer_start_id bigint,
  answer_problem text check (answer_problem is null or char_length(answer_problem) <= 400),
  created_at timestamptz not null default now(),
  check ((github_id is not null and connection_id is null) or (github_id is null and connection_id is not null and label is not null))
);
create index hub_messages_channel_idx on console.hub_messages (channel, id desc) where reply_to is null;
create index hub_messages_reply_idx on console.hub_messages (reply_to, id) where reply_to is not null;
alter table console.hub_messages enable row level security;
revoke all on console.hub_messages from public;

-- A start can now be an answer to one Hub message. `message` names it, and
-- `bound_session` is the console session (agent_sessions.id) that took the
-- start with get_start: only that session may reply for it.
alter table console.agent_starts drop constraint agent_starts_kind_check;
alter table console.agent_starts add constraint agent_starts_kind_check check (kind in ('test', 'plan', 'build', 'answer'));
alter table console.agent_starts add column message bigint;
alter table console.agent_starts add column bound_session text;
create index agent_starts_message_idx on console.agent_starts (message, created_at desc) where message is not null;

-- When an account's scheduled task was last seen running the current
-- prompt: a test start's agent called get_start. Cleared when the address
-- is stored again, since a new task may hold an older prompt.
alter table console.agent_start_addresses add column prompt_seen_at timestamptz;
