-- Where an issue stands among its siblings, and what GitHub says blocks it
-- (#7181, src/github-copy.ts and facts.ts `blockedBy`).
--
-- The Roadmap offers an epic's next step in the order its sub-issues are
-- listed on GitHub (an epic lists its stages in order), and never offers an
-- issue something still open blocks. Neither fact is on an issue's own row in
-- GitHub's list: the copy reads an epic's sub-issues, and an issue's "blocked
-- by" links, only when the issue's summary says it has some.

-- Its 1-based place in its parent's sub-issue list; null until the parent's list is read.
alter table console.github_items add column sub_position integer;
-- The issues GitHub's issue-dependency links say block it, open or closed. A body's "Blocked by #N" line is read from the body itself.
alter table console.github_items add column blocked_by jsonb not null default '[]'::jsonb;
