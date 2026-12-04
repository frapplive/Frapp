# 20261204164948_event_agenda_revision.sql

<!-- One page per migration: its promotion entry and its rollback recipe.
     check:migration-safety reads the two headings below. Shared procedure
     lives in ../promotion.md and ../../db-rollback-playbook.md; link to it,
     don't copy it. -->

`events.agenda_revision`, moved by one by a trigger each time an event's `agenda` changes, so a stale agenda save is refused instead of dropping another officer's New business item or Tabled mark (#6483).

## Promotion

- **Purpose**: `events` gains `agenda_revision integer not null default 0`, and the BEFORE UPDATE trigger `events_bump_agenda_revision` sets it to the stored value plus one when `agenda` changes, and back to the stored value otherwise, so only the trigger moves it. Writes no rows.
- **Checks**: `select count(*) from public.events where agenda_revision <> 0;` is `0` straight after; `select tgname from pg_trigger where tgrelid = 'public.events'::regclass and tgname = 'events_bump_agenda_revision';` returns one row; saving an agenda in the app then shows that event's `agenda_revision` at `1`.
- **Promoter notes**: apply before the API that writes against the column; the API before it never names it. Phone builds from before it don't send the revision and save as before, so no client order matters.

## Rollback

Not worth reverting on its own: an unused column and a trigger that only moves it break nothing. If it must go, deploy an API that no longer names `agenda_revision` first, then a forward migration ([playbook](../../db-rollback-playbook.md#3-undo-one-migration)):

```sql
drop trigger if exists events_bump_agenda_revision on public.events;
drop function if exists public.events_bump_agenda_revision();
alter table public.events drop column if exists agenda_revision;
```
