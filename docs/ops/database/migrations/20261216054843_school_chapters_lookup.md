# 20261216054843_school_chapters_lookup.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `school_ids_for_email`, the schools whose verified domain covers an address, and an index on `chapter_directory (university)`, both for `GET /v1/schools/mine/chapters` (#7767).

## Promotion

- **Purpose**: `public.school_ids_for_email(text) returns setof uuid`, `security definer`, executable by `service_role` only like `search_schools`. It answers the schools with a verified domain equal to the address's domain, or one it sits under when that domain includes subdomains, through `school_email_domain` and `school_accepts_email_domain`, so the API keeps no copy of that rule. `idx_chapter_directory_university` serves the route's read of a school's directory rows by `university`.
- **Checks**: `select count(*) from pg_proc where proname = 'school_ids_for_email';` answers 1; `select has_function_privilege('authenticated', 'public.school_ids_for_email(text)', 'execute');` answers `false`; `select count(*) from pg_indexes where indexname = 'idx_chapter_directory_university';` answers 1.
- **Promoter notes**: writes no data. Push before the API that calls it: an older database answers the route's `rpc` with a missing-function error, so a member with no school membership gets a 500 on the no-chapter page's school group until it lands. The index build holds a SHARE lock on `chapter_directory`, which only migrations write, for the moment 13,327 rows take; 5s `lock_timeout`.

## Rollback

Worth reverting only with the API change that calls the function. A forward migration:

```sql
drop function if exists public.school_ids_for_email(text);
drop index if exists public.idx_chapter_directory_university;
```
