# 20261216025153_meeting_live_recordings_told_paused.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `meeting_live_recordings.told_paused_at` and `watched` (#8045, step 4), so the API's minute sweep pushes "Recording may have stopped" once to a member whose recording phone stopped beating without ending the recording.

## Promotion

- **Purpose**: `told_paused_at` (null on every existing row), `watched` (false on every existing row: only an iPhone beat while recording sets it), and a partial index on `seen_at` for the watched rows not yet told. The sweep reads watched rows whose last beat is three to fifteen minutes old with `told_paused_at` null, sets it, then pushes; the phone's next beat sets it back to null.
- **Checks**: `select count(*) from public.meeting_live_recordings where told_paused_at is not null or watched;` answers 0 right after the push; `select indexname from pg_indexes where indexname = 'idx_meeting_live_recordings_untold';` answers one row.
- **Promoter notes**: apply before the API that reads and writes the columns. An older API never names them (its upsert and updates leave them alone), so the migration is safe to land first. Writes no data, and no row left from before it is ever told (`watched` is false on all of them).

## Rollback

Worth reverting only to take the column away; the API that uses it must go first, since its sweep and its beat both name it. A forward migration:

```sql
drop index if exists public.idx_meeting_live_recordings_untold;
alter table public.meeting_live_recordings drop column if exists watched;
alter table public.meeting_live_recordings drop column if exists told_paused_at;
```
