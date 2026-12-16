-- One real chapter per directory row, held by the database (#7845).
--
-- `POST /v1/chapters/onboard` refuses a `directory_id` a chapter on Frapp
-- already links (409 `chapter.already_on_frapp`, #6562), but as a read then a
-- separate create: two founders pressing Open on the same row at once both
-- passed the read. This unique index makes the second create fail with 23505,
-- which the API answers with the same 409.
--
-- The index's predicate matches the API's read (`findLinkedIds`): a synthetic
-- chapter (the deploy walk's, #7640) never makes a real chapter's row read as
-- taken, so it doesn't hold the row here either. It replaces the plain
-- partial index `idx_chapters_directory_id` (20260523120000). The
-- `on delete set null` foreign key's lookup from `chapter_directory` reads
-- `chapters` by `directory_id` alone, which this predicate can't serve; the
-- table has one row per chapter, so that rare lookup is a cheap scan.
--
-- Fail-soft: if two real chapters already share a directory row, the build
-- would fail and take the deploy's `db push` with it. Instead this raises a
-- warning naming how many rows are shared, leaves `idx_chapters_directory_id`
-- in place and builds nothing; the API's read-first check still refuses the
-- second founder, only the race stays open. Resolving the duplicates means
-- unlinking a live chapter's directory row, which is Paul's decision, and a
-- later migration builds the index once they are gone. The ledger page's
-- check says which branch ran.
--
-- Not `concurrently`: Supabase runs each migration file in a transaction,
-- where Postgres forbids it (.squawk.toml). The build takes a share lock on
-- `chapters` (writes wait, reads don't) for the moment one row per chapter
-- takes to index.

set local lock_timeout = '5s';

do $$
declare
  v_shared integer;
begin
  select count(*) into v_shared
    from (
      select directory_id
        from public.chapters
       where directory_id is not null
         and synthetic = false
       group by directory_id
      having count(*) > 1
    ) dupes;

  if v_shared > 0 then
    raise warning
      'chapters_directory_id_unique not built: % directory row(s) are linked by more than one real chapter; idx_chapters_directory_id kept (#7845)',
      v_shared;
    return;
  end if;

  drop index if exists public.idx_chapters_directory_id;

  create unique index if not exists chapters_directory_id_unique
    on public.chapters (directory_id)
    where directory_id is not null and synthetic = false;
end
$$;
