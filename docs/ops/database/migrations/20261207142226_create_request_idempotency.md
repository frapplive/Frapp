# 20261207142226_create_request_idempotency.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Gives `POST /v1/tasks`, `POST /v1/service-entries` and `POST /v1/events` an idempotency key, so a create sent again after its answer was lost writes nothing new (#3984).

## Promotion

- **Purpose**: `tasks`, `service_entries` and `events` each gain a nullable `client_message_id text` column and a partial unique index on `(chapter_id, client_message_id)` (`idx_tasks_create_dedupe`, `idx_service_entries_create_dedupe`, `idx_events_create_dedupe`). `create_task_series` gains a trailing `p_client_message_id text default null` and puts the key on the series' first copy in the same transaction.
- **Checks**: `select indexname from pg_indexes where indexname in ('idx_tasks_create_dedupe', 'idx_service_entries_create_dedupe', 'idx_events_create_dedupe');` returns three rows. `select pg_get_function_identity_arguments('public.create_task_series'::regproc);` ends in `p_client_message_id text`.
- **Promoter notes**: Apply before the API. An API still running the old code sends no key and calls `create_task_series` without the new argument, which the default covers; the new API writes the column, so it needs the migration first. Writes no data. The indexes cover only rows with a key, none of which exist yet, so they build at once.

## Rollback

Worth it only if the indexes refuse creates they shouldn't. Roll the API back first (the new API writes the columns), then a forward migration drops the indexes and columns and restores the previous `create_task_series` (the body in `20261126033214_task_extension_requests.sql`, with its grants).

```sql
drop function if exists public.create_task_series(uuid, uuid, text, text, uuid, int, text, text[], time, text, date, timestamptz, timestamptz, date, jsonb, boolean, text);
-- then re-create create_task_series exactly as 20261126033214 defines it, with its revokes and service_role grant
drop index if exists public.idx_tasks_create_dedupe;
drop index if exists public.idx_service_entries_create_dedupe;
drop index if exists public.idx_events_create_dedupe;
alter table public.tasks drop column if exists client_message_id;
alter table public.service_entries drop column if exists client_message_id;
alter table public.events drop column if exists client_message_id;
```
