# 20261129185300_activity_task_reads_items_total.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Replaces `activity_task_reads` with the same function plus one key, `items_total`: how many unfinished things the caller assigned, counted before the 25-row cap, so Activity's "Tasks you assigned" count is true past 25 (#6253, part of #5520). `singles` also stops including tasks the caller gave themselves, which every client already dropped after the read, so they no longer use up its 25 slots.

## Promotion

- **Purpose**: `create or replace` of `public.activity_task_reads(uuid, uuid, boolean, timestamptz, integer) returns jsonb`, same signature, same `stable`, `security invoker`, service-role-only grants (re-applied). The result gains `items_total` (a number), and `singles` leaves out tasks whose assignee is the caller; every other key is unchanged. No table changes, and no rows written.
- **Checks**: `select public.activity_task_reads(gen_random_uuid(), gen_random_uuid(), true, now(), 25) ? 'items_total';` is `t`; `apps/api/test/integration/task-groups.integration-spec.ts` passes against the stack; `select has_function_privilege('authenticated', 'public.activity_task_reads(uuid,uuid,boolean,timestamptz,integer)', 'execute');` is `f`; Activity opens for an officer with tasks.
- **Promoter notes**: order against the API doesn't matter. The API reads `items_total` when present and counts the rows it got when it isn't, and the previous API ignores the new key; its clients already dropped the self-assigned singles this stops serving.

## Rollback

Rarely worth it: the change only adds a count. If needed, revert the API first, then re-apply the function from `20261128043840_activity_task_reads.sql` in a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)).

```sql
-- the `create or replace function public.activity_task_reads(...)` body and
-- grants from 20261128043840_activity_task_reads.sql, unchanged
```
