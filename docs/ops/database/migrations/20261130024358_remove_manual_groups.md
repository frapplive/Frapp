# 20261130024358_remove_manual_groups.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Deletes every manual group, takes `groups:manage` off every tier and role, and moves Recruitment's contacts pick from a group to a role (#6293, step 2 of Paul's 2026-11-30 decision to remove Groups, #6290). Pledge class, class year and major groups stay.

## Promotion

- **Purpose**: `rush_settings` gains `contacts_role_id` (→ `roles`, `on delete set null`, partial index). A new table, `removed_manual_groups_20261130` (RLS on, no policy, no grant to `anon` or `authenticated`), keeps a JSON copy of every manual group, its members and every list entry that named one (channel and category `who_can_see`/`who_can_post`, folder, document and Drive connection `who_can_see`, `tasks.followed_by`, `task_groups.target_id`, `open_tasks.scope_id`, `rush_settings.contacts_group_id`). **Deletes data:** then every `chapter_groups` row with `kind = 'manual'` is deleted. Its members go by cascade; the existing triggers take its entry off channel, category, folder and document lists exactly as an officer's Delete did (a channel list left empty falls back to the top tier, a folder's or document's is left `{}`, never `null`); `rush_settings.contacts_group_id` clears by its foreign key; a Drive connection's `who_can_see` and a task's `followed_by` are cleared by this migration. `groups:manage` is removed from `role_tiers.permissions` and `roles.permission_overrides`, and each role's `permissions` follows by trigger. A task sent to a manual group, and an open task scoped to one, keep the dead id, as after any group's Delete.
- **Checks**: `select count(*) from chapter_groups where kind = 'manual';` returns 0. `select count(*) from role_tiers where 'groups:manage' = any (permissions);` and `select count(*) from roles where 'groups:manage' = any (permissions) or permission_overrides ? 'groups:manage';` return 0. `select count(*) from chat_channels where exists (select 1 from unnest(who_can_see || coalesce(who_can_post, '{}')) e where e like 'group:%' and not exists (select 1 from chapter_groups g where 'group:' || g.id = e));` returns 0. `select kind, count(*) from removed_manual_groups_20261130 group by kind;` shows what was removed (none of a kind on a chapter that had no manual groups). `select count(*) from rush_settings where contacts_group_id is not null;` returns 0.
- **Promoter notes**: push before the API for #6293, which selects `contacts_role_id` on every Recruitment settings read. An older API keeps working on the result: it finds no manual group and ignores `contacts_role_id`. It can still make a manual group in the window, since its write routes are live until the new API ships, so deploy the API right after; a group made in the window is removed by #6294. Chapters re-pick their recruitment contacts as a role; the What's new line for #6293 says so.

## Rollback

Worth it only if Paul reverses the decision. Revert the API first (#6293), then restore from the backup table, which a forward migration can do while it exists (#6294 drops it):

```sql
-- Groups and members, as they were.
insert into public.chapter_groups
select (jsonb_populate_record(null::public.chapter_groups, row)).*
  from public.removed_manual_groups_20261130 where kind = 'group'
on conflict (id) do nothing;
insert into public.chapter_group_members
select (jsonb_populate_record(null::public.chapter_group_members, row)).*
  from public.removed_manual_groups_20261130 where kind = 'member'
on conflict do nothing;
-- Each list entry back where it was (channels shown; categories, folders,
-- documents and Drive connections the same way by row->>'table').
update public.chat_channels c
   set who_can_see = array_append(
         array_remove(c.who_can_see, b.row->>'entry'), b.row->>'entry')
  from public.removed_manual_groups_20261130 b
 where b.kind = 'entry' and b.row->>'table' = 'chat_channels'
   and b.row->>'column' = 'who_can_see' and c.id = (b.row->>'id')::uuid;
update public.tasks t
   set followed_by = b.row->>'entry'
  from public.removed_manual_groups_20261130 b
 where b.kind = 'entry' and b.row->>'table' = 'tasks'
   and t.id = (b.row->>'id')::uuid and t.followed_by is null;
update public.rush_settings r
   set contacts_group_id = substring(b.row->>'entry' from 7)::uuid
  from public.removed_manual_groups_20261130 b
 where b.kind = 'entry' and b.row->>'table' = 'rush_settings'
   and r.chapter_id = (b.row->>'id')::uuid;
```

A channel list the delete emptied was given the top tier (20261120051720); remove that `tier:` entry by hand where the backup shows the group was the list's only entry. `groups:manage` is not restored: re-grant it per tier as `20261113040007_chapter_groups.sql` § 7 did. `contacts_role_id` can stay.
