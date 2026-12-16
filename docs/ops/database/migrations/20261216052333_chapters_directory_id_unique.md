# 20261216052333_chapters_directory_id_unique.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Replaces the plain index on `chapters.directory_id` with a unique one over real chapters, so two founders racing to found the same directory row can't both create a chapter (#7845). The API answers the losing create with the same 409 `chapter.already_on_frapp` its read-first check gives. Fail-soft: where two real chapters already share a directory row, it builds nothing and warns instead of failing the deploy.

## Promotion

- **Purpose**: `chapters_directory_id_unique` on `public.chapters (directory_id) where directory_id is not null and synthetic = false`, in place of `idx_chapters_directory_id`. The predicate matches the API's `findLinkedIds` read, so the deploy walk's synthetic chapter (#7640) never holds a row.
- **Checks**: before the push, on the target database, this answers no rows when the index will be built (staging answered none on 2026-12-13; production is Paul's to run before the production deploy):

  ```sql
  select directory_id, count(*) from public.chapters where directory_id is not null and synthetic = false group by directory_id having count(*) > 1;
  ```

  After the push, which branch ran: `select indexdef from pg_indexes where indexname = 'chapters_directory_id_unique';` answers one `CREATE UNIQUE INDEX` row and `select count(*) from pg_indexes where indexname = 'idx_chapters_directory_id';` answers 0 when the index was built. When the check above found duplicates, the first answers no rows and the second answers 1, and the push log carries `WARNING: chapters_directory_id_unique not built: N directory row(s) …`.
- **Promoter notes**: writes no data. The migration never fails on duplicates: it raises a warning with their count, keeps `idx_chapters_directory_id` and builds nothing, so the deploy goes on. The API's 409 on a 23505 then never fires and its read-first check alone refuses a second founder, as before this migration. Resolving the duplicates means unlinking a live chapter's directory row, which is Paul's decision; once they are gone, a new forward migration builds the index (this one has already run and won't again). Built without `concurrently` (Supabase wraps each migration in a transaction): it holds a share lock on `chapters` for as long as the small table takes to index, with a 5s `lock_timeout`. Order against the API doesn't matter: an older API answers the race's 23505 as a 500 instead of the 409, which is still no second chapter.

## Rollback

Worth reverting only if a legitimate flow needs two real chapters on one directory row, which nothing does today. A forward migration:

```sql
drop index if exists public.chapters_directory_id_unique;
create index if not exists idx_chapters_directory_id
  on public.chapters (directory_id)
  where directory_id is not null;
```
