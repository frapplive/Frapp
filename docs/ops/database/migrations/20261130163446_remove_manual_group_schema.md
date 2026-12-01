# 20261130163446_remove_manual_group_schema.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Drops what only manual groups used, after [`20261130024358`](20261130024358_remove_manual_groups.md) deleted them (#6294, step 3 of Paul's 2026-11-30 decision to remove Groups, #6290). Pledge class, class year and major groups stay (Shawn, 2026-11-30, answering #6316).

## Promotion

- **Purpose**:
  - **Deletes data:** any `chapter_groups` row still `kind = 'manual'` (one an older API made in step 2's deploy window) goes as step 2's did. A task whose `followed_by` named it is cleared, and the delete triggers strip its `group:<id>` list entries (a channel or category list left empty falls back to the top tier, never `null`).
  - `chapter_group_memberships` is redefined without the manual branch.
  - `chapter_groups_kind` and `chapter_groups_source` no longer allow `manual`, and `idx_chapter_groups_manual_name` is dropped.
  - `can_read_chat_channel` admits a `group:` entry only for `kind = 'pledge_class'`, an allowlist matching the API's `groupKindOpensChannels`. It was a denylist of `class_year` and `major`, which would have let a leftover manual group open a channel through RLS while the API refused it.
  - `rush_settings.contacts_group_id` and `rush_settings_contacts_group_idx` are dropped. The API still answers the field as always-null for phone builds in stores, without reading the column.
  - Last, `chapter_group_members`, its trigger `trg_chapter_group_members_manual_only`, `chapter_group_members_manual_only()` and `set_chapter_group_members(uuid, uuid, uuid[])` are dropped.
- **Checks**:
  - `select count(*) from chapter_groups where kind = 'manual';` returns 0.
  - `select to_regclass('public.chapter_group_members'), to_regprocedure('public.set_chapter_group_members(uuid,uuid,uuid[])');` returns two nulls.
  - `select count(*) from information_schema.columns where table_name = 'rush_settings' and column_name = 'contacts_group_id';` returns 0.
  - `select pg_get_functiondef('public.can_read_chat_channel(uuid)'::regprocedure) like '%gm.kind = ''pledge_class''%';` returns true.
  - `select count(*) from chapter_group_memberships;` still returns the pledge class, class year and major memberships.
- **Promoter notes**:
  - Push only once the API from #6312 (#6293) is serving in that environment. Production has served it since `v0.39.0`, and staging since #6312 merged. That API never writes a manual group, `chapter_group_members`, `set_chapter_group_members` or `contacts_group_id`, and reads `rush_settings` with `select *`, so it keeps working on the result. An API older than #6312 would fail on this schema: its group routes call the RPC and write the member table, and its interest-form submissions read `rush_settings.contacts_group_id`.
  - **Locks:** dropping `chapter_group_members` drops its foreign key into `members`, which takes an ACCESS EXCLUSIVE lock on `members` (and on `chapter_groups`) until the file commits. The drop is the file's last statement, so the lock is held only for the commit. `set local lock_timeout = '5s'` makes the push fail instead of queueing behind a long read of `members`, which would stall every read of it. If the push times out, run it again at a quieter moment.
  - The deploy runs migrations before the API. The API for #6294 no longer filters `kind = 'manual'` itself, because the database refuses the kind.

## Rollback

Not reversible for its data. A leftover manual group is deleted with no copy kept, as Paul decided for all of them (#6290). The schema it drops serves only manual groups, so recreating it alone restores nothing useful. Revert only if Paul reverses the decision: revert the API first, then restore the database from a backup taken before this push, per the [playbook](../../db-rollback-playbook.md#decision-matrix). Restoring `can_read_chat_channel`'s denylist alone is never wanted: the allowlist matches what the API enforces.

```sql
-- Not reversible by a forward migration: restore from a backup taken before
-- 20261130163446 (db-rollback-playbook.md § Decision matrix).
```
