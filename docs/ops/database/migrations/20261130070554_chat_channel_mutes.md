# 20261130070554_chat_channel_mutes.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds chat mutes (#6334): the `chat_channel_mutes` table (one row per member muted in one channel, RLS on with no policy), the new `members:mute` permission for every tier and role that can already time members out, and a **Moderator** role in every chapter.

## Promotion

- **Purpose**: An officer can stop a member ranked below them from posting, replying or reacting in one channel until they unmute them (`spec/behavior/chat/README.md` § Mutes). After it:
  - `chat_channel_mutes` exists, keyed `(channel_id, member_id)`, with an optional reason up to 200 characters and who muted them; deleting the channel, the membership or the chapter deletes the row;
  - every `role_tiers` row holding `members:timeout` also holds `members:mute`, and every role holding `members:timeout` outside that (and not `*`) has `members:mute` switched on as an override, as `20261125014212_chat_timeouts.sql` did for `members:timeout`;
  - every chapter (not a council) with a tier at position 2 and no role already named Moderator (any case) has a non-system **Moderator** role in that tier: `members:timeout` and `members:mute` on, and every other permission the tier gives beyond the chapter's Actives role (`system_key = 'MEMBER'`) off, so it holds what an active holds plus moderation. Colored violet, mentionable, ordered after the chapter's other roles.
- **Checks**:
  - `select count(*) from role_tiers where 'members:timeout' = any (permissions) and not ('members:mute' = any (permissions));` returns 0.
  - `select count(*) from roles where 'members:timeout' = any (permissions) and not ('members:mute' = any (permissions)) and not ('*' = any (permissions)) and not (permission_overrides ? 'members:mute');` returns 0.
  - `select count(*) from role_tiers t join chapters c on c.id = t.chapter_id where t.position = 2 and c.kind = 'chapter' and not exists (select 1 from roles r where r.chapter_id = t.chapter_id and lower(r.name) = 'moderator');` returns 0.
  - `select relrowsecurity from pg_class where relname = 'chat_channel_mutes';` returns `true`, and `select count(*) from pg_policies where tablename = 'chat_channel_mutes';` returns 0.
- **Promoter notes**: Writes data in the permission backfill and one new `roles` row per chapter; nobody is given the Moderator role. **Migration first**, as Deploy production does: the API before #6334 never reads the table and ignores the unknown permission, so the migration is safe under it, but the API from #6334 reads the table on every channel post, reply and reaction. Run against a database without it, those writes answer 500.

## Rollback

Worth it only together with reverting the API from #6334. A forward migration ([playbook](../../db-rollback-playbook.md#decision-matrix)) that drops the table, which unmutes everyone, and takes the permission back off. A chapter that switched `members:mute` on or off by hand since loses that choice. Deleting the Moderator role takes it off anyone a chapter has given it to; a chapter that renamed it keeps it under the new name, which the statement below doesn't match.

```sql
update public.role_tiers
   set permissions = array_remove(permissions, 'members:mute');
update public.roles
   set permission_overrides = permission_overrides - 'members:mute'
 where permission_overrides ? 'members:mute';
drop table if exists public.chat_channel_mutes;
select public.delete_role(r.chapter_id, r.id)
  from public.roles r
 where r.name = 'Moderator' and r.system_key is null and not r.is_system;
```
