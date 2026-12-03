# 20261203162609_minutes_action_item_messages.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `meeting_action_item_messages`, which records the action items of posted minutes that were sent as messages from the officer who posted them instead of becoming tasks (#6689).

## Promotion

- **Purpose**: a new, empty table keyed by `(meeting_id, item_key)`, so an item is sent once and never also suggested as a task. It names the channel and the message sent. RLS on, no policies: only the API reads it.
- **Checks**: `select count(*) from public.meeting_action_item_messages;` returns 0, and `select relrowsecurity from pg_class where relname = 'meeting_action_item_messages';` returns `t`.
- **Promoter notes**: additive; apply before the API that writes it (`POST /v1/meetings/{id}/post` with `send_messages`). An older API never reads it. Writes no data.

## Rollback

Worth reverting only with the API change: the table is new and nothing else reads it. Revert the API first, then run a forward migration
([playbook](../../db-rollback-playbook.md#decision-matrix)). Messages already sent stay; their items could be suggested as tasks again.

```sql
drop table if exists public.meeting_action_item_messages;
```
