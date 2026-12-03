# 20261203154712_ai_corpus_read_spreadsheets_and_decks.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Queues the chapter documents the AI index skipped as `unsupported_type` because they were Excel (.xlsx) or PowerPoint (.pptx) files, now that the API reads both (#6667, part of #6666).

## Promotion

- **Purpose**: every `corpus_sources` row of a .xlsx or .pptx document that was `skipped` / `unsupported_type` becomes `pending` with its tries reset, so the indexer's sweep reads it from half an hour after the migration. Data only, on the index's bookkeeping table; no schema change.
- **Checks**: this counts, by status, the rows the migration's own predicate covers; after it runs there is no `unsupported_type` row, and once the API with the new extractor has run for a while, most are `indexed` (a damaged or huge file is `unreadable` or `too_large`). About 484 rows on staging on 2026-12-03; production has no chapters yet.

  ```sql
  select cs.status, cs.skip_reason, count(*)
    from corpus_sources cs
    join chapter_documents d on d.id = cs.source_id and d.chapter_id = cs.chapter_id
   where cs.source_type = 'chapter_document'
     and (d.content_type in (
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation')
          or lower(d.storage_path) ~ '\.(xlsx|pptx)$')
   group by 1, 2;
  ```
- **Promoter notes**: the rows wait 30 minutes so the API that reads these formats is serving by then; an older API that claims them re-skips them as `unsupported_type`, and they would need this again. If a deploy takes longer than that, run the migration's `update` again by hand afterwards. Each row costs one embedding run through the gateway (`corpus.embed`), in the chapter's AI spend.

## Rollback

Not worth reverting: a queued row only gets read. To stop the backfill's indexing, put back only the rows this migration queued and that haven't been tried yet (`attempts = 0`, due from its own 30-minute mark), with the same predicate, as a forward migration
([playbook](../../db-rollback-playbook.md#decision-matrix)). A file uploaded or edited since is pending at a new revision with its own tries and is left alone.

```sql
update public.corpus_sources cs
   set status = 'skipped', skip_reason = 'unsupported_type'
  from public.chapter_documents d
 where cs.source_type = 'chapter_document'
   and cs.source_id = d.id and cs.chapter_id = d.chapter_id
   and cs.status = 'pending' and cs.attempts = 0
   and cs.revision = cs.indexed_revision
   and (d.content_type in (
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation')
        or lower(d.storage_path) ~ '\.(xlsx|pptx)$');
```
