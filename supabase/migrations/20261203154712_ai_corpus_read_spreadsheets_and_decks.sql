-- The AI corpus reads Excel workbooks and PowerPoint decks (#6667, part of
-- #6666, 2026-12-03). Until now `DocumentTextExtractor` skipped them as
-- `unsupported_type`, and a skipped source is not retried until it changes,
-- so the ones already uploaded or synced from Drive would stay unread. This
-- puts those back in the indexer's queue. It touches only the index's own
-- bookkeeping: no document, passage or member row changes.
--
-- Matched by declared type, or by the stored file's extension for a row with
-- no type or a generic one. A file that still can't be read (a damaged one)
-- is skipped again by its run with the right reason. They wait half an hour
-- first: a deploy applies migrations before the new API is serving, and the
-- old API would skip them again.

update public.corpus_sources cs
   set status = 'pending',
       skip_reason = null,
       attempts = 0,
       next_attempt_at = now() + interval '30 minutes'
  from public.chapter_documents d
 where cs.source_type = 'chapter_document'
   and cs.source_id = d.id
   and cs.chapter_id = d.chapter_id
   and cs.status = 'skipped'
   and cs.skip_reason = 'unsupported_type'
   and (
     d.content_type in (
       'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
       'application/vnd.openxmlformats-officedocument.presentationml.presentation'
     )
     or lower(d.storage_path) ~ '\.(xlsx|pptx)$'
   );
