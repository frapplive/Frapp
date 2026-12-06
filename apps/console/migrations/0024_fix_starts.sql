-- "Fix conflicts" and "Fix CI" on a pull request (#7052, src/fixes.ts).
--
-- A person's press on a pull request that conflicts with main or has failed
-- checks starts an agent with no plan and no card: the press is the yes.
-- That start is the kind 'chore'. Its `issue` holds the pull request's
-- number, so check_in, the live rows and the notice line read it unchanged.
alter table console.agent_starts drop constraint agent_starts_kind_check;
alter table console.agent_starts add constraint agent_starts_kind_check check (kind in ('test', 'plan', 'build', 'answer', 'chore'));
-- What the chore does: settle conflicts, fix failed checks, or both (conflicts first).
alter table console.agent_starts add column job text check (job is null or job in ('fix_conflicts', 'fix_ci', 'fix_both'));
-- Whether its agent may queue the pull request: only when the person who pressed opened it or asked for it.
alter table console.agent_starts add column may_queue boolean;
-- A chore always says its job, and nothing else has one.
alter table console.agent_starts add constraint agent_starts_chore_job check ((kind = 'chore') = (job is not null));
