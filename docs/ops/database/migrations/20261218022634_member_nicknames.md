# 20261218022634_member_nicknames.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

`members` gains `nickname` and `chapters` gains `nicknames_enabled`: a member's own nickname, one per chapter, shown in chat, mentions, pushes and the member card (#8231, Paul's picks 2026-12-17).

## Promotion

- **Purpose**: `members.nickname text` (null, at most 32 characters by `members_nickname_length`) and `chapters.nicknames_enabled boolean not null default true`. Every existing row gets null and true, so nothing shows differently until a member sets a nickname.
- **Checks**: `select count(*) from information_schema.columns where (table_name, column_name) in (('members','nickname'),('chapters','nicknames_enabled'));` is `2`.
- **Promoter notes**: adds two columns and a check constraint on a column that is all null, and writes no rows, so it is safe before the API that reads them. The old API selects `*` and ignores both.

## Rollback

Both columns are additive and the API before them never reads them, so leaving them in place is the rollback. Only if they must go, run a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)); every nickname is lost with it:

```sql
alter table public.members drop constraint if exists members_nickname_length;
alter table public.members drop column if exists nickname;
alter table public.chapters drop column if exists nicknames_enabled;
```
