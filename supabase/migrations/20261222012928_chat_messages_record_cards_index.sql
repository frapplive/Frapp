-- chat messages record cards index: an index on the task, points and event
-- cards, for #8546.
--
-- Deleting an account rewrites the member's name on those cards
-- (`anonymize_user`), and nothing indexed them, so each deletion read every
-- chat message of every chapter. Two on production took 4.4 s and 2.1 s
-- (2026-12-20 and 21), and each set off the database latency alert (#8177).
-- The function is unchanged: each arm of its `where` names one of these three
-- kinds, so Postgres can use the index as it is. A fourth kind added there
-- needs adding here, or the whole-table read comes back.
--
-- Partial on those cards, a small share of messages, so an ordinary message
-- insert costs nothing. Plain `create index`, as the other index migrations
-- here: Supabase applies each migration in a transaction, where
-- `concurrently` is refused.
--
-- Promotion: additive, no data change, any order against the API. Check it
-- with `select indexname from pg_indexes where indexname =
-- 'idx_chat_messages_record_cards';`.
-- Rollback: a later forward migration with
-- `drop index if exists public.idx_chat_messages_record_cards;`.

create index if not exists idx_chat_messages_record_cards
  on public.chat_messages (kind)
  where kind in ('task', 'points', 'event');
