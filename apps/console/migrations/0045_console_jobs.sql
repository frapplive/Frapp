-- Scheduled jobs (#7584, Paul 2026-12-10): the console starts an agent on a schedule, in whichever account has room,
-- instead of a Claude scheduled task in one account. The first job is backlog grooming (src/jobs.ts).
--
-- console.jobs holds the owner's settings for each job the code knows (jobs.ts JOBS): whether it is on, the days and
-- the time it runs in the owner's time zone (day.ts ZONE, so daylight saving moves it with the clock), and the latest
-- due time the scheduler has dealt with. A job with no row is off, at its default days and time: nothing is seeded,
-- because a restore only fills empty tables (backup.ts), and a deploy must start nothing by itself.
create table console.jobs (
  slug text primary key check (slug ~ '^[a-z][a-z-]{1,39}$'),
  enabled boolean not null default false,
  -- 0 (Sunday) to 6; an empty list is every day.
  weekdays smallint[] not null default '{}' check (weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  -- Minutes after midnight in the owner's time zone.
  at_minute integer not null check (at_minute between 0 and 1439),
  -- The newest due time the scheduler has queued or skipped: a due time at or before it is never queued again.
  last_due_at timestamptz,
  -- Why the newest due time was skipped, when it was (the run before was still going); null once one is queued.
  note text check (char_length(note) <= 400),
  set_by_login text,
  set_at timestamptz
);
alter table console.jobs enable row level security;
revoke all on console.jobs from public;

-- A job's run is a start of its own kind, carrying the job it runs and the due time it was queued for. `job` was taken
-- by a fix's job (0024), so the column is `scheduled_job`. None is a foreign key, as the other start columns are not.
alter table console.agent_starts drop constraint agent_starts_kind_check;
alter table console.agent_starts add constraint agent_starts_kind_check check (kind in ('test', 'plan', 'build', 'answer', 'chore', 'investigate', 'resume', 'job'));
alter table console.agent_starts add column scheduled_job text;
alter table console.agent_starts add column due_at timestamptz;
alter table console.agent_starts add constraint agent_starts_scheduled_job check ((kind = 'job') = (scheduled_job is not null));
-- When the console commented this run's record on the heartbeat issue (jobs.ts `recordRuns`); null until it has.
alter table console.agent_starts add column run_recorded_at timestamptz;

alter table console.agent_queue drop constraint agent_queue_kind_check;
alter table console.agent_queue add constraint agent_queue_kind_check check (kind in ('plan', 'build', 'answer', 'chore', 'investigate', 'resume', 'job'));
alter table console.agent_queue add column scheduled_job text;
alter table console.agent_queue add column due_at timestamptz;
alter table console.agent_queue add constraint agent_queue_scheduled_job check ((kind = 'job') = (scheduled_job is not null));
-- One row per job and due time, whatever two console instances or a restart do. Run now has no due time, and a row put
-- back in line because its account did not pick it up (queue.ts `requeueUntaken`) carries the due time of the one it replaces.
create unique index agent_queue_job_due_idx on console.agent_queue (scheduled_job, due_at) where scheduled_job is not null and due_at is not null and requeued_from is null;
-- The record sweep reads the job runs it has not recorded.
create index agent_starts_job_unrecorded_idx on console.agent_starts (created_at) where kind = 'job' and run_recorded_at is null;
