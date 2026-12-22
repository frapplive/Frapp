-- Drops `corpus_chunks.content_search` and its index (#8551). The corpus
-- search reads a passage's words from `corpus_chunk_search` since
-- 20261222031149_corpus_search_reads_less_from_disk.sql, and nothing else
-- reads this column.
--
-- Locks: the drop rewrites nothing, but it waits for any search that is
-- running, and chat sends queue behind it while it waits. It gives up after
-- `lock_timeout`; rerun it.
--
-- Promotion: safe before or after the API, which never names the column.
-- Check: select count(*) from information_schema.columns
--         where table_name = 'corpus_chunks'
--           and column_name = 'content_search';   -- 0
-- Rollback: add the column and index back as 20261112165050_ai_corpus.sql has
-- them. That rewrites `corpus_chunks` and blocks chat sends meanwhile.

set local lock_timeout = '3s';

alter table public.corpus_chunks drop column content_search;

comment on table public.corpus_chunks is
  'The AI corpus index: a passage of a source and its 1,536-dimension embedding. A search compares corpus_chunk_search, which has a row for each, and reads this for what it finds. Read one chapter at a time through match_corpus_chunks. See 20261112165050_ai_corpus.sql.';
