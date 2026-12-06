# 20261206223750_scheduled_work_due.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

One read that names which of the API's every-minute jobs have anything due, so an idle minute costs one call instead of about eleven (#6061 step 5).

## Promotion

- **Purpose**: `public.scheduled_work_due(p_now, p_link_title_since, p_link_title_retry_before, p_link_title_max_attempts, p_google_calendar_states_before, p_corpus_fingerprint) returns text[]`: a stable, read-only, security-invoker SQL function whose result holds a job's key (`chat_timeouts`, `link_titles`, `meeting_date_reminders`, `chat_reminders`, `chat_scheduled_messages`, `google_calendar`, `google_drive_folders`, `google_drive_links`, `discord_imports`, `corpus_index`) when that job's own read would find something. `ScheduledWorkProbe` calls it once a tick. Execute is revoked from `public`, `anon` and `authenticated`, so only the service role runs it.
- **Checks**: `select public.scheduled_work_due(now(), now() - interval '30 days', now() - interval '1 hour', 3, now() - interval '1 day', 'x');` as the service role returns an array (on an idle database `{}`). `select has_function_privilege('authenticated', 'public.scheduled_work_due(timestamptz, timestamptz, timestamptz, integer, timestamptz, text)', 'execute');` returns `false`.
- **Promoter notes**: Apply before the API that calls it. An API whose probe can't find the function treats every job as due and reports `scheduled-work-probe` to Sentry each tick, so the order costs noise, not work. Writes no data.

## Rollback

Worth it only if the function itself misbehaves. Revert the API first (the probe then goes away with it), then drop the function with a forward migration. With the function gone and the new API still running, every job still runs each tick ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
drop function if exists public.scheduled_work_due(
  timestamptz, timestamptz, timestamptz, integer, timestamptz, text
);
```
