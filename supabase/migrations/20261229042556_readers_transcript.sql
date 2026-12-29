-- What a reader sees of a posted meeting's transcript (#9375; Paul,
-- 2026-12-28: "Yes, in the transcript too"). The minutes never name who owes
-- the chapter money, and everyone who can read them can open the transcript
-- below them, so it says "two members" there as well.
--
-- * `meetings.transcript` becomes what everyone reads, Frapp Intelligence
--   included. The API writes it once the minutes are posted. Until then it is
--   blank, and readers see no transcript; null still means no recording.
-- * `meetings.whole_transcript` is new: what was said, word for word, for the
--   officers who can edit the minutes.
-- * `meetings.transcript_tried_at` is when the API last asked for
--   `transcript`, so one that can't be made is not asked for every few
--   minutes.
--
-- The old name holds the safe text on purpose: the API that is still running
-- while this is applied, or one rolled back to, reads `transcript`, and so
-- can't show or index a whole one.
--
-- What follows them:
-- * `meetings_keep_transcript_on_post` fills `whole_transcript`, and drops the
--   readers' text made from an earlier one.
-- * `corpus_follow_meeting`: Ask's index follows `transcript`.
-- * `trg_meetings_updated_at`: writing the readers' text is not an edit. The
--   officer's next save is checked against `updated_at`, and would be refused.
--
-- Promotion: apply before the API that writes `transcript`. Two data steps, at
-- the end: every stored transcript moves to `whole_transcript`, in the minutes
-- Undo could still bring back too, and Ask's index drops what it cut from them
-- and reads those minutes again. Until the new API is up, nobody sees a
-- transcript. Its sweep then makes the readers' text, a few sets of minutes
-- every ten minutes. To check:
--   select count(*) from public.meetings
--    where whole_transcript is null and transcript is not null;
-- gives 0, and
--   select count(*) from public.meetings
--    where status = 'posted' and transcript = '';
-- falls to 0 in chapters with Frapp Intelligence on.
-- Rollback: a forward migration that sets `transcript` to `whole_transcript`
-- where that is not null, restores the three triggers as 20261117195822,
-- 20261112165050 and 20261112165010 made them, then drops the index and the
-- two columns, once no deployed API reads them. It shows every reader the
-- whole transcripts again.

set local lock_timeout = '5s';

alter table public.meetings
  add column if not exists whole_transcript text,
  add column if not exists transcript_tried_at timestamptz;

comment on column public.meetings.transcript is
  'The recording''s transcript as readers and Ask see it: a count where it named who owes the chapter money. Written by the API after posting: blank until then, null without a recording. See 20261229042556_readers_transcript.sql.';
comment on column public.meetings.whole_transcript is
  'The recording''s transcript, word for word, copied from meeting_recordings when the minutes are posted. Only for officers who can edit the minutes. See 20261229042556_readers_transcript.sql.';
comment on column public.meetings.transcript_tried_at is
  'When the API last asked for transcript to be made. See 20261229042556_readers_transcript.sql.';
comment on table public.meeting_recordings is
  'One meeting''s uploaded recording: where its upload and transcription stand, and the transcript. The audio is kept for playback until the minutes are posted; posting copies the transcript onto meetings.whole_transcript and removes this row. See 20261112210000_meeting_recordings.sql and 20261229042556_readers_transcript.sql.';

-- What the sweep looks for. Empty but for the last few minutes' posts.
create index if not exists idx_meetings_transcript_due
  on public.meetings (posted_at)
  where status = 'posted' and transcript = '';

create or replace function public.meetings_keep_transcript_on_post()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  select r.transcript
    into new.whole_transcript
    from public.meeting_recordings r
   where r.meeting_id = new.id
     and r.status = 'ready'
     and r.transcript is not null;
  if not found then
    new.whole_transcript := old.whole_transcript;
  end if;
  if new.whole_transcript is distinct from old.whole_transcript then
    new.transcript := '';
    new.transcript_tried_at := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.meetings_keep_transcript_on_post()
  from public, anon, authenticated;

create or replace function public.corpus_follow_meeting()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    perform public.drop_corpus_source(old.chapter_id, 'meeting_minutes', old.id);
    return old;
  end if;
  -- Only posted minutes are indexed. A draft is its author's.
  if new.status <> 'posted' then
    if tg_op = 'UPDATE' and old.status = 'posted' then
      perform public.drop_corpus_source(new.chapter_id, 'meeting_minutes', new.id);
    end if;
    return new;
  end if;
  if tg_op = 'INSERT'
     or old.status <> 'posted'
     or new.content is distinct from old.content
     or new.meeting_type is distinct from old.meeting_type
     or new.other_label is distinct from old.other_label
     or new.event_name is distinct from old.event_name
     or new.event_start_time is distinct from old.event_start_time
     or new.transcript is distinct from old.transcript
  then
    perform public.note_corpus_source(
      new.chapter_id, 'meeting_minutes', new.id,
      coalesce(new.updated_by, new.posted_by, new.created_by));
  end if;
  return new;
end;
$$;

revoke execute on function public.corpus_follow_meeting()
  from public, anon, authenticated;

drop trigger if exists trg_meetings_updated_at on public.meetings;
create trigger trg_meetings_updated_at
  before update on public.meetings
  for each row
  when (
    new.status is distinct from old.status
    or (new.transcript is not distinct from old.transcript
        and new.transcript_tried_at is not distinct from old.transcript_tried_at)
  )
  execute function update_updated_at();

-- ─── Transcripts kept so far are whole ones ────────────────────────────────

update public.meetings
   set whole_transcript = transcript,
       transcript = ''
 where transcript is not null
   and whole_transcript is null;

-- And in minutes deleted a moment ago, which Undo puts back as they were held
-- (20261229031225_minutes_delete_undo.sql).
update public.deleted_minutes d
   set held = (
     select jsonb_agg(
              case when part ->> 'table' = 'meetings' then
                part || jsonb_build_object('rows', (
                  select jsonb_agg(
                           case when jsonb_typeof(minutes -> 'transcript') = 'string'
                                 and minutes ->> 'whole_transcript' is null
                             then minutes || jsonb_build_object(
                                    'whole_transcript', minutes -> 'transcript',
                                    'transcript', '')
                             else minutes
                           end)
                    from jsonb_array_elements(part -> 'rows') as minutes))
              else part
              end
              order by place)
       from jsonb_array_elements(d.held) with ordinality as parts(part, place))
 where jsonb_typeof(d.held) = 'array'
   and jsonb_array_length(d.held) > 0;
