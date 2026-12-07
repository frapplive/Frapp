# 20261207032918_chat_message_pinned_by.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `chat_messages.pinned_by`, the member who pinned a message, so the pinned list can name the pinner (#6449).

## Promotion

- **Purpose**: `chat_messages` gains a nullable `pinned_by uuid` with a foreign key to `users (id)`, `on delete set null`. The API sets it when a message is pinned and clears it on unpin. Pins made before this keep null. `activity_card_reads` is re-created with `pinned_by` and `link_preview` in its card columns, so an Activity card carries what a chat message read does (the function's arguments, grants and everything else are unchanged).
- **Checks**:
  - `select column_name, is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'chat_messages' and column_name = 'pinned_by';` returns one row, `YES`.
  - `select conname from pg_constraint where conname = 'chat_messages_pinned_by_fk';` returns one row.
  - `select count(*) from public.chat_messages where pinned_by is not null and not is_pinned;` is 0.
  - `select prosrc like '%m.pinned_by%' and prosrc like '%m.link_preview%' from pg_proc where proname = 'activity_card_reads';` is `t`.
- **Promoter notes**: Schema only, no data written. Promote before the API that reads the column (it selects `pinned_by` by name, so the old schema would fail every message read); an older API ignores the column. The ALTER takes an ACCESS EXCLUSIVE lock on `chat_messages` for one read-only scan (the foreign key's validation), and a SHARE ROW EXCLUSIVE lock on `users` for the same scan (writes to it wait, reads don't), so promote outside the chapters' busy evening hours, as `20261111170000_chat_message_flags` was.

## Rollback

Worth reverting only if the column itself causes trouble; the API that reads it must be rolled back first, since it selects the column by name. Who pinned each message since the migration is lost.

First re-create `activity_card_reads` without `m.pinned_by` (its body in this migration, less that one column; `m.link_preview` can stay), since the function selects the column by name. Then:

```sql
alter table public.chat_messages
  drop constraint if exists chat_messages_pinned_by_fk,
  drop column if exists pinned_by;
```
