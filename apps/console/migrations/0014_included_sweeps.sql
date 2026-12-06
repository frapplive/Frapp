-- The merged pull requests the console has swept for what they already
-- included (#6923, src/close-included.ts). When a pull request merges, every
-- open pull request on the same base whose head commit the merged head holds
-- is closed with one comment. A row here means that merge's sweep finished:
-- every open pull request on its base was compared, and `closed` names the
-- ones it closed. A sweep that did not finish leaves no row, so the next pass
-- does it again; a close happens at most once, so doing it again is safe.
--
-- It can be worked out again from the copy of GitHub, so the nightly backup
-- leaves it out (src/backup.ts). Row level security on, no policy and no
-- grant, as on every console table.
create table console.included_sweeps (
  pull integer primary key,
  swept_at timestamptz not null,
  closed integer[] not null default '{}'
);
alter table console.included_sweeps enable row level security;
revoke all on console.included_sweeps from public;
