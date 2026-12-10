-- Running rows on Work show how far a build is (#7467; Paul, 2026-12-10, picked as drawn on the top bar and running rows
-- page): an agent says which part of its plan it is on when it checks in, as "step 3 of 6" with a few words naming it.
--
-- The three columns are what the latest check-in said; a check-in that leaves them out keeps them while the session stays
-- on the same issue, and a move to another issue clears them. Only columns that may be null are added, so the release
-- before still boots on this schema.
alter table console.agent_sessions
  add column step smallint,
  add column steps smallint,
  add column step_name text check (char_length(step_name) between 1 and 80),
  add constraint agent_sessions_step check ((step is null) = (steps is null) and (step is null or (step between 1 and 99 and steps between step and 99)));
