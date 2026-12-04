-- A revision number on each event's agenda (#6483), so two officers saving
-- the same agenda at once can't drop each other's New business items or
-- Tabled marks.
--
-- WHAT CHANGES
--
-- 1. `events.agenda_revision integer not null default 0`. Every row starts
--    at 0.
--
-- 2. A BEFORE UPDATE trigger adds one to it whenever `agenda` changes,
--    whoever writes it: the agenda editor's `PATCH /v1/events/:id`, Add to
--    next meeting's agenda and its Undo, or a hand edit. A write that leaves
--    `agenda` as it was leaves the number too.
--
-- A save that names the revision it was edited from is written with
-- `where agenda_revision = <that>`. Under READ COMMITTED a second save that
-- waited on the first one's row lock re-reads the row, finds the number
-- moved, and writes nothing, so the API answers it 409 `event.agenda_stale`
-- and the editor re-reads, re-applies its own change and saves again. A
-- save without the number (phone builds from before it) is written as
-- before.
--
-- Locks. The column's constant default rewrites nothing (ACCESS EXCLUSIVE
-- for the catalog change only). Creating the trigger takes SHARE ROW
-- EXCLUSIVE on `events`.

alter table public.events
  add column agenda_revision integer not null default 0;

comment on column public.events.agenda_revision is
  'Moves by one each time agenda changes (trigger events_bump_agenda_revision, #6483). A save naming a stale value is refused.';

create or replace function public.events_bump_agenda_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.agenda is distinct from old.agenda then
    new.agenda_revision := old.agenda_revision + 1;
  else
    -- Only the trigger moves it: a write that names it keeps the stored one.
    new.agenda_revision := old.agenda_revision;
  end if;
  return new;
end;
$$;

revoke all on function public.events_bump_agenda_revision() from public, anon, authenticated;

create trigger events_bump_agenda_revision
  before update on public.events
  for each row
  execute function public.events_bump_agenda_revision();
