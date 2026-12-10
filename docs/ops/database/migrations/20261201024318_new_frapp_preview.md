# 20261201024318_new_frapp_preview.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `new_frapp_preview`, the allowlist and per-account switch for previewing the new Frapp while the UI cutover is built ([#6443](https://github.com/frapplive/Frapp/issues/6443), epic [#6440](https://github.com/frapplive/Frapp/issues/6440)). How an account is added: [`spec/ui/cutover.md`](../../../../spec/ui/cutover.md).

## Promotion

- **Purpose**: a new table `public.new_frapp_preview (user_id uuid primary key references users(id) on delete cascade, switched_on boolean not null default false, added_at timestamptz not null default now(), switched_at timestamptz)`, RLS on with no policy, and a trigger on `users.deleted_at` (`users_drop_new_frapp_preview`) that drops a deleted account's row, since `anonymize_user` tombstones the users row and the cascade never fires. A row puts an account on the allowlist; `switched_on` is its switch. The API serves it at `GET` and `PUT /v1/users/me/new-frapp`.
- **Checks**: `select relrowsecurity from pg_class where oid = 'public.new_frapp_preview'::regclass;` is `t`; `select count(*) from pg_policies where tablename = 'new_frapp_preview';` is `0`; `select count(*) from public.new_frapp_preview;` is `0` right after the push.
- **Promoter notes**: apply before the API that reads it; the API before it never reads it. It writes no rows. On staging, the allowlisted accounts are added by hand afterwards with the insert in `spec/ui/cutover.md`. Production gets no rows.

*Changed 2026-12-10 (Paul): the table is no longer an allowlist. Every signed-in account may preview, and the API adds an account's row on its first press of the switch ([`spec/ui/cutover.md` § The preview switch](../../../../spec/ui/cutover.md#the-preview-switch)). The table itself is unchanged.*

## Rollback

Revert the API first (it reads the table on every `GET /v1/users/me/new-frapp`, which answers 500 without it), then drop the trigger, the function and the table, in that order, with a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)). The order matters: the trigger sits on `public.users` and its function deletes from the table, so dropping only the table succeeds and then every account deletion fails (`anonymize_user` sets `deleted_at`, the trigger fires, and the table is gone). The cutover's sweep uses the same three statements ([`spec/ui/cutover.md` § Dropping the table](../../../../spec/ui/cutover.md#dropping-the-table)). The table holds only who may preview and whether their switch is on, which the allowlist insert recreates.

```sql
drop trigger if exists users_drop_new_frapp_preview on public.users;
drop function if exists public.new_frapp_preview_drop_for_deleted_user();
drop table if exists public.new_frapp_preview;
```
