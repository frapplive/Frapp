-- How far each person has read each Hub channel (#7076): the newest message
-- id there when they last opened it. The sidebar's Hub number counts only
-- what came after it and is meant for them: an `@login` mention, or a reply
-- under one of their own messages (hub.ts `unreadForYou`). One row per
-- person and channel, for any later unread view to read as well.
--
-- Not in a backup (backup.ts `LEFT_OUT`): a restored console counts a day
-- back for each person (hub.ts `UNMARKED_HOURS`) until they open a channel.
--
-- As in 0001: row level security on, no policy and no grant, so only the
-- console server, which connects as the owner, reads or writes a row.
create table console.hub_reads (
  github_id bigint not null,
  channel text not null check (channel ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  read_id bigint not null,
  read_at timestamptz not null default now(),
  primary key (github_id, channel)
);
alter table console.hub_reads enable row level security;
revoke all on console.hub_reads from public;

-- The Hub's number reads only the last 30 days of messages (hub.ts
-- `UNREAD_DAYS`), on every page, so that read starts from this index rather
-- than the whole history.
create index hub_messages_created_idx on console.hub_messages (created_at);
