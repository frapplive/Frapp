-- Pacing the 5-hour window (#7467; Paul, 2026-12-09, the pacing page picked as
-- drawn): a start goes only to an account with room for it to finish
-- (src/pacing.ts). A row that finds no such room waits, and the owner's Start
-- now can always start it anyway.
--
-- room_confirm is what Start now asks while the row waits for room ("Burner
-- Account's 5-hour window may fill before its agents finish. … Start
-- anyway?"); null when it waits for anything else. pace_waived is set when the
-- owner pressed Start anyway: the runner then starts it in the account with the
-- most room. Only columns with defaults are added, so the release before still
-- boots on this schema.
alter table console.agent_queue add column room_confirm text check (char_length(room_confirm) <= 400);
alter table console.agent_queue add column pace_waived boolean not null default false;
