# 20261130152615_chat_chapter_level_channel_defaults.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Lets a member's chapter-wide chat row store `default` ("Channel defaults"), so "Every message" can become the no-row default (Paul, 2026-11-30; changes #3840).

## Promotion

- **Purpose**: `chat_notification_preferences.level` accepts `default` on `scope = 'chapter'` rows only; channel and kind rows keep `all`/`mentions`/`off`.
- **Checks**: `select pg_get_constraintdef(oid) from pg_constraint where conname = 'chat_notification_preferences_level_check';` shows the scope-split check.
- **Promoter notes**: Schema only, writes no rows. Apply before the API that writes `default`; the old API never writes it, so either order is safe for reads.

## Rollback

Revert only if the API change is reverted too. Run the first statement **before or with** the API revert: the old API's chapter-level read throws on any stored level but `mentions`, so a `default` row left behind makes that member's Settings → Chat messages fail to load. Deleting it returns them to the old "All messages" state (no row). Then restore the original check.

```sql
delete from public.chat_notification_preferences
  where scope = 'chapter' and level = 'default';
alter table public.chat_notification_preferences
  drop constraint chat_notification_preferences_level_check;
alter table public.chat_notification_preferences
  add constraint chat_notification_preferences_level_check
    check (level in ('all', 'mentions', 'off'));
```
