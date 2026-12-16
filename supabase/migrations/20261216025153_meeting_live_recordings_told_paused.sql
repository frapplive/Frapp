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
-- `meeting_live_recordings.watched`: the phone's last beat said its beats
-- keep coming while it records, which is true of an iPhone recording (its
-- audio keeps Frapp running) and not of Android (which holds the app's
-- timers with the screen off) or of a recording paused. Only a watched row
-- is told, so a silence that is only a sleeping timer never reaches anyone.
-- False on every existing row, so nothing recorded before this is told.
--
-- Locks. ADD COLUMN with no default, and with a constant default, is a
-- catalogue change: ACCESS EXCLUSIVE on `meeting_live_recordings` for an
-- instant, no rewrite. The partial index is built on a small table (one
-- row per recording a phone started and never cleared).

alter table public.meeting_live_recordings
  add column if not exists told_paused_at timestamptz,
  add column if not exists watched boolean not null default false;

create index if not exists idx_meeting_live_recordings_untold
  on public.meeting_live_recordings (seen_at)
  where told_paused_at is null and watched;

comment on column public.meeting_live_recordings.told_paused_at is
  'When the recording member was pushed "Recording may have stopped" for this lapse in beats; null again after the next beat. See 20261216025153_meeting_live_recordings_told_paused.sql.';
