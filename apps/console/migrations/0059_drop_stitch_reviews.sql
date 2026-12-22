-- The console's Stitch track is gone (#8328; Paul, 2026-12-19): Stitch pull requests are reviewed in the Frapp
-- Suggestions project in Claude, not from the Work page, so the lanes, the review starts and who may write go.
-- Drops the three tables of 0052, the review starts and their line rows, and `review` from the start kinds.
drop table if exists console.stitch_pulls;
drop table if exists console.stitch_reviews;
drop table if exists console.repo_writers;
delete from console.agent_queue where kind = 'review';
delete from console.agent_starts where kind = 'review';
alter table console.agent_starts drop constraint agent_starts_kind_check;
alter table console.agent_starts add constraint agent_starts_kind_check check (kind in ('test', 'plan', 'build', 'answer', 'chore', 'investigate', 'resume', 'job'));
alter table console.agent_queue drop constraint agent_queue_kind_check;
alter table console.agent_queue add constraint agent_queue_kind_check check (kind in ('plan', 'build', 'answer', 'chore', 'investigate', 'resume', 'job'));
