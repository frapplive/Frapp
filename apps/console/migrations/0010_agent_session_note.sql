-- What a blocked agent says it is waiting for (#6875): one line that check_in
-- takes with its state, shown after "Blocked" on the agent's row, so the
-- reason is on a page a person reads. Checked by the server (src/tools.ts)
-- before it is stored: one line, at most 200 characters, and never something
-- shaped like a token or a key (src/secret-shapes.ts). Null when the last
-- check-in said nothing.
alter table console.agent_sessions add column note text check (note is null or char_length(note) <= 200);
