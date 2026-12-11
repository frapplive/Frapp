-- Hot-path composite and partial indexes for chapter bootstrap and core list
-- views. Four core tables lacked indexes matching their active filter + sort
-- clauses, causing per-user, per-channel, and per-chapter heap scans plus
-- in-memory sorts as multi-semester chapter history grows:
--
-- - `notifications`: `SupabaseNotificationRepository.findByUser` filters on
--   `(user_id, chapter_id)` and orders by `(created_at desc, id desc)` with a
--   bounded limit. Existing `idx_notifications_user_chapter` lacks the sort
--   keys, forcing a heap scan and top-N sort over all historical notifications.
-- - `chat_messages`: `SupabaseChatMessageRepository.findPinnedByChannel` and
--   `countPinnedByChannel` filter on `(channel_id, is_pinned = true,
--   is_deleted = false)` and order by `pinned_at desc`. Only a tiny fraction
--   of messages in a channel are pinned, so a partial index keeps reads tiny
--   even in channels with thousands of historical messages.
-- - `tasks`: `SupabaseTaskRepository.findByChapter` / `listQuery` filters on
--   `chapter_id` (and optionally `assignee_id`) and serves keyset-paginated
--   pages ordered by `(created_at desc, id desc)`. Existing `idx_tasks_chapter`
--   and `idx_tasks_assignee` are single-column indexes without the sort keys.
-- - `events`: `SupabaseEventRepository.findByChapter` filters on `chapter_id`
--   and orders by `(start_time asc, id asc)`. Existing `idx_events_chapter`
--   lacks the sort keys (keep `idx_events_start_time` and `idx_events_end_time`
--   intact for scheduled sweeps).
--
-- Additive, index-only migration with no data or behavioral changes. Uses plain
-- `create index if not exists` (matching the other index migrations here):
-- Supabase applies each migration file inside a transaction block, where
-- PostgreSQL rejects `create index concurrently`.

create index if not exists idx_notifications_user_chapter_created_id
  on public.notifications (user_id, chapter_id, created_at desc, id desc);

create index if not exists idx_chat_messages_channel_pinned
  on public.chat_messages (channel_id, pinned_at desc)
  where is_pinned = true and is_deleted = false;

create index if not exists idx_tasks_chapter_created_id
  on public.tasks (chapter_id, created_at desc, id desc);

create index if not exists idx_tasks_chapter_assignee_created_id
  on public.tasks (chapter_id, assignee_id, created_at desc, id desc);

create index if not exists idx_events_chapter_start_id
  on public.events (chapter_id, start_time, id);
