# 20261130042722_event_attendance_people.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds per-person Who's coming lists to `events` (`required_user_ids`, `optional_user_ids`, `excluded_user_ids`) and teaches `api_work_due` that a required person is someone required (#6304).

## Promotion

- **Purpose**: an officer can invite, require or leave out individual members on top of the role and tier rule; a person's own answer beats their roles'. Additive: three `uuid[] not null default '{}'` columns, and `api_work_due` replaced with one more `or` in its event check.
- **Checks**: `select count(*) from public.events where cardinality(required_user_ids) + cardinality(optional_user_ids) + cardinality(excluded_user_ids) > 0;` returns 0 right after the push (nothing names a person yet). `select pg_get_functiondef('public.api_work_due(timestamptz)'::regprocedure) like '%required_user_ids%';` returns true.
- **Promoter notes**: push before the API deploys; the order matters one way. An API from before this ignores the columns, so the migration can land first safely. The new API cannot run without them: event creates write them, and search and both scheduled sweeps select them, so an API deployed ahead of the migration fails those until it lands. `_deploy.yml` applies migrations before Cloud Run, so the normal pipeline is fine. No data written.

## Rollback

Worth reverting only if the columns themselves cause trouble; the API from before ignores them. A forward migration drops them and restores 20261127210946's `api_work_due` (copy its body from that file).

```sql
alter table public.events
  drop column if exists required_user_ids,
  drop column if exists optional_user_ids,
  drop column if exists excluded_user_ids;
-- then re-run 20261127210946's `create or replace function public.api_work_due`
```
