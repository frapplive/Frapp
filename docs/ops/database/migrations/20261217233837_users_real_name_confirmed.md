# 20261217233837_users_real_name_confirmed.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

`users` gains `name_confirmed_at`: setup asks every member for a real first and last name, and once they confirm it only an officer changes it (#8209, Paul's picks 2026-12-17).

## Promotion

- **Purpose**: `users.name_confirmed_at timestamptz`, null for every existing row, set by the API when a member confirms both parts on setup's Your room. Null is what sends each current member back to Your room once. `chapters.members_can_change_name` (#5801) stays in place, read by nothing after this change; a later migration drops it (#8218).
- **Checks**: `select count(*) from information_schema.columns where table_name = 'users' and column_name = 'name_confirmed_at';` is `1`.
- **Promoter notes**: adds one nullable column and writes no rows, so it is safe before the API that reads it. Until that API is out, nobody is asked to confirm their name.

## Rollback

The column is additive and the API before it never reads it, so leaving it in place is the rollback. Only if the column itself must go, run a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)):

```sql
alter table public.users drop column if exists name_confirmed_at;
```

Every member's confirmation is lost with it, so each would see Your room once more.
