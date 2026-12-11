-- One-trip Resources reads, the proof's Way A and Way B (#7606).
--
-- PROOF ONLY. Paul picks one way after the comparison on #7606; the other
-- way's part of this file, and the env switch that chooses between them, are
-- deleted in the same PR before it merges. Nothing here is applied to staging
-- or production without his yes on that issue.
--
-- What `GET /v1/documents` and `GET /v1/documents/folders` decide today in
-- TypeScript (`ChapterDocumentService.findByChapter` / `listFolders`, with
-- `document-access.ts`, `channel-access.ts` `listAdmits`,
-- `RbacService.getChannelAccessHolder`, `MeetingService.readablePosted` and
-- `event-role-targeting.ts` `isEventVisibleWith`), decided here in one
-- statement each, so a read is one database trip:
--
-- 1. Way A: `documents_list_for` and `document_folders_for`, called with
--    `.rpc()` by the service role, the path the API already uses.
-- 2. Way B: the role `resources_reader`, which may read only the columns these
--    two statements name. The API's direct Postgres client (`pg`, Supabase's
--    pooler) sends the same statements as parameterized SQL under a login
--    that is a member of it. The login itself is made by hand, never here,
--    since its password is a secret.
--
-- Both are `security invoker`, so the caller's own privileges and row-level
-- security apply; the service role bypasses RLS as it does on every API read
-- today, and `chapter_id` is matched on every table the statements read, which
-- is what keeps one chapter out of another's rows, as `.eq('chapter_id', …)`
-- does today. `resources_reader` does not bypass RLS: its SELECT policies
-- below admit every row to it, so isolation for Way B is the statement's
-- `chapter_id` matching too, the same guarantee as Way A and as today.
--
-- Locks: functions, a role, grants and policies; no table is rewritten.
-- `create policy` takes a SHARE ROW EXCLUSIVE lock on each table briefly.

-- 1. Way A ------------------------------------------------------------------

-- The chapter's documents `p_user_id` sees, as `GET /v1/documents` lists them:
-- `{documents: [{row, hide_held_folder}], minutes: [...]}`. `row` is the
-- `chapter_documents` row as PostgREST returns it, and `hide_held_folder`
-- says the reader can't see the folder Drive put a held copy in, so the API
-- sends its `drive_held_folder_id` as null. `minutes` holds what each kept
-- minutes row shows (`postedMinutesFacts` builds it in the API).
create or replace function public.documents_list_for(
  p_chapter_id     uuid,
  p_user_id        uuid,
  p_by_folder      boolean,
  p_folder         text,
  p_title_pattern  text,
  p_with_minutes   boolean
)
returns json
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with member as (
    select m.role_ids
    from members m
    where m.user_id = p_user_id
      and m.chapter_id = p_chapter_id
  ),
  -- Re-scoped to the chapter: a stale or foreign id in `role_ids` adds nothing.
  held_roles as (
    select r.id, r.tier_id, r.permissions
    from roles r
    join member m on r.id::text = any (m.role_ids)
    where r.chapter_id = p_chapter_id
  ),
  viewer as (
    select
      exists (select 1 from member) as is_member,
      coalesce((select m.role_ids from member m), '{}'::text[]) as role_ids,
      coalesce(
        (select array_agg(distinct p) from held_roles r, unnest(r.permissions) p),
        '{}'::text[]
      ) as permissions,
      coalesce(
        (select array_agg(e) from (
          select 'role:' || r.id from held_roles r
          union
          select 'tier:' || r.tier_id from held_roles r where r.tier_id is not null
          union
          -- Only a pledge class opens a list (`groupKindOpensChannels`).
          select 'group:' || g.group_id
          from chapter_group_memberships g
          where g.chapter_id = p_chapter_id
            and g.user_id = p_user_id
            and g.kind = 'pledge_class'
            and exists (select 1 from member)
        ) held(e)),
        '{}'::text[]
      ) as entries
  ),
  v as (
    select
      viewer.*,
      '*' = any (viewer.permissions) as wildcard,
      ('*' = any (viewer.permissions) or 'meetings:edit' = any (viewer.permissions))
        as edits_meetings,
      ('*' = any (viewer.permissions) or 'events:update' = any (viewer.permissions))
        as sees_every_event
    from viewer
  ),
  folders as (
    select f.id, f.name, f.who_can_see
    from chapter_document_folders f
    where f.chapter_id = p_chapter_id
  ),
  docs as (
    select d
    from chapter_documents d
    where d.chapter_id = p_chapter_id
      and (not p_by_folder or d.folder is not distinct from p_folder)
      and (p_title_pattern is null or d.title ilike p_title_pattern)
      and (p_with_minutes or d.meeting_id is null)
  ),
  -- Meetings switched off shows no minutes row to anyone (`isModuleEnabled`).
  meetings_on as (
    select coalesce(
      (select (c.enabled_modules -> 'meetings') is distinct from 'false'::jsonb
       from chapters c where c.id = p_chapter_id),
      true
    ) as on_
  ),
  -- `MeetingService.readable` over posted minutes, with the event's read gate
  -- (`isEventVisibleWith`) for everyone but a `meetings:edit` holder.
  readable_minutes as (
    select
      mt.id,
      mt.event_name,
      mt.event_start_time,
      mt.meeting_type,
      mt.other_label,
      json_build_object(
        'tldr', mt.content -> 'tldr',
        'decisions', mt.content -> 'decisions',
        'action_items', mt.content -> 'action_items'
      ) as content,
      mt.transcript is not null as has_transcript
    from meetings mt, v
    where mt.chapter_id = p_chapter_id
      and mt.status = 'posted'
      and mt.id in (select (x.d).meeting_id from docs x)
      and (select on_ from meetings_on)
      and (
        v.edits_meetings
        or exists (
          select 1
          from events e
          where e.id = mt.event_id
            and e.chapter_id = p_chapter_id
            and (
              -- Invites everyone (`eventLimitsAudience` is false).
              (
                coalesce(e.others_invited, coalesce(cardinality(e.required_role_ids), 0) = 0)
                and coalesce(cardinality(e.excluded_role_ids), 0) = 0
                and coalesce(cardinality(e.excluded_user_ids), 0) = 0
              )
              or v.sees_every_event
              -- `filterVisibleEvents` reads someone who is not a member as
              -- holding no role and named in no list (not refused outright,
              -- as `isEventVisibleTo` does for one event).
              or (
                case
                  when v.is_member
                    and (p_user_id = any (e.required_user_ids)
                         or p_user_id = any (e.optional_user_ids)) then true
                  when v.is_member and p_user_id = any (e.excluded_user_ids) then false
                  when e.required_role_ids && v.role_ids
                    or e.optional_role_ids && v.role_ids then true
                  when e.excluded_role_ids && v.role_ids then false
                  else coalesce(
                    e.others_invited,
                    coalesce(cardinality(e.required_role_ids), 0) = 0
                  )
                end
              )
            )
        )
      )
  ),
  -- `canSeeDocument`: a minutes row needs its minutes readable and has no
  -- uploader's pass; an upload or linked file is its uploader's; anyone else
  -- passes the folder's list and the file's own (`listAdmits`).
  seen as (
    select
      x.d,
      hf.id is not null
        and not (hf.who_can_see is null or v.wildcard or hf.who_can_see && v.entries)
        as hide_held_folder
    from docs x
    cross join v
    left join folders hf on hf.id = (x.d).drive_held_folder_id
    where ((x.d).meeting_id is null
           or (x.d).meeting_id in (select rm.id from readable_minutes rm))
      and (
        (
          (x.d).meeting_id is null
          and (x.d).uploaded_by = p_user_id
          and not ((x.d).drive_file_id is not null and (x.d).drive_link_status is null)
        )
        or (
          (select coalesce(
             f.who_can_see is null or v.wildcard or f.who_can_see && v.entries,
             true)
           from folders f where f.name = (x.d).folder) is not false
          and (
            (x.d).who_can_see is null
            or v.wildcard
            or (x.d).who_can_see && v.entries
          )
        )
      )
  )
  select json_build_object(
    'documents', coalesce(
      (select json_agg(json_build_object('row', to_json(s.d), 'hide_held_folder', s.hide_held_folder))
       from seen s),
      '[]'::json
    ),
    'minutes', coalesce(
      (select json_agg(to_json(rm)) from readable_minutes rm),
      '[]'::json
    )
  );
$$;

-- The chapter's folders `p_user_id` sees, each with their level in it, as
-- `GET /v1/documents/folders` lists them: `[{row, my_level, my_can_add}]`.
create or replace function public.document_folders_for(
  p_chapter_id uuid,
  p_user_id    uuid
)
returns json
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with member as (
    select m.role_ids
    from members m
    where m.user_id = p_user_id
      and m.chapter_id = p_chapter_id
  ),
  held_roles as (
    select r.id, r.tier_id, r.permissions
    from roles r
    join member m on r.id::text = any (m.role_ids)
    where r.chapter_id = p_chapter_id
  ),
  viewer as (
    select
      exists (select 1 from member) as is_member,
      coalesce((select m.role_ids from member m), '{}'::text[]) as role_ids,
      coalesce(
        (select array_agg(distinct p) from held_roles r, unnest(r.permissions) p),
        '{}'::text[]
      ) as permissions,
      -- Levels name tiers and roles only (`levelIn` reads no groups).
      coalesce(
        (select array_agg(e) from (
          select 'role:' || r.id from held_roles r
          union
          select 'tier:' || r.tier_id from held_roles r where r.tier_id is not null
        ) held(e)),
        '{}'::text[]
      ) as level_entries,
      coalesce(
        (select array_agg(e) from (
          select 'role:' || r.id from held_roles r
          union
          select 'tier:' || r.tier_id from held_roles r where r.tier_id is not null
          union
          select 'group:' || g.group_id
          from chapter_group_memberships g
          where g.chapter_id = p_chapter_id
            and g.user_id = p_user_id
            and g.kind = 'pledge_class'
            and exists (select 1 from member)
        ) held(e)),
        '{}'::text[]
      ) as entries
  ),
  v as (
    select
      viewer.*,
      '*' = any (viewer.permissions) as wildcard,
      ('*' = any (viewer.permissions) or 'chapter_docs:manage' = any (viewer.permissions))
        as manages_docs,
      ('*' = any (viewer.permissions) or 'chapter_docs:upload' = any (viewer.permissions))
        as uploads_docs,
      ('*' = any (viewer.permissions) or 'meetings:edit' = any (viewer.permissions))
        as edits_meetings,
      ('*' = any (viewer.permissions) or 'events:update' = any (viewer.permissions))
        as sees_every_event
    from viewer
  ),
  all_folders as (
    select f
    from chapter_document_folders f
    where f.chapter_id = p_chapter_id
  ),
  seen_folders as (
    select x.f
    from all_folders x, v
    where (x.f).who_can_see is null
       or v.wildcard
       or (x.f).who_can_see && v.entries
  ),
  -- A repeating meeting's own folder shows only to a member who sees
  -- something in it (`seesFolder`): the documents rule, over its rows.
  series as (
    select (x.f).name as name
    from seen_folders x
    where (x.f).minutes_series_key is not null
      and (x.f).minutes_series_key <> 'root'
  ),
  series_docs as (
    select d
    from chapter_documents d
    where d.chapter_id = p_chapter_id
      and d.folder in (select s.name from series s)
  ),
  meetings_on as (
    select coalesce(
      (select (c.enabled_modules -> 'meetings') is distinct from 'false'::jsonb
       from chapters c where c.id = p_chapter_id),
      true
    ) as on_
  ),
  readable_minutes as (
    select mt.id
    from meetings mt, v
    where mt.chapter_id = p_chapter_id
      and mt.status = 'posted'
      and mt.id in (select (x.d).meeting_id from series_docs x)
      and (select on_ from meetings_on)
      and (
        v.edits_meetings
        or exists (
          select 1
          from events e
          where e.id = mt.event_id
            and e.chapter_id = p_chapter_id
            and (
              (
                coalesce(e.others_invited, coalesce(cardinality(e.required_role_ids), 0) = 0)
                and coalesce(cardinality(e.excluded_role_ids), 0) = 0
                and coalesce(cardinality(e.excluded_user_ids), 0) = 0
              )
              or v.sees_every_event
              -- `filterVisibleEvents` reads someone who is not a member as
              -- holding no role and named in no list (not refused outright,
              -- as `isEventVisibleTo` does for one event).
              or (
                case
                  when v.is_member
                    and (p_user_id = any (e.required_user_ids)
                         or p_user_id = any (e.optional_user_ids)) then true
                  when v.is_member and p_user_id = any (e.excluded_user_ids) then false
                  when e.required_role_ids && v.role_ids
                    or e.optional_role_ids && v.role_ids then true
                  when e.excluded_role_ids && v.role_ids then false
                  else coalesce(
                    e.others_invited,
                    coalesce(cardinality(e.required_role_ids), 0) = 0
                  )
                end
              )
            )
        )
      )
  ),
  shown_series as (
    select distinct (x.d).folder as name
    from series_docs x
    cross join v
    where ((x.d).meeting_id is null
           or (x.d).meeting_id in (select rm.id from readable_minutes rm))
      and (
        (
          (x.d).meeting_id is null
          and (x.d).uploaded_by = p_user_id
          and not ((x.d).drive_file_id is not null and (x.d).drive_link_status is null)
        )
        or (
          (select coalesce(
             f.who_can_see is null or v.wildcard or f.who_can_see && v.entries,
             true)
           from chapter_document_folders f
           where f.chapter_id = p_chapter_id and f.name = (x.d).folder) is not false
          and (
            (x.d).who_can_see is null
            or v.wildcard
            or (x.d).who_can_see && v.entries
          )
        )
      )
  ),
  leveled as (
    select
      x.f,
      case
        when v.manages_docs or v.wildcard then 'manage'
        when (x.f).can_manage && v.level_entries then 'manage'
        when (x.f).can_edit && v.level_entries then 'edit'
        else 'view'
      end as my_level,
      v.uploads_docs
    from seen_folders x, v
    where (x.f).minutes_series_key is null
       or (x.f).minutes_series_key = 'root'
       or (x.f).name in (select s.name from shown_series s)
  )
  select coalesce(
    json_agg(json_build_object(
      'row', to_json(l.f),
      'my_level', l.my_level,
      'my_can_add', l.my_level in ('edit', 'manage') or l.uploads_docs
    )),
    '[]'::json
  )
  from leveled l;
$$;

revoke all on function public.documents_list_for(uuid, uuid, boolean, text, text, boolean)
  from public, anon, authenticated;
revoke all on function public.document_folders_for(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.documents_list_for(uuid, uuid, boolean, text, text, boolean)
  to service_role;
grant execute on function public.document_folders_for(uuid, uuid)
  to service_role;

-- 2. Way B ------------------------------------------------------------------

-- A group role with no login: what the direct connection may read, and
-- nothing else. No write, no function but the built-ins, no transcript text
-- (`has_transcript` is `transcript is not null`, which needs the column's
-- SELECT; see #7606's security section), no other table.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'resources_reader') then
    create role resources_reader nologin noinherit;
  end if;
end
$$;

grant usage on schema public to resources_reader;
grant select (id, chapter_id, user_id, role_ids, pledge_class_id) on public.members to resources_reader;
grant select (id, chapter_id, tier_id, permissions) on public.roles to resources_reader;
grant select (id, chapter_id, kind, pledge_class_id, class_year, major_key) on public.chapter_groups to resources_reader;
-- `chapter_group_memberships` is a security-invoker view whose other
-- branches read these; only `kind = 'pledge_class'` rows are used.
grant select (id, graduation_year, major) on public.users to resources_reader;
grant select on public.chapter_group_memberships to resources_reader;
grant select (id, enabled_modules) on public.chapters to resources_reader;
grant select on public.chapter_documents to resources_reader;
grant select on public.chapter_document_folders to resources_reader;
grant select (id, chapter_id, event_id, event_name, event_start_time, meeting_type,
              other_label, status, content, transcript)
  on public.meetings to resources_reader;
grant select (id, chapter_id, others_invited, required_role_ids, optional_role_ids,
              excluded_role_ids, required_user_ids, optional_user_ids, excluded_user_ids)
  on public.events to resources_reader;

-- RLS applies to this role (it has no BYPASSRLS). Each policy admits every
-- row of its table to `resources_reader` alone, for SELECT alone: the
-- statements' `chapter_id` matching is the isolation, as the service role's
-- is today.
create policy resources_reader_select on public.members
  for select to resources_reader using (true);
create policy resources_reader_select on public.roles
  for select to resources_reader using (true);
create policy resources_reader_select on public.chapter_groups
  for select to resources_reader using (true);
create policy resources_reader_select on public.users
  for select to resources_reader using (true);
create policy resources_reader_select on public.chapters
  for select to resources_reader using (true);
create policy resources_reader_select on public.chapter_documents
  for select to resources_reader using (true);
create policy resources_reader_select on public.chapter_document_folders
  for select to resources_reader using (true);
create policy resources_reader_select on public.meetings
  for select to resources_reader using (true);
create policy resources_reader_select on public.events
  for select to resources_reader using (true);
