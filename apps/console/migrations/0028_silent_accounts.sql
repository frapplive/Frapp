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
-- Starts made before this column whose session is known to have called
-- get_start: an answer or an investigation is bound to it, and a test made
-- before its account's task was seen calling get_start did. Left null, each
-- would read as a start never picked up. (The account index from 0004 serves
-- the reads of this column; a partial index would hold nearly every row.)
update console.agent_starts set taken_at = created_at where bound_session is not null;
update console.agent_starts s set taken_at = s.created_at from console.agent_start_addresses a
  where s.taken_at is null and s.kind = 'test' and a.github_id = s.account_github_id and a.label = s.account_label
  and a.prompt_seen_at is not null and s.created_at <= a.prompt_seen_at and s.created_at >= a.set_at;

-- The build that never ran, on a plan's card opened again by the give-back,
-- so the card can say what happened. Not a foreign key: starts are removed
-- after the log's keep, and the card outlives them.
alter table console.agent_cards add column returned_start bigint;
