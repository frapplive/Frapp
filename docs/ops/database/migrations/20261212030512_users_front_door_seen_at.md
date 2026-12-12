# 20261212030512_users_front_door_seen_at.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `users.front_door_seen_at`, so the joining flow's front door opens once per person, across devices and chapters ([#6560](https://github.com/frapplive/Frapp/issues/6560)).

## Promotion

- **Purpose**: a nullable `timestamptz` column on `public.users`, null until the person's first front door. `PATCH /v1/members/me/onboarding/front-door` sets it once; `GET /v1/users/me` returns it.
- **Checks**: `select front_door_seen_at from public.users limit 1;` runs.
- **Promoter notes**: apply before the API that writes it. Nullable with no default, so it is metadata-only and writes no rows.

## Rollback

Revert the API first, then drop the column with a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)). Everyone who already walked through the front door would see it once more on their next join.

```sql
alter table public.users drop column if exists front_door_seen_at;
```
