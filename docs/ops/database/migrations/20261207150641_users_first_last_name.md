# 20261207150641_users_first_last_name.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

`users` gains `first_name` and `last_name` beside `display_name` (Paul's pick 2026-12-07, so fraternal order can sort each pledge class by last name), kept in step by a trigger and filled in for every existing member.

## Promotion

- **Purpose**: two nullable text columns, each 1 to 100 characters (`users_first_name_length`, `users_last_name_length`). `split_display_name(text)` splits a name on its last word, after collapsing every whitespace run (tabs and newlines too) and trimming, and cuts each part to 100 characters, so a name stored before the limits, or one the API counted shorter, can't fail the checks. The `BEFORE` trigger `users_keep_name_parts` re-splits `display_name` on a write that sets the name alone (sign-in sync, the welcome screen, an officer's correction) and leaves a write that sets either part itself as it is; a deleted account (`deleted_at` set) holds neither. The backfill writes only the two new columns for every live row whose parts are both null, so no member's shown name changes.
- **Checks**: `select count(*) filter (where first_name is null and display_name <> '' and deleted_at is null) from users;` is `0`; `select * from split_display_name('Martin Van Buren');` is `Martin Van | Buren`; `select count(*) from pg_trigger where tgname = 'users_keep_name_parts';` is `1`.
- **Promoter notes**: apply before the API that sends `first_name` and `last_name` on a profile save. The API before it never names the columns, and its name-only writes are split by the trigger, so it runs unchanged against the new schema. Writes one row per live user (staging: under 50).

## Rollback

Not worth reverting on its own: nothing reads the columns yet but the profile forms and `MemberProfileDto`, and a nullable column breaks nothing. If it must go, the API has to keep accepting `first_name` and `last_name`: web and every phone build shipped with this change send them, and the API refuses unknown fields (`forbidNonWhitelisted`), so a reverted DTO turns their name saves into a 400 (`check:api-breaking:shipped` blocks that). Only once no shipped build sends them, revert the API, then:

```sql
drop trigger if exists users_keep_name_parts on public.users;
drop function if exists public.users_keep_name_parts();
drop function if exists public.split_display_name(text);
alter table public.users drop constraint if exists users_first_name_length;
alter table public.users drop constraint if exists users_last_name_length;
alter table public.users drop column if exists first_name;
alter table public.users drop column if exists last_name;
```

A member's own split ("Van Buren") is lost with the columns; back up `select id, first_name, last_name from users` first ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)).
