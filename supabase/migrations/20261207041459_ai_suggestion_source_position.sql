-- Keep a source's suggestions in the source's order across batches (#5489).
--
-- A meeting's suggested tasks are listed one at a time, in the order of the
-- minutes (spec/behavior/meetings.md § Suggested tasks). `ordinal` is a
-- suggestion's place in its batch only, and an edit to posted minutes writes
-- the items it added or reworded as a fresh, newer batch, so the list put the
-- changed item ahead of items above it in the minutes. `ordinal` can't be
-- renumbered across batches: `(batch_id, ordinal)` is what makes a retried
-- batch write a no-op.
--
-- `ai_suggestions.source_position` (smallint, null): the suggestion's place
-- among what its source proposes now (an action item's place in the minutes),
-- kept current by the API each time the source is reconciled. A source's list
-- orders by it. Null for a suggestion from a source that doesn't reconcile
-- (an Ask card), and for rows written before this until their source is next
-- saved.

alter table public.ai_suggestions
  add column if not exists source_position smallint
    check (source_position between 0 and 199);
