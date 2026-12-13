# 20261213172347_chat_channel_timed_mute.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `chat_notification_preferences.muted_until`, so a member can mute one channel for a while from its menu ([#7833](https://github.com/frapplive/Frapp/issues/7833)).

## Promotion

- **Purpose**: a nullable `timestamptz` column, set only on a channel row (new CHECK `chat_notif_prefs_muted_until_channel_only`). The level CHECK now also allows `level = 'default'` on a channel row that carries a `muted_until`: a mute on a channel the member had not set, which follows their setting again when it ends.
- **Checks**: `select muted_until from public.chat_notification_preferences limit 1;` runs, and `select count(*) from public.chat_notification_preferences where muted_until is not null;` is 0 right after promotion.
- **Promoter notes**: apply before the API that reads it (the push worker selects the column). Nullable with no default, so adding it writes no rows; both CHECKs are added `not valid` and then validated, and every existing row passes them.

## Rollback

Revert the API first, then delete the mute-only rows and restore the old CHECK with a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)). Members with a running mute get their channel back early.

```sql
delete from public.chat_notification_preferences
  where scope = 'channel' and level = 'default';
alter table public.chat_notification_preferences
  drop constraint if exists chat_notif_prefs_muted_until_channel_only;
alter table public.chat_notification_preferences
  drop constraint if exists chat_notification_preferences_level_check;
alter table public.chat_notification_preferences
  add constraint chat_notification_preferences_level_check
    check (
      (scope = 'chapter' and level in ('all', 'mentions', 'off', 'default'))
      or (scope <> 'chapter' and level in ('all', 'mentions', 'off'))
    );
alter table public.chat_notification_preferences drop column if exists muted_until;
```
