-- Undo for linking minutes to a meeting (#8302).
--
-- Minutes started with no meeting get one later, with an Undo beside it.
-- Two nullable columns on `meetings`:
--
-- * `event_linked_at`: when they were linked. Posting or undoing clears it.
--   The people a linked recording has to be told about are told once this is
--   old enough that Undo has passed (`MeetingRecordingService`).
-- * `event_link_undo`: what linking wrote over (name, start, type), who
--   linked them and whether it made the event, so undoing puts it back.
--
-- Promotion: run before the API that writes them. Two nullable columns with
-- no default: no rewrite, no row changed, and the API already running ignores
-- them. Check:
--   select count(*) from information_schema.columns
--    where table_name = 'meetings'
--      and column_name in ('event_linked_at', 'event_link_undo');   -- 2
-- Rollback: a forward migration that drops both columns, after the API that
-- reads them is rolled back. Nothing else reads them.

set local lock_timeout = '5s';

alter table public.meetings
  add column if not exists event_linked_at timestamptz,
  add column if not exists event_link_undo jsonb;

comment on column public.meetings.event_linked_at is
  'When these minutes were linked to a meeting after they were started, until they are posted or the link is undone.';
comment on column public.meetings.event_link_undo is
  'What linking wrote over, for Undo: { event_name, event_start_time, meeting_type, made_event, linked_by }.';
