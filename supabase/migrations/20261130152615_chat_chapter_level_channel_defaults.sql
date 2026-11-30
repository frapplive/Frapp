-- A real "Every message" chat level, and "Channel defaults" as its own stored
-- choice (Paul, 2026-11-30; changes #3840).
--
-- A member's chapter-wide row (scope 'chapter') now means:
--   no row      Every message: every ordinary channel whose default is
--               mentions acts as all. The default for every member.
--   'default'   Channel defaults: each channel at its officer-set or built-in
--               default (what "All messages" did before this).
--   'mentions'  Mentions and DMs only (unchanged).
--
-- 'default' is new and only means something on a chapter row, so the level
-- CHECK is split by scope. Channel and kind rows keep exactly the set they had.
-- No data is written: a member with no row moving to Every message is the
-- decision itself, and an existing 'mentions' row stays valid (staging held no
-- chapter rows on 2026-11-30).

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
