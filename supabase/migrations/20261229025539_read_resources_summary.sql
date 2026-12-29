-- Resources opens without reading every file (#7680, #5584).
--
-- `read_resources` sends every row of a chapter's library: 4,172 files made a
-- 3.5 MB answer, on each open of Resources and of the phone's Chapter tab.
-- The page draws the folders, how many files each holds and the last few that
-- changed, so `read_resources_summary` sends those: a count and a last change
-- for each folder, and only the rows the page names. A folder's own files are
-- read when it is opened.
--
-- The rules stay in the API, as with `read_resources`: this decides nothing
-- about who sees what. A file with no rule of its own is seen by whoever sees
-- its folder, so a folder's count is one number the API keeps or drops with
-- the folder. Every other file is sent as a row, for the API to judge.
--
-- Promotion: before the API that calls it. An API without it reads as before.
-- To check: `select 1 from pg_proc where proname = 'read_resources_summary';`
-- gives one row.
-- Rollback: drop `read_resources_summary`; the API then reads every file.

create or replace function public.read_resources_summary(
  p_auth_id uuid,
  p_chapter_id uuid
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
    named as materialized (
      select
        (x.f).name,
        (x.f).who_can_see as list,
        -- The meetings' own page, which draws all of what it holds. A
        -- repeating meeting's folder also shows only with something in it.
        (x.f).minutes_series_key is not null as is_minutes,
        -- The connected Drive's own folder. The page skips it, so its files
        -- are listed at the top.
        (x.f).drive_folder_id is not null
          and position(' / ' in (x.f).name) = 0 as is_drive,
        split_part((x.f).name, ' / ', 1) as first_part,
        split_part((x.f).name, ' / ', 2) as second_part
      from folders x
    ),
    -- Which folder of the page's first level a folder is drawn in. The first
    -- two parts of its name are never wider than that, provided whoever sees
    -- the folder sees that one too: it is open, or has the same list.
    -- Otherwise a folder stands for itself.
    grouped as materialized (
      select
        n.name, n.list, n.is_minutes, n.is_drive,
        case
          when n.second_part = '' then n.name
          -- Sync shortens a long path to "Chapter files / … / Flyers", whose
          -- first part is the Drive folder's name cut to 40 characters.
          when n.second_part = '…' and exists (
            select 1 from named w
            where w.is_drive
              and (w.list is null or w.list = n.list)
              and n.first_part in (
                w.name,
                btrim(left(w.name, 40)),
                regexp_replace(w.name, ' \(\d+\)$', ''),
                btrim(left(regexp_replace(w.name, ' \(\d+\)$', ''), 40))
              )
          ) then n.first_part || ' / …'
          when exists (
            select 1 from named p
            where p.name = n.first_part || ' / ' || n.second_part
              and (p.list is null or p.list = n.list)
          ) then n.first_part || ' / ' || n.second_part
          else n.name
        end as shown_in
      from named n
    ),
    library as materialized (
      select
        d.id, d.folder, d.created_at, d.pinned_at,
        coalesce(d.drive_modified_at, d.created_at) as changed_at,
        g.shown_in, g.list,
        -- No rule of its own: whoever sees the folder sees it.
        d.who_can_see is null
          and d.also_seen_by is null
          and d.event_id is null
          and d.meeting_id is null as follows_folder,
        g.name is null or g.is_minutes or g.is_drive as is_listed,
        -- An uploader sees their file in a folder that leaves them out. A
        -- Drive copy has no uploader in that sense.
        d.uploaded_by = v_user_id
          and g.list is not null
          and (d.drive_file_id is null or d.drive_link_status is not null)
          as is_own
      from chapter_documents d
      left join grouped g on g.name = d.folder
      where d.chapter_id = p_chapter_id
    ),
    newest as (
      select
        l.id,
        row_number() over (
          -- Its folder's list too: a folder fewer people see, inside one more
          -- do, must not take the places of the files the rest can see.
          partition by l.shown_in, l.list
          order by l.changed_at desc, l.created_at desc, l.id
        ) as place
      from library l
      where l.follows_folder and l.pinned_at is null and not l.is_listed
    ),
    files as materialized (
      select d
      from chapter_documents d
      where d.id in (
        select l.id from library l
        where not l.follows_folder
          or l.is_listed
          or l.is_own
          or l.pinned_at is not null
        union
        -- As many as the page shows under a folder (`GROUP_FILES_SHOWN`),
        -- for each list that folder and the ones inside it have.
        select n.id from newest n where n.place <= 3
        union
        select s.document_id from chapter_document_stars s
        where s.user_id = v_user_id
          and s.chapter_id = p_chapter_id
          and s.document_id is not null
      )
      and d.chapter_id = p_chapter_id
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
      'counts', (
        select coalesce(json_agg(to_json(c)), '[]'::json)
        from (
          select
            l.folder,
            count(*)::int as files,
            max(l.changed_at) as changed_at
          from library l
          where l.follows_folder and l.folder is not null
          group by l.folder
        ) c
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
revoke all on function public.read_resources_summary(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.read_resources_summary(uuid, uuid)
  to service_role;
