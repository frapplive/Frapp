-- How far each person has read each Hub channel (#7076): the newest message
-- id they were shown there. The sidebar's Hub number counts only what came
-- after it and is meant for them: an `@login` mention, or a reply under one
-- of their own messages (hub.ts `unreadForYou`). #6948's bold unread channel
-- names read the same marker, so there is one per person and channel.
--
-- No foreign key and no seeded row: a backup is put back one table at a
-- time, and a restore only fills empty tables (0017's header). A person with
-- no row yet is counted from a day back (hub.ts `UNMARKED_HOURS`).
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
