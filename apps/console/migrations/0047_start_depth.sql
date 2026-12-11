-- Starting an agent at a chosen depth (#7010): standard or deep.
--
-- Anthropic's fire request takes only `text`, and the model and effort belong
-- to the saved task, so a deep start fires a second saved task in the same
-- Claude account, one its person set up on a stronger model. An account keeps
-- one start address per depth; every address stored before this is the
-- standard one, and its sealed token opens exactly as before (starts.ts
-- `boundTo` binds a deep token to its depth as well, so the two cannot be
-- swapped).
--
-- agent_starts.depth is the task a start fired. agent_queue.depth is what the
-- asker picked, null for the kind's own default (a build: its plan's
-- recommendation). agent_plans.depth is the depth a plan recommends for its
-- build, null for standard.
--
-- Only columns with defaults or that may be null are added, so the release
-- before still boots on this schema, and starts as before while no deep task
-- is stored. Rolled back after one is, it reads two address rows for that
-- account: its row is listed twice, a start may pick the deep row and fail as
-- token_unreadable, and its setup's last step errors. Delete the deep rows
-- (`delete from console.agent_start_addresses where depth = 'deep'`) before
-- rolling back past this migration. Its storing of an address (`on conflict
-- (github_id, label)`) is refused either way once the key widens.
alter table console.agent_start_addresses add column depth text not null default 'standard' check (depth in ('standard', 'deep'));
alter table console.agent_start_addresses drop constraint agent_start_addresses_pkey;
alter table console.agent_start_addresses add primary key (github_id, label, depth);

alter table console.agent_starts add column depth text not null default 'standard' check (depth in ('standard', 'deep'));
alter table console.agent_queue add column depth text check (depth in ('standard', 'deep'));
alter table console.agent_plans add column depth text check (depth in ('standard', 'deep'));
