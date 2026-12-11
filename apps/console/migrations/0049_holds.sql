-- The owner's hold, with who held it and why (#7035, plan 283). The hold is the `parked` label (#7109); this table keeps
-- what the label cannot: who held the issue, when, and the one line of reason, and whether the agents on it were told.
--
-- One row per issue. Holding an issue again after a release writes over its row. A hold set by hand on GitHub has no
-- holder and no reason (src/holds.ts records it when the copy of GitHub shows the label). `told_at` is when the console
-- sent the pause message to the agents on the issue and its pull requests; a row with none is told by the next sweep.
-- Not a foreign key anywhere: a restore fills tables in name order.
create table console.holds (
  issue integer primary key check (issue > 0),
  reason text check (char_length(reason) <= 300),
  -- Null for a hold set by hand on GitHub, and for the issues seeded below.
  held_by_login text,
  held_by_name text,
  held_at timestamptz not null,
  told_at timestamptz,
  -- The pause message the sweep sent to the issue. A message to an issue reaches a session that starts on it for two
  -- weeks (agent-talk.ts), so a release sends one more saying the hold is over; null when nothing was sent (seeded rows).
  message_id bigint,
  -- "on GitHub" in `released_by_name` when the label was taken off there.
  released_by_login text,
  released_by_name text,
  released_at timestamptz,
  check ((released_at is null) = (released_by_name is null))
);
alter table console.holds enable row level security;
revoke all on console.holds from public;

-- The holds the sweep has not told yet: the few it reads on every change to the copy.
create index holds_untold_idx on console.holds (issue) where told_at is null and released_at is null;

-- Every open issue parked today was parked before the console kept holds. `parked` also means "off the beta path" on most
-- of them (#7035 note 198), so they are recorded as already told: only a label added after this deploy sends a message.
insert into console.holds (issue, held_at, told_at)
select i.number, now(), now() from console.github_items i
where not i.is_pull and i.state = 'open' and i.labels @> '[{"name": "parked"}]'::jsonb;
