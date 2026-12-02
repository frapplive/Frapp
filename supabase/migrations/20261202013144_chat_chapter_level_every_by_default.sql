-- Every message becomes the chat level every member starts on (Paul's
-- decision, 2026-11-30, on top of #6375).
--
-- A member's chapter-wide row (scope 'chapter') now means:
--   no row      Every message, the default. Every channel the member can read
--               notifies on every message, unless they set that channel.
--   'all'       Every message, chosen explicitly (what #6375 stored). Read the
--               same as no row.
--   'default'   Each channel's default (new). What no row meant until now.
--   'mentions'  Mentions and DMs only (unchanged).
--
-- 'default' only means something on a chapter row, so the level CHECK is
-- split by scope. Channel and kind rows keep exactly the set they had. No row
-- is written: a member with no row moving to Every message is the decision.

alter table public.chat_notification_preferences
  drop constraint if exists chat_notification_preferences_level_check;

alter table public.chat_notification_preferences
  add constraint chat_notification_preferences_level_check
    check (
      (scope = 'chapter' and level in ('all', 'mentions', 'off', 'default'))
      or (scope <> 'chapter' and level in ('all', 'mentions', 'off'))
    ) not valid;

alter table public.chat_notification_preferences
  validate constraint chat_notification_preferences_level_check;
