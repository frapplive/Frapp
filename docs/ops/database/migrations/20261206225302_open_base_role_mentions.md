# 20261206225302_open_base_role_mentions.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Turns the `@` switch on for every chapter's Everyone and Actives roles, so any member can ping `@everyone`, `@here` and the members' tier by default (#7107).

## Promotion

- **Purpose**: every `roles` row with `system_key` `EVERYONE` or `MEMBER` has `mentionable = true`. Both had been officers-only since `20261112251000` / `20261121020046`, which no chapter chose; a chapter can still switch either off from the role page.
- **Checks**: `select count(*) from public.roles where system_key in ('EVERYONE','MEMBER') and mentionable = false;` returns 0.
- **Promoter notes**: data only, no schema change. Safe before or after the API deploy (the API's seeds change in the same PR, the resolver is unchanged).

## Rollback

Worth it only if a chapter needs officers-only pings back right away, and a chapter can do that itself from the role page. A forward migration that closes them all again:

```sql
update public.roles
   set mentionable = false
 where system_key in ('EVERYONE', 'MEMBER');
```
