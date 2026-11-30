# 20261130043032_user_settings_autoplay_gifs.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

The member's Play GIFs automatically switch, on by default (Winston, 2026-11-30).

## Promotion

- **Purpose**: `user_settings.autoplay_gifs` (boolean, not null, default `true`) holds each member's Play GIFs automatically switch, served through `GET` and `PATCH /v1/settings`. On, GIFs loop in chat and the GIF picker whatever the device's reduced-motion setting; off, they hold still until hovered, focused or tapped. Rule: `spec/behavior/chat/README.md` § GIFs → Reduced motion.
- **Checks**: `select column_name, column_default, is_nullable from information_schema.columns where table_name = 'user_settings' and column_name = 'autoplay_gifs';` returns one row defaulting to `true`, not nullable.
- **Promoter notes**: Additive, so either order against the API works: an API without this change never reads the column, and the column default gives every existing row `true`. Writes no data beyond the default.

## Rollback

Rarely worth it: nothing but the settings read and write touches the column. If it must go, revert the API first, then drop the column with a forward migration; members lose their choice and every GIF plays again ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
alter table public.user_settings drop column if exists autoplay_gifs;
```
