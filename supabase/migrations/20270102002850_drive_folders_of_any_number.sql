-- #9527. A connected Google Drive has no limit on its folders, levels or files
-- any more (spec/behavior/chapter-docs.md § Google Drive folder). What that
-- needs of the database:
--
-- 1. `chapter_drive_connections.sync_lease_token`: a claim's own name. A pass
--    renews a short lease while it works instead of taking one longer than
--    any pass, and writes only while the row still carries its token, so a
--    pass that lost its lease can't end the next one's.
-- 2. `create_drive_folder_inside`: a synced folder starts with its parent's
--    lists as they are when it is made. Making thousands takes minutes, and a
--    parent an officer closed meanwhile must not get folders inside it that
--    are still open.
-- 3. Two indexes on `chapter_documents`. Renaming, opening or deleting a
--    folder read every file of the chapter, and deleting one also read every
--    chapter's, for the foreign key on `drive_held_folder_id`.
-- 4. `read_resources_summary` compared each folder with every other one.
--
-- Promotion: before the API that reads the token and calls the function. An
-- API without them ignores both. No rows are written, and it is safe to apply
-- twice. The index builds hold off writes to `chapter_documents` for well
-- under a second.
-- To check: `select indexname from pg_indexes where indexname in
-- ('chapter_documents_folder', 'chapter_documents_drive_held_folder');`
-- gives two rows.
-- Rollback: roll the API back first. Then drop `create_drive_folder_inside`,
-- the two indexes and the column, and run the definitions of
-- `claim_chapter_drive_syncs` from 20261116164304 and
-- `read_resources_summary` from 20261229025539 again.

set local lock_timeout = '5s';

-- 1. ------------------------------------------------------------------------

alter table public.chapter_drive_connections
  add column if not exists sync_lease_token uuid;

create or replace function public.claim_chapter_drive_syncs(
  p_now timestamptz,
  p_limit integer,
  p_lease_seconds integer
)
returns setof public.chapter_drive_connections
language sql
security invoker
set search_path = public, pg_temp
as $$
  with due as (
    select c.id
      from public.chapter_drive_connections c
     where (c.sync_lease_until is null or c.sync_lease_until <= p_now)
       and (c.sync_due_at <= p_now or c.status = 'disconnecting')
     order by c.sync_due_at
     limit greatest(p_limit, 0)
       for update skip locked
  )
  update public.chapter_drive_connections c
     set sync_lease_until = p_now + make_interval(secs => p_lease_seconds),
         sync_lease_token = gen_random_uuid(),
         sync_due_at = case
           when c.status = 'disconnecting' then c.sync_due_at
           else p_now + interval '15 minutes'
         end
    from due
   where c.id = due.id
  returning c.*;
$$;

revoke execute on function public.claim_chapter_drive_syncs(timestamptz, integer, integer)
  from public, anon, authenticated;

-- 2. ------------------------------------------------------------------------

create or replace function public.create_drive_folder_inside(
  p_chapter_id uuid,
  p_parent_id uuid,
  p_name text,
  p_sort_order integer,
  p_drive_folder_id text
)
returns setof public.chapter_document_folders
language sql
security invoker
set search_path = public, pg_temp
as $$
  with parent as (
    select f.who_can_see, f.can_edit, f.can_manage
      from public.chapter_document_folders f
     where f.id = p_parent_id
       and f.chapter_id = p_chapter_id
       for update
  )
  insert into public.chapter_document_folders
    (chapter_id, name, sort_order, who_can_see, can_edit, can_manage, drive_folder_id)
  select p_chapter_id, p_name, p_sort_order,
         p.who_can_see, p.can_edit, p.can_manage, p_drive_folder_id
    from parent p
  returning *;
$$;

revoke execute on function public.create_drive_folder_inside(uuid, uuid, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.create_drive_folder_inside(uuid, uuid, text, integer, text)
  to service_role;

-- 3. ------------------------------------------------------------------------

create index if not exists chapter_documents_folder
  on public.chapter_documents (chapter_id, folder)
  where folder is not null;

create index if not exists chapter_documents_drive_held_folder
  on public.chapter_documents (drive_held_folder_id)
  where drive_held_folder_id is not null;

-- 4. ------------------------------------------------------------------------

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
          when p.name is not null and (p.list is null or p.list = n.list)
            then p.name
          else n.name
        end as shown_in
      from named n
      -- Joined, not looked up once a folder: with 5,000 folders side by side
      -- that took seconds. A name is one folder's, so this adds no rows.
      left join named p on p.name = n.first_part || ' / ' || n.second_part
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
