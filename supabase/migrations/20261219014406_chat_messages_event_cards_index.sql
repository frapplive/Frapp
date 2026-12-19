-- chat messages event cards index: an index on the event a live event card
-- names, for #8279.
--
-- An edit that leaves people out of an event turns its posted `kind:"event"`
-- cards into the event's record mention, so the snapshot of its name, times,
-- place and points stops showing to readers it no longer invites
-- (`findLiveEventCards`, `payload->>event_id` among the edited events').
-- Without this each such edit would scan the whole `chat_messages` table.
--
-- Partial on live event cards, a tiny share of messages, so the index stays
-- small and costs an ordinary message insert nothing. Plain `create index`,
-- as the other index migrations here: Supabase applies each migration in a
-- transaction, where `concurrently` is refused.
--
-- Promotion: additive, no data change; apply before or with the API that
-- reads it (the read works without it, only slower). Check it with
-- `select indexname from pg_indexes where indexname =
-- 'idx_chat_messages_event_cards';`.
-- Rollback: a later forward migration with
-- `drop index if exists public.idx_chat_messages_event_cards;`.

create index if not exists idx_chat_messages_event_cards
  on public.chat_messages ((payload ->> 'event_id'))
  where kind = 'event' and is_deleted = false;
