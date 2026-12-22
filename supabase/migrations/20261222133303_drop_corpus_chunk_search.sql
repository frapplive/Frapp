-- Drops `corpus_chunk_search` and the function that wrote it (#8551). A corpus
-- search reads `corpus_search_rows` since
-- 20261222131053_corpus_search_reads_in_one_pass.sql, and the trigger on
-- `corpus_chunks` writes that one.
--
-- Locks: dropping its foreign key stops everything that uses `corpus_chunks`
-- for the moment the drop takes. It first waits for searches and writes that
-- are running, with new ones queued behind it, and gives up after
-- `lock_timeout`; rerun it. That lock comes first, before this holds anything:
-- taken later, it can deadlock with a transaction that has read
-- `corpus_chunks` and is about to write to it.
--
-- Promotion: safe before or after the API, which never names the table.
-- Check: select to_regclass('public.corpus_chunk_search');   -- null
-- Rollback: nothing to bring back on its own. To undo both, see the rollback
-- in 20261222131053_corpus_search_reads_in_one_pass.sql.

set local lock_timeout = '3s';

-- In a block, because a bare `lock table` needs a `begin` that
-- `supabase db push` does not send.
do $$
begin
  lock table public.corpus_chunks in access exclusive mode;
end;
$$;

drop table public.corpus_chunk_search;
drop function public.write_corpus_chunk_search();
