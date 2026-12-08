-- What happens after a press (#7182 part 1, src/presses.ts and src/queue.ts).
--
-- A start whose account did not pick it up (out of usage, or not picking up
-- starts) is released by the console and goes back in line by itself, so the
-- person who pressed never has to press again. The row it goes back as names
-- the start it replaces, which is how its status says "back in line" and how
-- a second pass knows not to put it back twice. Not a foreign key, as
-- start_id is not (0029): a restore fills tables in name order, and starts
-- older than the log's keep are deleted while the line keeps its rows.
alter table console.agent_queue add column requeued_from bigint;
create index agent_queue_requeued_from_idx on console.agent_queue (requeued_from) where requeued_from is not null;

-- When the console's copy first held a pull request's current head commit:
-- what makes a fix's status say "Pushed at …" (a new head after the fix was
-- started). Null until the copy reads a head it did not hold before.
alter table console.github_pulls add column head_seen_at timestamptz;
