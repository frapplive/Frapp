-- An event type's colour in the new look (#6449, the cutover's backend).
--
-- The new Calendar draws each event in its type's colour: one of a fixed
-- eight, named by key (`eventTypeColor` in @repo/theme/tokens; Paul,
-- 2026-11-28). Every type carries one, so `color_key` is never null:
--
--   * a type already here takes the eight in order, by its place in its
--     chapter's list, repeating past eight (the backfill below);
--   * the API gives a new type the key its chapter uses least
--     (`nextEventTypeColorKey` in @repo/validation), or the one the officer
--     picked;
--   * the default covers only a row written by anything else: an API from
--     before this, during the deploy, or SQL run by hand.
--
-- `color` (#5311) is the legacy screens' hue, a hex from a different list of
-- six. It is left exactly as it is and goes with those screens at the
-- cutover's Stage 5. Nothing here reads or writes it.
--
-- The API accepts only the eight keys (`EVENT_TYPE_COLOR_KEYS` in
-- @repo/validation); the column checks only the shape, so adding a ninth
-- needs no migration.

alter table public.event_types
  add column if not exists color_key text not null default 'amber';

do $$
begin
  -- The constraint doubles as the "already ran" marker, so a second run never
  -- deals the colours out again over an officer's picks.
  if not exists (
    select 1 from pg_constraint where conname = 'event_types_color_key_shape'
  ) then
    -- A backfill isn't an edit of the type: leave `updated_at` alone.
    alter table public.event_types disable trigger trg_event_types_updated_at;

    with placed as (
      select
        id,
        row_number() over (
          partition by chapter_id
          order by position, created_at, id
        ) as place
      from public.event_types
    )
    update public.event_types as t
       set color_key = (array[
             'amber', 'coral', 'sky', 'pink', 'sand', 'lime', 'teal', 'green'
           ])[((placed.place - 1) % 8) + 1]
      from placed
     where placed.id = t.id;

    alter table public.event_types enable trigger trg_event_types_updated_at;

    alter table public.event_types
      add constraint event_types_color_key_shape
      check (color_key ~ '^[a-z]{1,24}$');
  end if;
end
$$;

comment on column public.event_types.color_key is
  'The type''s colour in the new look: a key of EVENT_TYPE_COLOR_KEYS (@repo/validation), drawn from eventTypeColor (@repo/theme/tokens). Never null. See 20261202040717_event_type_color_key.sql.';
