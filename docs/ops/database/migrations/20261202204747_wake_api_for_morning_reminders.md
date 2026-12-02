# 20261202204747_wake_api_for_morning_reminders.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

The database wakes a sleeping API just before 09:00, 10:00 or 11:00 in a member's zone when a morning reminder is pending for them (#6213, #6123 slice 3). It builds on [20261127210946](20261127210946_wake_api_when_reminders_due.md), whose `wake-api-if-due` job calls `wake_api_if_due()`.

## Promotion

- **Purpose**:
  - `morning_work_pending(user, today, hour)`: true when one of these is pending for the member on their date `today`, without the claim its sweep writes once it sends:
    - a task with no time of day, due today or tomorrow (no `DUE_SOON` claim) or overdue within 7 days (no `OVERDUE` claim);
    - a recruitment follow-up due today (no `FOLLOW_UP` claim), or an owned open prospect that went stale in the last 7 days (no `STALE` claim), for a member of a chapter with recruitment on;
    - a birthday shared with a chapter that isn't canceled and has a public, unarchived birthday channel, not yet posted there;
    - at 09:00 on Sunday, a recap not yet claimed in a chapter that gets one.
  - `api_morning_work_due(now)`: true only within 5 minutes of a UTC hour boundary, and only when some member whose clock reads 09:00, 10:00 or 11:00 at that boundary has `morning_work_pending`. The zone is `time_zone`, then `quiet_hours_tz`, then New York, counting only names in `pg_timezone_names`.
  - `api_wake_due(now)`: `api_work_due`, then `api_morning_work_due`, each in its own exception block that turns an error into a warning naming the function.
  - `wake_api_if_due()` now calls `wake_api()` when `api_wake_due(now())` is true. The `pg_cron` job is unchanged.

  All service role only. Invoice reminders are left out while dues is a beta-off module (`BETA_OFF_MODULES`).
- **Checks**:
  - `select public.api_morning_work_due(date_trunc('hour', now(), 'UTC') + interval '56 minutes');` returns `t` or `f` without error. A probe at any other minute returns `f` before running the query, so it proves nothing.
  - `select public.api_wake_due(now());` returns without error.
  - A broken check doesn't fail the cron run: `cron.job_run_details` still reads `succeeded`. Look in the Postgres logs (dashboard → Logs → Postgres) for warnings starting `api_morning_work_due:` or `api_work_due:`. There should be none.
  - On staging, in the evening, assign yourself a task due the day after tomorrow, with no time of day, and make no other requests. The next morning, at 08:55 in your zone, `api_wake.poked_at` updates, the API boots, and the "Task due tomorrow" push arrives at 09:00. On a morning with nothing pending, `poked_at` doesn't move at 08:55.
- **Promoter notes**:
  - Needs 20261127184653 and 20261127210946 first. Order against the API doesn't matter: it changes only database functions.
  - It writes no rows. It replaces `wake_api_if_due()` in place, so the scheduled job picks up the new check on its next run.
  - Each wake costs staging about 2 cents (the instance's idle tail). Expect one per zone on a morning with something to send. A wake at 10:00 or 11:00 happens only for something still pending then. On production, at min 1, each one is a request it answers awake.

## Rollback

Revert if the morning check wakes staging on mornings with nothing to send (`api_wake.poked_at` moving at :55 with no push following), or if the Postgres logs show `api_morning_work_due:` warnings. Restoring slice 2's `wake_api_if_due()` stops these wakes and keeps every other one. Decision matrix: [playbook](../../db-rollback-playbook.md#decision-matrix).

```sql
create or replace function public.wake_api_if_due()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.api_work_due(now()) then
    perform public.wake_api();
  end if;
exception
  when others then
    raise warning 'wake_api_if_due: % (%)', sqlerrm, sqlstate;
end;
$$;
drop function if exists public.api_wake_due(timestamptz);
drop function if exists public.api_morning_work_due(timestamptz);
drop function if exists public.morning_work_pending(uuid, date, integer);
```
