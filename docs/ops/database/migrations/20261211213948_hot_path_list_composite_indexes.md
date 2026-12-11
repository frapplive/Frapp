# 20261211213948_hot_path_list_composite_indexes.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds five additive composite and partial indexes on `notifications`, `chat_messages`, `tasks`, and `events` so chapter bootstrap and core list queries serve ordered results directly from index order without scanning historical rows and sorting in memory.

## Promotion

- **Purpose**: adds five indexes matching the active filter and sort clauses in the hot-path repositories:
  - `idx_notifications_user_chapter_created_id` on `public.notifications (user_id, chapter_id, created_at desc, id desc)` for `SupabaseNotificationRepository.findByUser`.
  - `idx_chat_messages_channel_pinned` on `public.chat_messages (channel_id, pinned_at desc) where is_pinned = true and is_deleted = false` for `SupabaseChatMessageRepository.findPinnedByChannel` and `countPinnedByChannel`.
  - `idx_tasks_chapter_created_id` on `public.tasks (chapter_id, created_at desc, id desc)` for chapter-wide `SupabaseTaskRepository.findByChapter` / `listQuery`.
  - `idx_tasks_chapter_assignee_created_id` on `public.tasks (chapter_id, assignee_id, created_at desc, id desc)` for assignee-filtered `SupabaseTaskRepository.findByChapter` / `listQuery`.
  - `idx_events_chapter_start_id` on `public.events (chapter_id, start_time, id)` for `SupabaseEventRepository.findByChapter`.
  Existing indexes (including `idx_events_start_time` and `idx_events_end_time` for scheduled sweeps) stay untouched. Index only: no data or API contract changes.
- **Checks**: after `db push`, this returns five rows and `idx_chat_messages_channel_pinned` carries its partial predicate:

  ```sql
  select indexname, indexdef from pg_indexes
   where schemaname = 'public'
     and indexname in (
       'idx_notifications_user_chapter_created_id',
       'idx_chat_messages_channel_pinned',
       'idx_tasks_chapter_created_id',
       'idx_tasks_chapter_assignee_created_id',
       'idx_events_chapter_start_id'
     )
   order by indexname;
  ```

- **Promoter notes**: schema only, no data written, any deploy order against the API. Uses plain `create index if not exists` because Supabase runs each migration inside a transaction block where `concurrently` is refused. Each non-concurrent index build takes a brief `SHARE` lock (blocking writes, allowing reads) on its target table while building; schedule production promotion outside peak chapter evening hours.

## Rollback

Nothing depends on these indexes for correctness: the five list queries only fall back to scanning and sorting historical rows without them. Revert only if they cause a problem, with a forward migration:

```sql
drop index if exists public.idx_notifications_user_chapter_created_id;
drop index if exists public.idx_chat_messages_channel_pinned;
drop index if exists public.idx_tasks_chapter_created_id;
drop index if exists public.idx_tasks_chapter_assignee_created_id;
drop index if exists public.idx_events_chapter_start_id;
```
