# 20261207041459_ai_suggestion_source_position.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Adds `ai_suggestions.source_position`, a suggestion's place among what its source proposes now, so a meeting's suggested tasks list in the order of the minutes even after an edit writes a newer batch (#5489).

## Promotion

- **Purpose**: `ai_suggestions` gains a nullable `source_position smallint` column (0 to 199). The API writes it when it reconciles a source's suggestions (posted minutes, on every save) and orders a source's list by it. Rows written before stay null until their minutes are next saved, and list in the old order meanwhile.
- **Checks**: `select column_name, data_type from information_schema.columns where table_name = 'ai_suggestions' and column_name = 'source_position';` returns one row, `smallint`.
- **Promoter notes**: additive, no data written. The migration must apply before this API serves: every suggestion insert (minutes, Ask cards, This time last year) writes the column and a source's list orders by it, so this API on the old schema fails both. The old API never touches the column, so applying the migration early is safe.

## Rollback

Rarely worth it: a null column changes nothing for the old API. If it must go, revert the API first: this API writes `source_position` on every suggestion insert and orders a source's list by it, so dropping the column under it fails every new suggestion and every meeting's list. Then, in a forward migration:

```sql
alter table public.ai_suggestions drop column if exists source_position;
```
