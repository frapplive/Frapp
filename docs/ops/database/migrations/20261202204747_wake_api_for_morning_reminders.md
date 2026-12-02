# 20261202204747_wake_api_for_morning_reminders.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

The database wakes a sleeping API just before 09:00 in a member's zone when a morning reminder is pending for them (#6213, #6123 slice 3). It builds on [20261127210946](20261127210946_wake_api_when_reminders_due.md), whose `wake-api-if-due` job calls `wake_api_if_due()`.

## Promotion

- **Purpose**:
  - `push_local_time(at, time_zone, quiet_hours_tz)`: the wall-clock time at `at` in the zone a member's pushes use: `time_zone`, then `quiet_hours_tz`, then New York. A fixed UTC offset or a name the server can't read is skipped.
  - `morning_work_pending(user, today)`: true when one of these is pending for the member on their date `today`, without the claim its sweep writes once it sends:
    - a task with no time of day, due today or tomorrow (no `DUE_SOON` claim) or overdue within 7 days (no `OVERDUE` claim);
    - a recruitment follow-up due today (no `FOLLOW_UP` claim), or an owned open prospect gone stale (no `STALE` claim), in a chapter with recruitment on;
    - a birthday shared with a chapter that has a birthday channel, not yet posted there;
    - on Sunday, a recap not yet claimed in a chapter that gets one.
  - `api_morning_work_due(now)`: true only within 5 minutes of an hour boundary, and only when some member whose clock reads 09:00 at that boundary has `morning_work_pending`.
  - `wake_api_if_due()` now calls `wake_api()` when `api_work_due(now())` or `api_morning_work_due(now())` is true. The `pg_cron` job is unchanged.

  All service role only. Invoice reminders are left out while dues is a beta-off module (`BETA_OFF_MODULES`).
- **Checks**:
  - `select public.api_morning_work_due(now());` returns without error, `f` except at a `:55` run with morning work pending.
  - `select status, return_message from cron.job_run_details where command like '%wake_api_if_due%' order by start_time desc limit 1;` is `succeeded` after the next 5-minute mark.
  - On staging, assign yourself a task due tomorrow with no time of day, in the evening, and make no other requests. At 08:55 in your zone `api_wake.poked_at` updates, the API boots, and the "Task due tomorrow" push arrives at 09:00. With nothing pending, `poked_at` doesn't move at 08:55.
- **Promoter notes**:
  - Needs 20261127184653 and 20261127210946 first. Order against the API doesn't matter: it changes only database functions.
  - It writes no rows. It replaces `wake_api_if_due()` in place, so the scheduled job picks up the new check on its next run.
  - Each wake costs staging about 2 cents (the instance's idle tail): at most one per zone with pending work each morning. On production, at min 1, each one is a request it answers awake.

## Rollback

Revert if the morning check wakes staging on mornings with nothing to send (`api_wake.poked_at` at :55 beside `cron.job_run_details`), or if it errors. Restoring slice 2's `wake_api_if_due()` stops these wakes and keeps every other one. Decision matrix: [playbook](../../db-rollback-playbook.md#decision-matrix).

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
drop function if exists public.api_morning_work_due(timestamptz);
drop function if exists public.morning_work_pending(uuid, date);
drop function if exists public.push_local_time(timestamptz, text, text);
```
