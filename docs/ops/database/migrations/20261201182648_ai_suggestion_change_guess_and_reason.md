# 20261201182648_ai_suggestion_change_guess_and_reason.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Lets the change log of AI suggestions show when someone overrode Frapp's guess on a suggested task card, and why a suggestion was dismissed (Paul, 2026-12-01).

## Promotion

- **Purpose**: `ai_suggestion_change_fields_ok` also takes an optional boolean `guessed` on a field (the proposal compared was Frapp's guess shown on the card), and `ai_suggestion_changes` gains `reason`, a code set only on a dismissal.
- **Checks**: `select public.ai_suggestion_change_fields_ok('{"assignee_ids":{"verdict":"changed","guessed":true}}'::jsonb);` is true, and with `"guessed":"yes"` it is false. `select column_name from information_schema.columns where table_name = 'ai_suggestion_changes' and column_name = 'reason';` returns one row. `select count(*) from ai_suggestion_changes where reason is not null;` answers (0 at first).
- **Promoter notes**: push before the API deploy: the new API writes `reason` and `guessed`. The old API writes neither, and its rows still pass. Writes no data.

## Rollback

Worth reverting only if the column itself causes trouble; the API treats a failed write as a logged warning and the decision still stands. Deploy an API that doesn't write `reason` or `guessed` first, then a forward migration:

```sql
alter table public.ai_suggestion_changes
  drop constraint if exists ai_suggestion_changes_reason_is_a_code;
alter table public.ai_suggestion_changes drop column if exists reason;
update public.ai_suggestion_changes c
   set fields = (
     select coalesce(jsonb_object_agg(f.key, f.value - 'guessed'), '{}'::jsonb)
       from jsonb_each(c.fields) f
   )
 where c.fields::text like '%"guessed"%';
-- Then re-create ai_suggestion_change_fields_ok from 20261122221259_ai_suggestion_changes.sql.
```
