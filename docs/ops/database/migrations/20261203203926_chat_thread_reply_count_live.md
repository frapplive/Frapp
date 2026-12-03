# 20261203203926_chat_thread_reply_count_live.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Makes a message thread's `thread_reply_count` count only replies that aren't deleted, so a thread card and its divider count only the replies drawn (#6504).

## Promotion

- **Purpose**: two trigger functions on `chat_messages` (`chat_messages_count_thread_reply_delete` on an `is_deleted` change of a reply, `chat_messages_count_thread_reply_purge` on a live reply's row being deleted) keep each parent's count, never below 0. A backfill recomputes every parent's count from its replies that aren't deleted, writing only parents whose count is wrong.
- **Checks**: `select count(*) from public.chat_messages p where p.thread_root_id is null and p.thread_reply_count <> (select count(*) from public.chat_messages r where r.thread_root_id = p.id and not r.is_deleted);` returns 0, and `select tgname from pg_trigger where tgname like 'chat_messages_thread_reply_count_%';` lists both triggers.
- **Promoter notes**: no API change needed; both clients already read a count of 0 as no thread. The backfill writes data on staging, where Paul's chapter lives: it changes only `thread_reply_count` on parents whose count is wrong, never a message, and each such parent's update echoes to open clients. Tested by hand on Postgres 16 with a minimal table: backfill, delete, a repeated delete, undelete, purge of a live and a deleted reply, and a re-run.

## Rollback

Worth reverting only if the count misbehaves. A forward migration drops the triggers; counts then stay as they are and go up only, as before
([playbook](../../db-rollback-playbook.md#decision-matrix)). The backfilled counts are correct and need no undo.

```sql
drop trigger if exists chat_messages_thread_reply_count_delete on public.chat_messages;
drop trigger if exists chat_messages_thread_reply_count_purge on public.chat_messages;
drop function if exists public.chat_messages_count_thread_reply_delete();
drop function if exists public.chat_messages_count_thread_reply_purge();
```
