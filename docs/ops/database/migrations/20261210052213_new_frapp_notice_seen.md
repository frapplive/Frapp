# 20261210052213_new_frapp_notice_seen.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `notice_seen_at` to `new_frapp_preview`, so the new Frapp's first-time notice shows once per account rather than once per device ([#6484](https://github.com/frapplive/Frapp/issues/6484), epic [#6440](https://github.com/frapplive/Frapp/issues/6440)). What the notice says: [`spec/ui/cutover.md` § The preview switch](../../../../spec/ui/cutover.md#the-preview-switch).

## Promotion

- **Purpose**: a nullable `notice_seen_at timestamptz` column on `public.new_frapp_preview`, and a refreshed table comment (the table stopped being an allowlist on 2026-12-10). `GET /v1/users/me/new-frapp` answers `notice_seen` from it, and `PUT` with `notice_seen: true` sets it once.
- **Checks**: `select column_name, is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'new_frapp_preview' and column_name = 'notice_seen_at';` returns one row, `YES`.
- **Promoter notes**: apply before the API that reads it; the API before it never selects the column. It writes no rows, and every existing row reads as not seen, so an account already on the new Frapp sees the notice once.

## Rollback

Revert the API first (it selects the column on every `GET /v1/users/me/new-frapp`, which answers 500 without it), then drop the column with a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)). Nothing is lost but when each account closed the notice; without it, each sees the notice once more.

```sql
alter table public.new_frapp_preview drop column if exists notice_seen_at;
```
