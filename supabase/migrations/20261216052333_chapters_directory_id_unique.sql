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
-- Not `concurrently`: Supabase runs each migration file in a transaction,
-- where Postgres forbids it (.squawk.toml). The build takes a share lock on
-- `chapters` (writes wait, reads don't) for the moment one row per chapter
-- takes to index. It fails, and the migration with it, if two real chapters
-- already share a row: the ledger page has the check to run first.

set local lock_timeout = '5s';

drop index if exists public.idx_chapters_directory_id;

create unique index if not exists chapters_directory_id_unique
  on public.chapters (directory_id)
  where directory_id is not null and synthetic = false;
