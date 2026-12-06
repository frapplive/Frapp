-- Accounts that stop picking up starts (#7087, src/starts.ts).
--
-- A start whose session never reaches the console leaves its account looking
-- free: nothing of it is at work, so the console kept choosing it first. These
-- columns record whether a start's session turned up, and when a build that
-- never did was given back so its plan waits again.

-- When the start's own session first reached the console: get_start for it,
-- or a check-in whose session link names its Claude session. Null on every
-- start made before this column, which is then judged by its account's
-- check-ins alone.
alter table console.agent_starts add column taken_at timestamptz;
-- When a build start that never checked in was given back: its outcome is
-- then 'failed' with reason 'never_picked_up', and its plan waits again. A
-- session that wakes later is refused on get_start, so it cannot build twice.
alter table console.agent_starts add column given_back_at timestamptz;
-- The starts no session has taken, read for every account on each choice.
create index agent_starts_untaken_idx on console.agent_starts (account_github_id, account_label, created_at) where taken_at is null;

-- The build that never ran, on a plan's card opened again by the give-back,
-- so the card can say what happened. Not a foreign key: starts are removed
-- after the log's keep, and the card outlives them.
alter table console.agent_cards add column returned_start bigint;
