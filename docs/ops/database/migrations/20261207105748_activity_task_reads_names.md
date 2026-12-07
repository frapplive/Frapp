# 20261207105748_activity_task_reads_names.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Replaces `activity_task_reads` with the same function plus one key, `names`: the display name of every assignee and creator on the lists it returns, so Activity no longer reads `users` by id in a second, serial request on every load (#6061 step 2).

## Promotion

- **Purpose**: `create or replace` of `public.activity_task_reads(uuid, uuid, boolean, timestamptz, integer) returns jsonb`, same signature, same `stable`, `security invoker`, service-role-only grants (re-applied). The result gains `names`, an array of `{ id, display_name }` over the assignees and creators of `own`, `waiting`, `made` and `singles`; every other key is unchanged. No table changes, and no rows written.
- **Checks**: `select public.activity_task_reads(gen_random_uuid(), gen_random_uuid(), true, now(), 25) -> 'names';` is `[]`; `apps/api/test/integration/task-groups.integration-spec.ts` passes against the stack; `select has_function_privilege('authenticated', 'public.activity_task_reads(uuid,uuid,boolean,timestamptz,integer)', 'execute');` is `f`; Activity opens for an officer with tasks and names who each task is for and from.
- **Promoter notes**: order against the API doesn't matter. The API uses `names` when present and reads the names itself when it isn't, and the previous API ignores the new key.

## Rollback

Rarely worth it: the change only adds a key. If needed, re-apply the function from `20261129185300_activity_task_reads_items_total.sql` in a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)); the API falls back to its own names read.

```sql
-- the `create or replace function public.activity_task_reads(...)` body and
-- grants from 20261129185300_activity_task_reads_items_total.sql, unchanged
```
