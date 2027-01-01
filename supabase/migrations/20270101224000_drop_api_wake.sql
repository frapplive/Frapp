-- The database stops waking the API (#8998, part 1).
--
-- Staging's API used to sleep, so the database sent it a request when a chat
-- message arrived or a reminder came due. Staging is gone, production always
-- keeps one copy running, and the API no longer writes its address to
-- `api_wake`. So all of that goes: the trigger on `chat_messages`, the two
-- scheduled jobs (the second only trimmed the first one's log), the functions and
-- the table. `scheduled_work_due` and `chat_push_unclaimed_messages` stay, because
-- the API reads them. So do the extensions: nothing else here uses them, and
-- removing one is not this change.
--
-- Promotion: any order against the API. One from before #9508 writes its address
-- to `api_wake` as it starts; without the table it reports that write as failed
-- and runs as before. Deletes the one row of `api_wake` and nothing anyone wrote.
-- This returns no rows afterwards:
--   select proname from pg_proc where proname in ('wake_api', 'api_wake_due');
-- Rollback: a forward migration that re-runs 20261127184653, 20261127210946,
-- 20261202204747, and `api_work_due` from 20261225215802. An API from before
-- #9508 would have to run too, because this one doesn't write its address.

-- By name, and only where it exists: `cron.unschedule` raises on a job that
-- isn't there, and the databases CI replays this on have no pg_cron.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid)
       from cron.job
      where jobname in ('wake-api-if-due', 'purge-cron-run-details');
  end if;
end
$$;

-- Dropping the trigger needs `chat_messages` to itself for a moment, and while it
-- waits every chat read and send waits behind it. Give up after 5 seconds.
set local lock_timeout = '5s';

drop trigger if exists chat_messages_wake_api on public.chat_messages;

drop function if exists public.chat_messages_wake_api();
drop function if exists public.wake_api_if_due();
drop function if exists public.wake_api();
drop function if exists public.api_wake_due(timestamptz);
drop function if exists public.api_morning_work_due(timestamptz);
drop function if exists public.morning_work_pending(uuid, date, integer);
drop function if exists public.api_work_due(timestamptz);

drop table if exists public.api_wake;
