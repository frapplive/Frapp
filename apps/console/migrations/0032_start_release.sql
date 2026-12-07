-- Releasing a start's queue slot (#7353, src/queue.ts `release`).
--
-- A start whose session never turned up, or went silent, holds its slot until
-- the queue's own timeout. The Queue page's Release frees it at once: the
-- start stops counting as running and the next row in line takes the slot.
-- Nothing on GitHub is touched (the branch and its pull request stay), and a
-- session of it that calls again carries on as before.

-- When someone released it; null while it was never released. A released
-- start holds no slot, whatever its session says.
alter table console.agent_starts add column released_at timestamptz;
-- Who released it, by GitHub login, as the audit row says too.
alter table console.agent_starts add column released_by_login text;
