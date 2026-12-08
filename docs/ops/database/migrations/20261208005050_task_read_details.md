# 20261208005050_task_read_details.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `task_read_details`, one read of everything a task read attaches to its rows, so `GET /v1/tasks`, one task's read and a task write's answer stop making up to 13 more PostgREST requests, five of them repeated per 100 tasks (#5746).

## Promotion

- **Purpose**: new function `public.task_read_details(uuid, uuid[]) returns jsonb`, `stable`, `security invoker`, service role only. For the chapter's tasks among the ids it returns `subtasks`, `photos`, `series`, `groups`, `copy_states`, `claimed_from`, `extensions` (the newest request for more time on each task) and `names` (the live names of the tiers, roles and chapter groups the tasks follow or their groups went to). No table changes, and no rows written.
- **Checks**: `select public.task_read_details(gen_random_uuid(), array[]::uuid[]);` returns every key as `[]`; `select has_function_privilege('authenticated', 'public.task_read_details(uuid,uuid[])', 'execute');` is `f`; `apps/api/test/integration/task-read-details.integration-spec.ts` passes against the stack; the Tasks board opens with its subtasks, photos, repeats and group progress.
- **Promoter notes**: apply before the API that calls it (the staging and production pipelines already run migrations first). The previous API never calls the function, so it can land early. An API on this change against a database without it fails every task read.

## Rollback

Rarely worth it: the function only reads. Roll the API back first, since this change's API needs the function; then drop it in a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)).

```sql
drop function if exists public.task_read_details(uuid, uuid[]);
```
