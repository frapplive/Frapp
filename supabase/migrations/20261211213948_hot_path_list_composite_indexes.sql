-- Hot-path composite and partial indexes for chapter bootstrap and core list
-- views. Three core tables lacked indexes matching their active filter + sort
-- clauses, causing per-user, per-channel, and per-chapter heap scans plus
-- in-memory sorts as multi-semester chapter history grows:
--
-- - `chat_messages`: `SupabaseChatMessageRepository.findPinnedByChannel` and
--   `countPinnedByChannel` filter on `(channel_id, is_pinned = true,
--   is_deleted = false)` and order by `pinned_at desc`. Only a tiny fraction
--   of messages in a channel are pinned, so a partial index keeps reads tiny
--   even in channels with thousands of historical messages, and unpinned
--   inserts never touch it.
-- - `tasks`: `SupabaseTaskRepository.findByChapter` / `listQuery` filters on
--   `chapter_id` and serves keyset-paginated pages ordered by
--   `(created_at desc, id desc)`. Replaces the initial schema's single-column
--   `idx_tasks_chapter` on `(chapter_id)`, whose prefix it covers.
-- - `notifications`: `SupabaseNotificationRepository.findByUser` filters on
--   `(user_id, chapter_id)` and orders by `(created_at desc, id desc)` with a
--   bounded limit. Replaces the initial schema's `idx_notifications_user_chapter`
--   on `(user_id, chapter_id)`, whose prefix it covers, avoiding maintaining
--   two B-trees on the hottest write table.
--
-- Locks: Supabase applies the entire migration file inside a single
-- transaction block (where PostgreSQL rejects `concurrently`), so every lock
-- acquired here is held until the whole file commits. Each `create index`
-- takes a `SHARE` lock (blocking writes, allowing reads), and each `drop index`
-- takes an `ACCESS EXCLUSIVE` lock (blocking reads and writes). We set
-- `lock_timeout = '5s'` so lock acquisition fails fast rather than queuing
-- behind an open write and stalling later traffic, build the `notifications`
-- index last so the hottest write table holds its lock for the shortest window,
-- and drop the two covered prefix indexes at the end right before commit so
-- their `ACCESS EXCLUSIVE` locks are not held across any index build.

set local lock_timeout = '5s';

create index if not exists idx_chat_messages_channel_pinned
  on public.chat_messages (channel_id, pinned_at desc)
  where is_pinned = true and is_deleted = false;

create index if not exists idx_tasks_chapter_created_id
  on public.tasks (chapter_id, created_at desc, id desc);

create index if not exists idx_notifications_user_chapter_created_id
  on public.notifications (user_id, chapter_id, created_at desc, id desc);

drop index if exists public.idx_tasks_chapter;
drop index if exists public.idx_notifications_user_chapter;
