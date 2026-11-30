# 20261130070554_chat_channel_mutes.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds chat mutes (#6334): the `chat_channel_mutes` table (one row per member muted in one channel, RLS on with no policy), the new `members:mute` permission for every tier and role that can already time members out, and a **Moderators** tier with a **Moderator** role in every chapter.

## Promotion

- **Purpose**: An officer can stop a member ranked below them from posting, replying or reacting in one channel until they unmute them (`spec/behavior/chat/README.md` § Mutes). After it:
  - `chat_channel_mutes` exists, keyed `(channel_id, member_id)`, with an optional reason up to 200 characters and who muted them; deleting the channel, the membership or the chapter deletes the row;
  - every `role_tiers` row holding `members:timeout` also holds `members:mute`, and every role holding `members:timeout` outside that (and not `*`) has `members:mute` switched on as an override, as `20261125014212_chat_timeouts.sql` did for `members:timeout`; a role whose chapter switched `members:timeout` off for it gets `members:mute` switched off too, so it doesn't gain moderation through its tier;
  - every chapter (not a council) whose Actives role (`system_key = 'MEMBER'`) sits in a tier, and that has no role named Moderator or tier named Moderators (any case), has a new **Moderators** tier directly above the Actives' tier (the tiers at and below it moved down one position), giving what the Actives' tier gives plus `members:timeout` and `members:mute`, and a non-system **Moderator** role in it: violet, mentionable, ordered after the chapter's other roles. No list names the new tier.
- **Checks**:
  - `select count(*) from role_tiers where 'members:timeout' = any (permissions) and not ('members:mute' = any (permissions));` returns 0.
  - `select count(*) from roles where 'members:timeout' = any (permissions) and not ('members:mute' = any (permissions)) and not ('*' = any (permissions)) and not (permission_overrides ? 'members:mute');` returns 0.
  - `select count(*) from chapters c join roles a on a.chapter_id = c.id and a.system_key = 'MEMBER' and a.tier_id is not null where c.kind = 'chapter' and not exists (select 1 from roles r where r.chapter_id = c.id and lower(btrim(r.name)) = 'moderator');` returns 0.
  - `select chapter_id from role_tiers group by chapter_id having count(*) <> count(distinct position);` returns no rows.
  - `select relrowsecurity from pg_class where relname = 'chat_channel_mutes';` returns `true`, and `select count(*) from pg_policies where tablename = 'chat_channel_mutes';` returns 0.
- **Promoter notes**: Writes data in the permission backfill and one new `role_tiers` row and one new `roles` row per chapter, and moves the positions of the tiers at and below each chapter's Actives tier down one; nobody is given the Moderator role. **Migration first**, as Deploy production does: the API before #6334 never reads the table and ignores the unknown permission, so the migration is safe under it, but the API from #6334 reads the table on every channel post, reply and reaction. Run against a database without it, those writes answer 500.

## Rollback

Worth it only together with reverting the API from #6334. A forward migration ([playbook](../../db-rollback-playbook.md#decision-matrix)) that drops the table, which unmutes everyone, and takes the permission back off. A chapter that switched `members:mute` on or off by hand since loses that choice. The Moderators tier and the Moderator role are left in place: they can't be told apart for certain from a chapter's own of the same names, and with the permission gone they give only what an active holds plus `members:timeout`. A chapter deletes them from Roles if it doesn't want them.

```sql
update public.role_tiers
   set permissions = array_remove(permissions, 'members:mute');
update public.roles
   set permission_overrides = permission_overrides - 'members:mute'
 where permission_overrides ? 'members:mute';
drop table if exists public.chat_channel_mutes;
```
