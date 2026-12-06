# 20261206225302_open_base_role_mentions.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Turns the `@` switch on for every chapter's Everyone and Actives roles, so any member can ping `@everyone`, `@here` and the members' tier by default (#7107).

## Promotion

- **Purpose**: every `roles` row with `system_key` `EVERYONE` or `MEMBER` has `mentionable = true`, unless an officer's latest audited change to that switch (`chapter_audit_log`, `role_updated`, `diff.mentionable.to`) turned it off. Both had started officers-only since `20261112251000` / `20261121020046`; a chapter can still switch either off from the role page.
- **Checks**: `select count(*) from public.roles where system_key in ('EVERYONE','MEMBER') and mentionable = false;` returns only the roles an officer closed (0 on staging when written).
- **Promoter notes**: data only, no schema change. Migrations apply before the new API serves (`docs/ops/deployment/ci-cd.md`), so a chapter founded in that window, or while a failed API deploy leaves the old revision serving, is seeded with both switches off and this one-shot update never revisits it. Check the query above again after the API deploy; an officer can open such a chapter's switch from the role page.

## Rollback

Rarely worth it: a chapter that wants officers-only pings back switches the role off from its role page. The migration records no list of the rows it changed, so a forward rollback is lossy: it also closes every switch that was already on (a chapter that had opened `@everyone` itself, a council's Delegate role, which always started on). Only if every chapter must be closed again:

```sql
update public.roles
   set mentionable = false
 where system_key in ('EVERYONE', 'MEMBER');
```
