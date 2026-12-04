# 20261204054340_chat_unread_counts_first_unread.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

`get_channel_unread_counts` also returns `first_unread_at`, when the first message its count counts was sent, so a thread can place its "New messages" line without paging back through imported history (#6660), and takes an optional `p_channel_id` to count one channel, for the stamp that opens a channel (#6081).

## Promotion

- **Purpose**: the function's result gains a fifth column, `first_unread_at timestamptz` (`min(created_at)` over the rows the unread count already reads; null when nothing is unread). It gains a third argument, `p_channel_id uuid default null` (one channel when given, every channel as before when not). Its body is otherwise 20261126001026's. The two-argument function is dropped and the three-argument one created, since `create or replace` can't change a result type and a new argument makes a new function; its grants are re-issued: execute for `service_role` only. Writes no rows.
- **Checks**: `select pg_get_function_result('public.get_channel_unread_counts(uuid,uuid,uuid)'::regprocedure);` ends in `first_unread_at timestamp with time zone)`; `select has_function_privilege('service_role', 'public.get_channel_unread_counts(uuid,uuid,uuid)', 'execute'), has_function_privilege('authenticated', 'public.get_channel_unread_counts(uuid,uuid,uuid)', 'execute');` is `t, f`; `GET /v1/channels/unread` still answers with the counts, now with `first_unread_at`.
- **Promoter notes**: apply before the API that reads the column. The API before it calls the function with its two named arguments, which the default fills, reads the other four columns by name and ignores this one, and clients without the field page back as they did, so the order only matters for the line. The API after it needs it: the stamp that opens a channel passes `p_channel_id`, and against the old function that read fails, answers `previous: null` and the stamp still lands. The drop and create run in the migration's one transaction, so no caller sees the function missing.

## Rollback

Not worth reverting on its own: an extra column breaks nothing. If it must go, a forward migration drops `get_channel_unread_counts(uuid, uuid, uuid)` and re-runs `20261126001026_chat_unread_counts_read_cursor.sql`'s `create function` and grant block ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)). The API then sends `first_unread_at: null`, and the clients page back for the line as before; its single-channel read for the opening stamp fails and answers `previous: null`, so a channel opened from a push draws no line again, and the stamp itself still lands.

```sql
drop function if exists public.get_channel_unread_counts(uuid, uuid, uuid);
-- then: the `create function public.get_channel_unread_counts` statement and
-- the revoke/grant block from 20261126001026_chat_unread_counts_read_cursor.sql,
-- verbatim.
```
