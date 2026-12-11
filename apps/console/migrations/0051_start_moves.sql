-- Move a build paused at its account's usage limit to another account (#7732, plan 339).
--
-- agent_starts.moved_at: when a person moved the start off its account. A moved start is released too (released_at and
-- released_by_login, as Release writes them), so everything that counts running slots reads it as it did; moved_at is
-- what tells its session, on its next console call, to stop and push nothing (get_start and check_in refuse it).
-- agent_starts.moved_to_start_id: the start that took its work over, once the console started it; null while that
-- one waits in line for an account with room.
--
-- agent_queue.avoid_github_id and avoid_label: the account a moved build left. A row naming no account never goes back
-- there (starts.ts `choose`). The new row names the start it was moved from in requeued_from (0036), as a start put back
-- in line does.
--
-- Not foreign keys, as requeued_from (0036) and resumes_start (0040) are not: starts are pruned after 180 days while
-- queue rows outlive them, and a restore fills tables in name order. Row level security and grants stay as before.
alter table console.agent_starts add column moved_at timestamptz;
alter table console.agent_starts add column moved_to_start_id bigint;
alter table console.agent_starts add constraint agent_starts_moved_released check (moved_at is null or released_at is not null);
alter table console.agent_queue add column avoid_github_id bigint;
alter table console.agent_queue add column avoid_label text;
