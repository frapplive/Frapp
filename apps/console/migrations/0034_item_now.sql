-- Saved state (#7177, src/item-now.ts).
--
-- Each issue's and pull request's state is worked out when something about it
-- changes (a check-in, a tool write, a start, a card answer, a press, a
-- webhook), with facts.ts's own rules, and kept here, so a page or a tool
-- reads one row instead of working it out again from 40 queries. Nothing in
-- these tables decides a state: every value is what facts.ts said when it was
-- written. A reader that finds them behind falls back to working it out.

-- One row per open issue and pull request, and per closed one the copy changed in the last day.
create table console.item_now (
  number integer primary key,
  is_pull boolean not null,
  -- An issue's facts.ts `WorkState`, or a pull request's facts.ts `PullNow`.
  state text not null check (length(state) between 1 and 40),
  -- The symbol it is drawn with (facts.ts `Symbol`).
  symbol text not null check (length(symbol) between 1 and 10),
  -- What unsticks it (facts.ts `StuckFix`), or null when it is not stuck.
  stuck_fix text check (stuck_fix in ('fix_conflicts', 'fix_checks', 'restart', 'give_back')),
  -- Why a pull request is not ready (facts.ts `pullNow`'s reasons); empty for an issue.
  reasons jsonb not null default '[]'::jsonb,
  -- The earliest moment the clock alone could change this row (an agent going quiet past the live time); null when only an event can.
  stale_at timestamptz,
  -- Goes up by one each time the row's state changes, so a reader can tell it moved.
  version integer not null default 1,
  computed_at timestamptz not null
);
create index item_now_stuck_idx on console.item_now (number) where stuck_fix is not null;
create index item_now_stale_idx on console.item_now (stale_at) where stale_at is not null;
alter table console.item_now enable row level security;
revoke all on console.item_now from public;

-- One row per allowlisted person: what their sidebar shows (src/http/sidebar.ts `readSidebar`), as JSON.
create table console.sidebar_now (
  -- The person's GitHub id and whether they are the owner, as the server keys their sidebar.
  person_key text primary key check (length(person_key) between 1 and 40),
  body jsonb not null,
  -- Which change it was worked out after: this process's boot and its count of changes. A row from before the newest change is not read.
  version text not null check (length(version) between 1 and 80),
  computed_at timestamptz not null
);
alter table console.sidebar_now enable row level security;
revoke all on console.sidebar_now from public;
