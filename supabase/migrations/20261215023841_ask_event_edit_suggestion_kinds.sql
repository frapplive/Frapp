-- Ask's edits to an existing event (#7997): two new suggestion kinds.
--
-- `agenda_items` adds items to an event's agenda, and `event_change`
-- changes an event's name, details, place, notes or time. Each is a card
-- the member confirms; the accept writes through the ordinary event
-- services (`ai-suggestion-event-edit-kinds.ts`).
--
-- Locks. Dropping and re-adding the check takes ACCESS EXCLUSIVE on
-- `ai_suggestions` for the moment it takes; `not valid` skips the scan,
-- and the new list is a superset of the old one, so no row can fail it.
-- The validate that follows takes only SHARE UPDATE EXCLUSIVE.

alter table public.ai_suggestions
  drop constraint if exists ai_suggestions_kind_check;
alter table public.ai_suggestions
  add constraint ai_suggestions_kind_check
    check (
      kind in (
        'task',
        'event',
        'points',
        'new_event',
        'agenda_items',
        'event_change'
      )
    ) not valid;
alter table public.ai_suggestions
  validate constraint ai_suggestions_kind_check;
