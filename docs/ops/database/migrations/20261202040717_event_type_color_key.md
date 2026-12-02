# 20261202040717_event_type_color_key.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `color_key` to `event_types`: the type's colour in the new look, one of a fixed eight keys, for the UI cutover's backend (#6449).

## Promotion

- **Purpose**: every event type carries one of the eight colours the new Calendar draws (`EVENT_TYPE_COLOR_KEYS` in `@repo/validation`). Additive: one `text` column, `not null default 'amber'`, and a shape check. The legacy hue (`color`, #5311) is not touched.
- **Checks**: `select count(*) from public.event_types where color_key is null;` returns 0. `select chapter_id, array_agg(color_key order by position, created_at, id) from public.event_types group by chapter_id;` shows each chapter's types taking amber, coral, sky, pink, sand, lime, teal, green in list order, repeating past eight. `select conname from pg_constraint where conname = 'event_types_color_key_shape';` returns one row.
- **Promoter notes**: **writes data**, to the new column only: each existing type's `color_key` is set by its place in its chapter's list. No other column changes, `updated_at` included (the migration switches the table's `updated_at` trigger off for that one statement and back on). Push before the API deploys, as `_deploy.yml` does: an API from before this ignores the column, and a type it creates takes the default until an officer picks another.

## Rollback

Worth reverting only if the column itself causes trouble; the legacy screens never read it. A forward migration drops it, and the picked colours are lost. Deploy an API that no longer selects or writes `color_key` first.

```sql
alter table public.event_types
  drop constraint if exists event_types_color_key_shape,
  drop column if exists color_key;
```
