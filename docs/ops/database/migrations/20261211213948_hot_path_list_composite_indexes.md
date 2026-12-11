# 20261211213948_hot_path_list_composite_indexes.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds three composite and partial indexes on `chat_messages`, `tasks`, and `notifications` and drops the two initial-schema prefix indexes they cover (`idx_tasks_chapter` and `idx_notifications_user_chapter`), so chapter bootstrap and core list queries serve ordered results directly from index order without scanning historical rows and sorting in memory (asked by Paul, 2026-12-11, #7757).

## Promotion

- **Asked by**: Paul (`@pdcarlson`), 2026-12-11, #7757.
- **Purpose**: adds three indexes matching the active filter and sort clauses in the hot-path repositories and drops the two redundant prefix indexes they cover:
  - `idx_chat_messages_channel_pinned` on `public.chat_messages (channel_id, pinned_at desc) where is_pinned = true and is_deleted = false` for `SupabaseChatMessageRepository.findPinnedByChannel` and `countPinnedByChannel` (unpinned inserts never touch it).
  - `idx_tasks_chapter_created_id` on `public.tasks (chapter_id, created_at desc, id desc)` for `SupabaseTaskRepository.findByChapter` / `listQuery`; drops `public.idx_tasks_chapter`.
  - `idx_notifications_user_chapter_created_id` on `public.notifications (user_id, chapter_id, created_at desc, id desc)` for `SupabaseNotificationRepository.findByUser`; drops `public.idx_notifications_user_chapter` so the hottest write table does not maintain two overlapping B-trees.
  Index only: no data or API contract changes.
- **Checks**: after `db push`, the first query returns three rows (`idx_chat_messages_channel_pinned` with its partial predicate) and the second returns zero rows:

  ```sql
  select indexname, indexdef from pg_indexes
   where schemaname = 'public'
     and indexname in (
       'idx_chat_messages_channel_pinned',
       'idx_tasks_chapter_created_id',
       'idx_notifications_user_chapter_created_id'
     )
   order by indexname;

  select indexname from pg_indexes
   where schemaname = 'public'
     and indexname in (
       'idx_tasks_chapter',
       'idx_notifications_user_chapter'
     );
  ```

- **Promoter notes**: schema only, no data written, any deploy order against the API. Supabase runs the entire migration file inside a single transaction block (where `concurrently` is refused), so **every lock acquired by a statement is held until the whole file commits** — writes to `chat_messages`, `tasks`, and `notifications` wait from the time each table's statement acquires its lock until the migration commits. Specifically, each `create index` takes a `SHARE` lock (blocking writes, allowing reads) with `notifications` built last so its lock window is shortest, and the two `drop index` statements run at the end right before commit, taking `ACCESS EXCLUSIVE` locks (blocking reads and writes) on `tasks` and `notifications` without holding them across any index build. The migration sets `set local lock_timeout = '5s'`, so it fails fast instead of queuing behind an open write and stalling later traffic; rerun it at a quiet moment if it times out. Schedule production promotion outside peak chapter evening hours.

## Rollback

Nothing depends on these indexes for correctness: the three list queries only fall back to scanning and sorting historical rows without them. Revert only if they cause a problem, with a forward migration that drops the three new indexes and restores the two initial-schema prefix indexes:

```sql
set local lock_timeout = '5s';

create index if not exists idx_tasks_chapter
  on public.tasks (chapter_id);
create index if not exists idx_notifications_user_chapter
  on public.notifications (user_id, chapter_id);

drop index if exists public.idx_chat_messages_channel_pinned;
drop index if exists public.idx_tasks_chapter_created_id;
drop index if exists public.idx_notifications_user_chapter_created_id;
```
