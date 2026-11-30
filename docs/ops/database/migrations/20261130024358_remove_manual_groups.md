# 20261130024358_remove_manual_groups.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Deletes every manual group, takes `groups:manage` off every tier and role, and moves Recruitment's contacts pick from a group to a role (#6293, step 2 of Paul's 2026-11-30 decision to remove Groups, #6290). Pledge class, class year and major groups stay.

## Promotion

- **Purpose**: `rush_settings` gains `contacts_role_id` (→ `roles`, `on delete set null`, partial index), and `contacts_group_id` is cleared on every row, whatever kind of group it named; chapters pick a role again. **Deletes data:** every `chapter_groups` row with `kind = 'manual'` is deleted. Its members go by cascade, and the existing delete triggers take its `group:<id>` entry off every channel and category list (`chat_access_strip_entry`) and every folder, document and Drive connection list (`document_access_strip_entry`), exactly as an officer's Delete did. No list becomes `null` (everyone): a channel or category list left empty falls back to the chapter's top tier (`20261120051720`), any other is left `{}` (the President only). A task whose `followed_by` named a manual group is cleared by this migration; a task sent to one, or an open task scoped to one, keeps the dead id, as after any group's Delete. `groups:manage` is removed from `role_tiers.permissions` and `roles.permission_overrides`, and each role's `permissions` follows by trigger. Comments on `rush_settings.contacts_group_id`, `contacts_role_id` and `chapter_interest_forms` say what reads what now.
- **Checks**: `select count(*) from chapter_groups where kind = 'manual';` returns 0. `select count(*) from role_tiers where 'groups:manage' = any (permissions);` and `select count(*) from roles where 'groups:manage' = any (permissions) or permission_overrides ? 'groups:manage';` return 0. `select count(*) from rush_settings where contacts_group_id is not null;` returns 0. `select count(*) from chat_channels c where exists (select 1 from unnest(coalesce(c.who_can_see, '{}') || coalesce(c.who_can_post, '{}')) e where e like 'group:%' and not exists (select 1 from chapter_groups g where 'group:' || g.id::text = e));` returns 0.
- **Promoter notes**: push before the API for #6293, which reads `contacts_role_id` on every Recruitment settings read; the deploy runs migrations first. An older API keeps working on the result: it finds no manual group and ignores `contacts_role_id`. Its group write routes stay live until the new API ships, so a manual group made in that window survives; the new API never serves or resolves one (its repository reads leave manual groups out), and #6294 removes the rows. Chapters re-pick their recruitment contacts as a role; the What's new line for #6293 says so.

## Rollback

Not reversible by a forward migration: Paul decided to delete this data (#6290), and no copy is kept, so nothing about a removed group (its name, members, or the lists that named it) outlives a member's or chapter's own deletion. Worth reverting only if Paul reverses the decision: revert the API first (#6293), then restore the database from a backup taken before the push, per the [playbook](../../db-rollback-playbook.md#decision-matrix). `contacts_role_id` can stay; `groups:manage` comes back with the restore.

```sql
-- Not reversible by a forward migration: restore from a backup taken before
-- 20261130024358 (db-rollback-playbook.md § Decision matrix).
```
