-- The version of the saved prompt an account's task runs (#6959).
--
-- The prompt each person saves on their scheduled task is now fixed lines
-- that name no kind and carry a version (PROMPT_VERSION in src/starts.ts).
-- A started session passes that version on get_start; the newest one
-- reported by a start made since the address was stored is kept here, so
-- an account's row says whether it runs the current prompt after any start,
-- not only a test. Cleared when the address is stored again, the same as
-- prompt_seen_at, since a new task may hold an older prompt.
alter table console.agent_start_addresses add column prompt_version integer check (prompt_version between 1 and 1000);
