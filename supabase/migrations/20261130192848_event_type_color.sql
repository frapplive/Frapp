-- An event type's hue (#5311).
--
-- Activity and the Calendar lead each event with its type's hue, so a formal,
-- a study night and chapter stop looking alike. An officer with
-- `events:update` picks it where types are edited. Null means not picked: the
-- clients then give the type the first hue its chapter isn't using yet, in
-- list order (`eventTypeHues` in @repo/validation), so no row needs a backfill and
-- a new type gets the next unused hue with nothing written.
--
-- The API accepts only the six event-type hues (`EVENT_TYPE_HUES` in
-- @repo/validation); the column checks only the shape, so widening that list
-- needs no migration.

alter table public.event_types
  add column if not exists color text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'event_types_color_hex'
  ) then
    alter table public.event_types
      add constraint event_types_color_hex
      check (color is null or color ~ '^#[0-9A-Fa-f]{6}$');
  end if;
end
$$;

comment on column public.event_types.color is
  'The type''s hue, #RRGGBB from EVENT_TYPE_HUES (@repo/validation), or null when nobody picked one; clients then derive it. See 20261130192848_event_type_color.sql.';
