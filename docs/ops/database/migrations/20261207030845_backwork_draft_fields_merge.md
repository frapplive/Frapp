# 20261207030845_backwork_draft_fields_merge.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds three functions that merge a backwork draft's fields in Postgres, so a review-table edit and an upload AI fill landing on the same draft no longer erase each other (#5237).

## Promotion

- **Purpose**: `backwork_edit_draft_fields(chapter, uploader, ids, set, clear)` sets and clears keys on the uploader's drafts and takes them off `ai_filled`; `backwork_apply_ai_fill(chapter, uploader, id, fields, outcome, course_read)` sets only still-empty keys (and neither department nor course number when either changed since the fill read them), adds them to `ai_filled` and sets `ai_fill`; `backwork_replace_draft_file(chapter, uploader, id, path, hash)` swaps a checked draft's file and removes `pages_unchecked` and `ai_fill`, keeping every other key. Each computes its change from the row as it stands at the write. Both keep the API's filters (chapter, uploader, `draft_fields is not null`) and are service role only. No table, column or row changes.
- **Checks**: `select proname from pg_proc where proname in ('backwork_edit_draft_fields', 'backwork_apply_ai_fill', 'backwork_replace_draft_file');` lists all three; `select has_function_privilege('authenticated', 'public.backwork_apply_ai_fill(uuid, uuid, uuid, jsonb, text, jsonb)', 'execute');` answers false.
- **Promoter notes**: Additive and writes no rows. Push it before the API that calls the functions: that API's draft edits, page checks (with or without a new file) and AI fills fail until they exist. An older API ignores them. No manual steps.

## Rollback

Not worth reverting on its own: the functions hold no data. To undo, roll back the API that calls them first (it edits, checks and fills drafts through them), then a forward migration drops them ([playbook](../../db-rollback-playbook.md#decision-matrix)).

```sql
drop function if exists public.backwork_edit_draft_fields(uuid, uuid, uuid[], jsonb, text[]);
drop function if exists public.backwork_apply_ai_fill(uuid, uuid, uuid, jsonb, text, jsonb);
drop function if exists public.backwork_replace_draft_file(uuid, uuid, uuid, text, text);
```
