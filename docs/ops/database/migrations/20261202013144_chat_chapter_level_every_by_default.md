# 20261202013144_chat_chapter_level_every_by_default.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Lets a member's chapter-wide chat row store `default` ("Each channel's default"), so Every message can become the no-row default (Paul, 2026-11-30; builds on #6375).

## Promotion

- **Purpose**: `chat_notification_preferences.level` accepts `default` on `scope = 'chapter'` rows only; channel and kind rows keep `all`/`mentions`/`off`.
- **Checks**: `select pg_get_constraintdef(oid) from pg_constraint where conname = 'chat_notification_preferences_level_check';` shows the scope-split check.
- **Promoter notes**: Schema only, writes no rows. CI applies migrations before the API deploys, and only the new API writes `default`.

## Rollback

Revert only together with the API change. Run the delete **before or with** the API revert: the older API's chapter-level read throws on a stored `default`, so a row left behind makes that member's Settings → Chat messages fail to load. Deleting it returns them to the older no-row state, which that API reads as "Each channel's default". Then restore the original check.

```sql
delete from public.chat_notification_preferences
  where scope = 'chapter' and level = 'default';
alter table public.chat_notification_preferences
  drop constraint chat_notification_preferences_level_check;
alter table public.chat_notification_preferences
  add constraint chat_notification_preferences_level_check
    check (level in ('all', 'mentions', 'off'));
```
