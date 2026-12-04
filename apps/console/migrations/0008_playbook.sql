-- The playbook (src/playbook.ts): what agents learned while working, kept
-- where every agent in every Claude account can read it. An agent writes a
-- lesson, other agents say whether it held, and an agent that checks in as
-- starting is handed the few that fit its issue. A lesson that keeps holding
-- is moved into the repository by a pull request, and marked so here.
--
-- A lesson is words an agent or a person wrote, so unlike the call log these
-- tables do hold text. They never hold a token or a key: the code refuses a
-- lesson that looks like one.
--
-- As in 0001: row level security on, no policy and no grant, so only the
-- console server, which connects as the owner, reads or writes a row.

create table console.lessons (
  id bigint generated always as identity primary key,
  what_happened text not null,
  do_next text not null,
  -- The tracker's area the lesson is about, without the "area:" prefix.
  area text,
  -- The tool or command it is about: a console tool's name, or a command.
  tool text,
  -- The issue or pull request it came from.
  issue integer,
  -- Who wrote it: the person, and for an agent its connection (one connected
  -- Claude account), that connection's name as it was, and its session. A
  -- lesson a person typed on the page has none of the three. The connection
  -- is a number and not a foreign key, so the lesson outlives it.
  github_id bigint not null,
  github_login text not null,
  label text,
  connection_id bigint,
  session_id text,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  edited_by text,
  -- Taken out of use by a person. It is kept, and can be brought back.
  retired_at timestamptz,
  retired_by text,
  -- Moved into the repository (AGENTS.md or a skill), and where.
  graduated_at timestamptz,
  graduated_to text,
  -- How many times it was handed to an agent that was starting.
  handed integer not null default 0
);
create index lessons_area_idx on console.lessons (area) where retired_at is null;
create index lessons_issue_idx on console.lessons (issue) where issue is not null;
alter table console.lessons enable row level security;
revoke all on console.lessons from public;

-- One connection's word on one lesson: it held, or it did not, and why. A
-- connection (one connected Claude account) has one say on a lesson, and
-- saying again replaces what it said. A session would not do: an agent gets
-- a new one each time it connects again.
create table console.lesson_verdicts (
  id bigint generated always as identity primary key,
  -- Not a foreign key: a backup is restored a table at a time, in name
  -- order, and this table comes before the one it points at. A lesson is
  -- retired, never deleted, so there is nothing to cascade.
  lesson_id bigint not null,
  held boolean not null,
  why text not null,
  github_id bigint not null,
  github_login text not null,
  label text not null,
  connection_id bigint not null,
  session_id text,
  -- The issue the agent was working on when it found out.
  issue integer,
  at timestamptz not null default now(),
  unique (lesson_id, connection_id)
);
alter table console.lesson_verdicts enable row level security;
revoke all on console.lesson_verdicts from public;
