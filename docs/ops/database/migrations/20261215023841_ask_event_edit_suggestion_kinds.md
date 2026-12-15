# 20261215023841_ask_event_edit_suggestion_kinds.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

Lets `ai_suggestions.kind` hold `agenda_items` and `event_change`, the cards Ask makes to add to an event's agenda and to change an existing event (#7997).

## Promotion

- **Purpose**: the kind check lists the two new kinds; nothing else changes and no data is written.
- **Checks**: `select pg_get_constraintdef(oid), convalidated from pg_constraint where conname = 'ai_suggestions_kind_check';` lists `agenda_items` and `event_change`, and `convalidated` is true.
- **Promoter notes**: apply before the API that proposes the new kinds. An older API never writes them, so the order is only that way round.

## Rollback

Not worth reverting on its own: the wider check accepts every row the old one did. To take the kinds out, first remove any rows that hold them (they expire after a day), then put the old list back:

```sql
delete from public.ai_suggestions where kind in ('agenda_items', 'event_change');
alter table public.ai_suggestions drop constraint if exists ai_suggestions_kind_check;
alter table public.ai_suggestions
  add constraint ai_suggestions_kind_check
    check (kind in ('task', 'event', 'points', 'new_event'));
```
