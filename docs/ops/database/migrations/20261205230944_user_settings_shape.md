# 20261205230944_user_settings_shape.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

The member's corners-and-spacing set, kept on their account so it follows them to every device (#6720).

## Promotion

- **Purpose**: `user_settings.shape` (text, not null, default `'soft'`, checked against `soft`, `balanced`, `crisp`) holds which corners-and-spacing set the new look draws for a member, served through `GET` and `PATCH /v1/settings`. The sets' values live in `packages/theme/src/tokens.ts` (`shapeSets`).
- **Checks**: `select column_name, column_default, is_nullable from information_schema.columns where table_name = 'user_settings' and column_name = 'shape';` returns one row defaulting to `'soft'::text`, not nullable. `select conname from pg_constraint where conname = 'user_settings_shape_check';` returns one row.
- **Promoter notes**: Additive, so either order against the API works: an API without this change never reads the column, and the column default gives every existing row `soft`, the look members have today. Writes no data beyond the default. Adding a set later means a migration that replaces the check.

## Rollback

Rarely worth it: nothing but the settings read and write touches the column. If it must go, revert the API first, then drop the column with a forward migration; members lose their pick and everyone is drawn in Soft again ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
alter table public.user_settings drop column if exists shape;
```
