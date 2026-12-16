-- A recording phone that stops beating is told (#8045, step 4).
--
-- WHAT CHANGES
--
-- `meeting_live_recordings.told_paused_at`: when the API pushed "Recording
-- may have stopped" to the member recording, because the phone's minute
-- beats stopped arriving without the stop that takes the row away (iOS
-- suspended the app, a call took the microphone, the phone died or lost
-- signal). Null until then; a fresh beat sets it back to null, so a second
-- lapse is told again. One push per lapse: the scheduled sweep claims the
-- row by setting it before it sends.
--
-- Locks. ADD COLUMN with no default is a catalogue change: ACCESS
-- EXCLUSIVE on `meeting_live_recordings` for an instant, no rewrite. The
-- partial index is built on a table of a handful of rows.

alter table public.meeting_live_recordings
  add column if not exists told_paused_at timestamptz;

create index if not exists idx_meeting_live_recordings_untold
  on public.meeting_live_recordings (seen_at)
  where told_paused_at is null;

comment on column public.meeting_live_recordings.told_paused_at is
  'When the recording member was pushed "Recording may have stopped" for this lapse in beats; null again after the next beat. See 20261216025153_meeting_live_recordings_told_paused.sql.';
