-- A minutes row's event read refuses someone who is not a member (#7681).
--
-- `documents_list_for` and `document_folders_for` (the one-trip reads of
-- #7606, last redefined in 20261214050634) read a minutes row's event the way
-- `filterVisibleEvents` used to: someone with no member row in the chapter
-- counted as holding no role, so an event that only excludes roles still
-- showed to them. The API now refuses a non-member every event that limits
-- its audience, in the list as on the single-event read (`isEventVisibleTo`),
-- and these two follow: the role and invite-list branch applies only to a
-- member. Members see no change. Every route reaching these sits behind
-- `ChapterGuard`, so today a caller is always a member; this keeps the two
-- doors one rule.
--
-- Locks: two functions replaced (their grants are kept); no table touched.

-- The chapter's documents `p_user_id` sees: as 20261214050634, except that
-- a minutes row's event read refuses someone who is not a member any event
-- that limits its audience (#7681).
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
    -- Matched as today's `.in('id', …)` on a uuid matches: case aside.
    join member m
      on r.id::text = any (array(select lower(x) from unnest(m.role_ids) x))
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
      tf.has_transcript
    from meetings mt
    join meeting_transcript_flags tf on tf.id = mt.id
    cross join v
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
              -- A member's roles and the lists naming them
              -- (`isEventVisibleWith`). Someone who is not a member sees no
              -- event that limits its audience, as `isEventVisibleTo` and
              -- `filterVisibleEvents` refuse them (#7681).
              or (
                v.is_member
                and case
                  when p_user_id = any (e.required_user_ids)
                    or p_user_id = any (e.optional_user_ids) then true
                  when p_user_id = any (e.excluded_user_ids) then false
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
    -- Folder names are unique per chapter, so this is one row or none.
    left join folders ff on ff.name = (x.d).folder
    where ((x.d).meeting_id is null
           or (x.d).meeting_id in (select rm.id from readable_minutes rm))
      and (
        (
          (x.d).meeting_id is null
          and (x.d).uploaded_by = p_user_id
          and not ((x.d).drive_file_id is not null and (x.d).drive_link_status is null)
        )
        or (
          (ff.who_can_see is null or v.wildcard or ff.who_can_see && v.entries)
          and (
            (x.d).who_can_see is null
            or v.wildcard
            or (x.d).who_can_see && v.entries
          )
        )
        -- The file's added readers pass past both lists (#7890).
        or coalesce((x.d).also_seen_by && v.entries, false)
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

-- The chapter's folders `p_user_id` sees: as 20261214050634, with the same
-- event read as `documents_list_for` above (#7681).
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
    -- Matched as today's `.in('id', …)` on a uuid matches: case aside.
    join member m
      on r.id::text = any (array(select lower(x) from unnest(m.role_ids) x))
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
  -- The rows the two rules below read: those in a repeating meeting's own
  -- folder, and those with added readers (#7890).
  series_docs as (
    select d
    from chapter_documents d
    where d.chapter_id = p_chapter_id
      and (
        d.also_seen_by is not null
        or d.folder in (
          select (x.f).name
          from all_folders x
          where (x.f).minutes_series_key is not null
            and (x.f).minutes_series_key <> 'root'
        )
      )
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
              -- A member's roles and the lists naming them
              -- (`isEventVisibleWith`). Someone who is not a member sees no
              -- event that limits its audience, as `isEventVisibleTo` and
              -- `filterVisibleEvents` refuse them (#7681).
              or (
                v.is_member
                and case
                  when p_user_id = any (e.required_user_ids)
                    or p_user_id = any (e.optional_user_ids) then true
                  when p_user_id = any (e.excluded_user_ids) then false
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
  -- A folder shows to a member who can open a file in it through the
  -- file's added readers (#7890), whatever the folder's own list says.
  widened as (
    select distinct (x.d).folder as name
    from series_docs x
    cross join v
    where (x.d).folder is not null
      and (x.d).also_seen_by && v.entries
      and ((x.d).meeting_id is null
           or (x.d).meeting_id in (select rm.id from readable_minutes rm))
  ),
  -- `on_list`: the folder's own list admits them. One shown only through a
  -- file's added readers is for finding that file: Can view, nothing added.
  seen_folders as (
    select
      x.f,
      ((x.f).who_can_see is null
        or v.wildcard
        or (x.f).who_can_see && v.entries) as on_list
    from all_folders x, v
    where (x.f).who_can_see is null
       or v.wildcard
       or (x.f).who_can_see && v.entries
       or (x.f).name in (select w.name from widened w)
  ),
  -- A repeating meeting's own folder shows only to a member who sees
  -- something in it (`seesFolder`): the documents rule, over its rows.
  series as (
    select (x.f).name as name
    from seen_folders x
    where (x.f).minutes_series_key is not null
      and (x.f).minutes_series_key <> 'root'
  ),
  shown_series as (
    select distinct (x.d).folder as name
    from series_docs x
    cross join v
    left join all_folders ff on (ff.f).name = (x.d).folder
    where ((x.d).meeting_id is null
           or (x.d).meeting_id in (select rm.id from readable_minutes rm))
      and (
        (
          (x.d).meeting_id is null
          and (x.d).uploaded_by = p_user_id
          and not ((x.d).drive_file_id is not null and (x.d).drive_link_status is null)
        )
        or (
          ((ff.f).who_can_see is null or v.wildcard or (ff.f).who_can_see && v.entries)
          and (
            (x.d).who_can_see is null
            or v.wildcard
            or (x.d).who_can_see && v.entries
          )
        )
        or coalesce((x.d).also_seen_by && v.entries, false)
      )
      and (x.d).folder in (select s.name from series s)
  ),
  leveled as (
    select
      x.f,
      case
        when not x.on_list then 'view'
        when v.manages_docs or v.wildcard then 'manage'
        when (x.f).can_manage && v.level_entries then 'manage'
        when (x.f).can_edit && v.level_entries then 'edit'
        else 'view'
      end as my_level,
      v.uploads_docs and x.on_list as uploads_docs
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
