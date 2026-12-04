-- Whether each registered phone draws its chat pushes itself (#6035).
--
-- An Android build with the app's own notification receiver
-- (`apps/mobile/modules/chat-push`) draws a chat push as a message from its
-- sender with their photo, but only when the push reaches its code: a
-- data-only FCM message. A notification message is drawn by Firebase while the
-- app is in the background and never does. A build without that receiver shows
-- nothing for a data-only message in the background, so the API sends one only
-- to a token whose phone said it can draw it. The phone sends the answer with
-- every register; anything that hasn't said, an older build or iOS, is false
-- and keeps today's push.
--
-- `not null default false`: a constant default is a catalog change on
-- Postgres 11 and later, with no table rewrite.
alter table public.push_tokens
  add column if not exists draws_chat_pushes boolean not null default false;
