# 20261213172443_house_change_ping.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds a contentless change ping on `members` to the private Realtime topic `house:<chapters.id>`, so the founder's "They are moving in" screen lights a brother's room the moment he joins ([#6562](https://github.com/frapplive/Frapp/issues/6562)).

## Promotion

- **Purpose**: a new trigger function `public.realtime_notify_members()` (security definer, swallows and logs any failure so a ping never fails a write) and three statement-level `after` triggers on `public.members` (`realtime_notify_members_ins`, `_upd`, `_del`), each sending `{table: 'members', op}` once per changed chapter. `realtime_messages_scoped_select` on `realtime.messages` is re-created with one more arm: `house:<uuid>` is readable by that chapter's members (`realtime_can_read_chapter_scope`), as `events:<uuid>` is. The insert policy is unchanged, so no client can send on the topic.
- **Checks**: `select tgname from pg_trigger where tgrelid = 'public.members'::regclass and tgname like 'realtime_notify_members%';` returns three rows; `select qual from pg_policies where schemaname = 'realtime' and policyname = 'realtime_messages_scoped_select';` contains `house:`.
- **Promoter notes**: apply before or after the API and web; nothing breaks either way, since the clients only listen. It writes no rows. Every write to `members` gains one exception subtransaction per statement, the same cost the events and attendance pings carry.

## Rollback

Worth reverting only if the trigger itself misbehaves (it cannot fail a write; the swallow logs `ping trigger failed for members`). Revert with a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)) that drops the triggers and the function, and re-creates `realtime_messages_scoped_select` exactly as `20260906203000_realtime_presence_private.sql` left it (without the `house:` arm). The founder's share screen then lights rooms on its next re-read (focus, reconnect, or its poll) instead of at once.

```sql
drop trigger if exists realtime_notify_members_ins on public.members;
drop trigger if exists realtime_notify_members_upd on public.members;
drop trigger if exists realtime_notify_members_del on public.members;
drop function if exists public.realtime_notify_members();
-- then re-create realtime_messages_scoped_select from
-- 20260906203000_realtime_presence_private.sql, section 2
```
