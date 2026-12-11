-- Deleting a chat channel (#7719) cascades to every message in it, and for each
-- deleted message Postgres checks every foreign key that points at
-- `chat_messages(id)`. Four of those columns had no index leading with them,
-- so each check was a sequential scan of its whole table, once per message:
--
-- - `chat_messages.reply_to_id` (on delete set null): a full scan of
--   `chat_messages` per deleted message, so a channel's delete cost grew with
--   (messages in the channel) x (messages in the database).
-- - `chat_message_important_seen.message_id` (on delete cascade): its primary
--   key is `(user_id, message_id)`, which doesn't serve a lookup by message.
-- - `prediction_markets.message_id` (on delete set null).
-- - `chat_channels.background_message_id` (on delete set null): small today,
--   but direct messages are channel rows too, so it grows with the database.
--
-- `chapters.chat_background_message_id` stays unindexed: one row per chapter.
--
-- Measured on a seeded local database (54k messages, a 4k-message channel,
-- about a third of messages replies): the channel delete took 14.8 s, 10.6 s of
-- it in the `reply_to_id` check and 3.5 s in the important-seen check, past
-- the 8 s statement timeout PostgREST's `authenticator` login carries. With these indexes it takes well under a
-- second (numbers in the PR).
--
-- The reply, prediction and background indexes are partial on the not-null rows: the
-- foreign-key check looks up `= $1`, which never matches null, and most
-- messages aren't replies. Additive, no data change. Plain `create index`, as
-- the other index migrations here: Supabase applies each migration in a
-- transaction, where `concurrently` is refused.
create index if not exists idx_chat_messages_reply_to
  on public.chat_messages (reply_to_id)
  where reply_to_id is not null;

create index if not exists idx_chat_message_important_seen_message
  on public.chat_message_important_seen (message_id);

create index if not exists idx_prediction_markets_message
  on public.prediction_markets (message_id)
  where message_id is not null;

create index if not exists idx_chat_channels_background_message
  on public.chat_channels (background_message_id)
  where background_message_id is not null;
