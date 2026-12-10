# 20261210153314_chat_reaction_pushes.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `chat_reaction_pushes`, the claim behind reaction notifications ([#7559](https://github.com/frapplive/Frapp/issues/7559)): a message's author is pinged on the first reaction, and the reactions in the next ten minutes fold into that same in-app row. What members get: [`spec/behavior/notifications.md` § Reactions to your messages](../../../../spec/behavior/notifications.md#reactions-to-your-messages).

## Promotion

- **Purpose**: a new table `public.chat_reaction_pushes` (`message_id` primary key referencing `chat_messages`, `pushed_at`, `notification_id` referencing `notifications`, set null on delete, indexed), RLS on with no policies, so only the API's service role reads or writes it.
- **Checks**: `select relrowsecurity from pg_class where relname = 'chat_reaction_pushes';` returns `true`, and `select count(*) from public.chat_reaction_pushes;` runs.
- **Promoter notes**: apply before the API that writes it. It writes no rows itself and changes no existing table. Until the API ships, nothing reads it.

## Rollback

Revert the API first (it writes the table on every new reaction; without it, the write fails and that reaction sends no notification, which is logged and swallowed), then drop the table with a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)). Nothing is lost but which reactions already pinged, so a reaction in the next ten minutes may ping once more.

```sql
drop table if exists public.chat_reaction_pushes;
```
