-- What a reader sees of a posted meeting's transcript (#9375; Paul,
-- 2026-12-28: "Yes, in the transcript too"). The minutes never name who owes
-- the chapter money, and everyone who can read them can open the transcript
-- below them, so it says "two members" there as well.
--
-- * `meetings.transcript` becomes what everyone reads, Frapp Intelligence
--   included. The API writes it once the minutes are posted; until then it is
--   null, and readers see no transcript.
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
-- * `read_resources` marks minutes as recorded by `whole_transcript`. Nothing
--   else in it changes.
--
-- Promotion: apply before the API that writes `transcript`. One data step, at
-- the end: every stored transcript moves to `whole_transcript`, and Ask's index
-- drops what it cut from them and reads those minutes again. Until the new API
-- is up, nobody sees a transcript. Its sweep then makes the readers' text, a
-- few sets of minutes every ten minutes. To check:
--   select count(*) from public.meetings
--    where whole_transcript is null and transcript is not null;
-- gives 0, and
--   select count(*) from public.meetings
--    where status = 'posted' and whole_transcript is not null
--      and transcript is null;
-- falls to 0 in chapters with Frapp Intelligence on.
-- Rollback: a forward migration that sets `transcript` to `whole_transcript`
-- where that is not null, restores the three triggers and the function as
-- 20261117195822, 20261112165050, 20261112165010 and 20261223031801 made
-- them, then drops the index and the two columns, once no deployed API reads
-- them. It shows every reader the whole transcripts again.

set local lock_timeout = '5s';

alter table public.meetings
  add column if not exists whole_transcript text,
  add column if not exists transcript_tried_at timestamptz;

comment on column public.meetings.transcript is
  'The recording''s transcript as readers and Ask see it: a count where it named who owes the chapter money. Written by the API after posting; null beside a whole_transcript means not written yet. See 20261229042556_readers_transcript.sql.';
comment on column public.meetings.whole_transcript is
  'The recording''s transcript, word for word, copied from meeting_recordings when the minutes are posted. Only for officers who can edit the minutes. See 20261229042556_readers_transcript.sql.';
comment on column public.meetings.transcript_tried_at is
  'When the API last asked for transcript to be made. See 20261229042556_readers_transcript.sql.';
comment on table public.meeting_recordings is
  'One meeting''s uploaded recording: where its upload and transcription stand, and the transcript. The audio is kept for playback until the minutes are posted; posting copies the transcript onto meetings.whole_transcript and removes this row. See 20261112210000_meeting_recordings.sql and 20261229042556_readers_transcript.sql.';

-- What the sweep looks for. Empty but for the last few minutes' posts.
create index if not exists idx_meetings_transcript_due
  on public.meetings (posted_at)
  where status = 'posted'
    and whole_transcript is not null
    and transcript is null;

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
    new.transcript := null;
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

create or replace function public.read_resources(
  p_auth_id uuid,
  p_chapter_id uuid,
  p_every_file boolean
)
returns json
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
begin
  select u.id into v_user_id
  from users u
  join members m on m.user_id = u.id and m.chapter_id = p_chapter_id
  where u.supabase_auth_id = p_auth_id
    and u.deleted_at is null;
  if v_user_id is null then
    return null;
  end if;

  return (
    with folders as materialized (
      select f
      from chapter_document_folders f
      where f.chapter_id = p_chapter_id
    ),
    files as materialized (
      select d
      from chapter_documents d
      where d.chapter_id = p_chapter_id
        and (
          p_every_file
          -- Opens a folder whose own list leaves the reader out.
          or d.also_seen_by is not null
          or d.event_id is not null
          -- A repeating meeting's folder shows only with something in it.
          or d.folder in (
            select (x.f).name
            from folders x
            where (x.f).minutes_series_key is not null
              and (x.f).minutes_series_key <> 'root'
          )
        )
    ),
    minutes as materialized (
      select
        m.id, m.chapter_id, m.event_id, m.event_name, m.event_start_time,
        m.meeting_type, m.other_label, m.status, m.content, m.created_by,
        m.updated_by, m.posted_by, m.posted_at, m.created_at, m.updated_at,
        m.readers_added,
        -- The flag alone: Resources never shows a recording's text.
        m.whole_transcript is not null as has_transcript
      from meetings m
      where m.chapter_id = p_chapter_id
        and m.status = 'posted'
        and m.id in (select (x.d).meeting_id from files x)
    )
    select json_build_object(
      'user_id', v_user_id,
      'chapter', (
        select to_json(c) from chapters c where c.id = p_chapter_id
      ),
      'memberships', (
        select coalesce(
          json_agg(
            json_build_object(
              'chapter_id', g.chapter_id,
              'group_id', g.group_id,
              'user_id', g.user_id,
              'kind', g.kind
            )
          ),
          '[]'::json
        )
        from chapter_group_memberships g
        where g.chapter_id = p_chapter_id and g.user_id = v_user_id
      ),
      'folders', (
        select coalesce(json_agg(to_json(x.f)), '[]'::json) from folders x
      ),
      'files', (
        select coalesce(json_agg(to_json(x.d)), '[]'::json) from files x
      ),
      'minutes', (
        select coalesce(json_agg(to_json(m)), '[]'::json) from minutes m
      ),
      'events', (
        select coalesce(json_agg(to_json(e)), '[]'::json)
        from events e
        where e.chapter_id = p_chapter_id
          and e.id in (
            select (x.d).event_id from files x
            union
            select m.event_id from minutes m
          )
      )
    )
  );
end;
$$;

-- The API's service-role client is the only caller.
revoke all on function public.read_resources(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.read_resources(uuid, uuid, boolean)
  to service_role;

-- ─── Transcripts kept so far are whole ones ────────────────────────────────

update public.meetings
   set whole_transcript = transcript,
       transcript = null
 where transcript is not null
   and whole_transcript is null;
