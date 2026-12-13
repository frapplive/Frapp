-- Mute a channel for a while (#7833; Paul asked on 2026-12-10 and 12-13):
-- "Mute for 1 hour", "for 8 hours", "for a day" from a channel's menu.
--
-- One nullable column on `chat_notification_preferences`: `muted_until`, set
-- only on a channel row. While it is in the future the channel is `off` for
-- that member, whatever the row's `level` says; once it passes, `level`
-- speaks again, so the mute ends by itself with nothing to clean up.
--
-- A channel the member had not set ("Follow my setting", no row) still needs
-- a row to hold the time. That row stores `level = 'default'`, which on a
-- channel row means "no choice of my own": `resolveLevelWithSource`
-- (apps/api/src/application/services/push-rules.ts) reads past it to the
-- kind, chapter-wide and channel defaults, exactly as if there were no row.
-- `default` is allowed on a channel row only beside a `muted_until`, so a
-- plain channel row keeps exactly the levels it had.

alter table public.chat_notification_preferences
  add column if not exists muted_until timestamptz;

alter table public.chat_notification_preferences
  drop constraint if exists chat_notif_prefs_muted_until_channel_only;

alter table public.chat_notification_preferences
  add constraint chat_notif_prefs_muted_until_channel_only
    check (muted_until is null or scope = 'channel') not valid;

alter table public.chat_notification_preferences
  validate constraint chat_notif_prefs_muted_until_channel_only;

alter table public.chat_notification_preferences
  drop constraint if exists chat_notification_preferences_level_check;

alter table public.chat_notification_preferences
  add constraint chat_notification_preferences_level_check
    check (
      (scope = 'chapter' and level in ('all', 'mentions', 'off', 'default'))
      or (scope = 'channel' and (
        level in ('all', 'mentions', 'off')
        or (level = 'default' and muted_until is not null)
      ))
      or (scope = 'kind' and level in ('all', 'mentions', 'off'))
    ) not valid;

alter table public.chat_notification_preferences
  validate constraint chat_notification_preferences_level_check;
