# 20261130051220_meeting_minutes_files.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Minutes: an uploaded minutes file kept beside Frapp's minutes ([#6313](https://github.com/frapplive/Frapp/issues/6313), [`spec/behavior/meetings.md` § Uploaded minutes](../../../../spec/behavior/meetings.md#uploaded-minutes)).

## Promotion

- **Purpose**: adds `meeting_minutes_files` (RLS on, no policies), one row per meeting naming the file an officer uploaded. The object goes in the existing private `documents` bucket under `chapters/{chapter}/minutes/{meeting}/`, so no bucket changes.
- **Checks**:

  ```sql
  select count(*) from public.meeting_minutes_files;   -- 0
  select relrowsecurity from pg_class
   where oid = 'public.meeting_minutes_files'::regclass; -- true
  ```

- **Promoter notes**: additive; apply before the API that serves `/v1/meetings/{id}/minutes-file`. An API still running the previous revision never touches the table. Writes no data.

## Rollback

Worth reverting only if the feature is pulled; the table is new and the API is its only reader ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
drop table if exists public.meeting_minutes_files;
-- The objects under chapters/*/minutes/ in the documents bucket are deleted through the Storage API.
```
