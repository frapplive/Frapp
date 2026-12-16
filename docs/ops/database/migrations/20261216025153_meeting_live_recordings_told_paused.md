# 20261216025153_meeting_live_recordings_told_paused.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `meeting_live_recordings.told_paused_at` (#8045, step 4), so the API's minute sweep pushes "Recording may have stopped" once to a member whose recording phone stopped beating without ending the recording.

## Promotion

- **Purpose**: one nullable column (null on every existing row) and a partial index on `seen_at` for the rows not yet told. The sweep reads rows older than three minutes with the column null, sets it, then pushes; the phone's next beat sets it back to null.
- **Checks**: `select count(*) from public.meeting_live_recordings where told_paused_at is not null;` answers 0 right after the push; `select indexname from pg_indexes where indexname = 'idx_meeting_live_recordings_untold';` answers one row.
- **Promoter notes**: apply before the API that reads and writes the column. An older API never names it (its upsert and updates leave it alone), so the migration is safe to land first. Writes no data.

## Rollback

Worth reverting only to take the column away; the API that uses it must go first, since its sweep and its beat both name it. A forward migration:

```sql
drop index if exists public.idx_meeting_live_recordings_untold;
alter table public.meeting_live_recordings drop column if exists told_paused_at;
```
