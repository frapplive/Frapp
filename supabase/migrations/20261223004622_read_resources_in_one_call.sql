-- Read a Resources list in one call, and drop the two trial ways (#7606).
--
-- Resources asked for its files 1,000 at a time, then for the folders, the
-- minutes and the events that decide who sees each. `read_resources` answers
-- all of those rows in one call, so the API can ask while its session check is
-- still running. With `p_every_file` it holds every file (the documents list);
-- without, only the files that can change which folders show (the folder list).
--
-- It fetches rows and decides nothing, as `read_channel_open` does (#8716). Who
-- may see a file or a folder stays in the API, which discards the answer when
-- the caller is refused. A caller with no membership in the chapter gets null,
-- so nothing is read for them here.
--
-- The trial (`20261211033614`) kept a second copy of that rule in SQL, twice,
-- and it missed the event files of #8651. Nothing called it unless
-- `RESOURCES_READ_PATH` was set, which this change removes from the API. So
-- `documents_list_for`, `document_folders_for`, `meeting_transcript_flags` and
-- the `resources_reader` role with its policies and grants all go.
--
-- Locks: dropping a policy takes an ACCESS EXCLUSIVE lock on its table, on
-- `members` and `users` among others, so each waits at most `lock_timeout` and
-- the migration fails rather than stall the API; rerun it at a quiet moment.
-- No table is rewritten and no row is touched.
--
-- Promotion: before the API that calls it. An API without it reads as before.
-- To check: `select 1 from pg_proc where proname = 'read_resources';` gives one
-- row, and `select 1 from pg_roles where rolname = 'resources_reader';` none.
-- Rollback: drop `read_resources`; the API falls back to its separate reads.
-- What is dropped here had no caller, so it needs no undoing.

set local lock_timeout = '5s';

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
        m.transcript is not null as has_transcript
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

drop function if exists public.documents_list_for(
  uuid, uuid, boolean, text, text, boolean
);
drop function if exists public.document_folders_for(uuid, uuid);
drop view if exists public.meeting_transcript_flags;

drop policy if exists resources_reader_select on public.members;
drop policy if exists resources_reader_select on public.roles;
drop policy if exists resources_reader_select on public.chapter_groups;
drop policy if exists resources_reader_select on public.users;
drop policy if exists resources_reader_select on public.chapters;
drop policy if exists resources_reader_select on public.chapter_documents;
drop policy if exists resources_reader_select
  on public.chapter_document_folders;
drop policy if exists resources_reader_select on public.meetings;
drop policy if exists resources_reader_select on public.events;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'resources_reader') then
    revoke all on all tables in schema public from resources_reader;
    revoke usage on schema public from resources_reader;
    drop role resources_reader;
  end if;
end
$$;
