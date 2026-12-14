/**
 * Way B's two statements (#7606, PROOF ONLY): the bodies of
 * `documents_list_for` and `document_folders_for` (migration
 * 20261214050634, which redefines those of 20261211033614) with their comments dropped, each table named with its
 * schema (a direct connection has no function's pinned `search_path`),
 * the closing semicolon dropped (each is wrapped as a subquery), and
 * each argument as a numbered parameter, sent to Postgres by `PgResourcesReader`. Read the
 * migration for what each part decides. `resources-pg-statements.spec.ts`
 * derives both from the migration and fails when they differ, so Way A and
 * Way B can't decide differently.
 */

/** `documents_list_for`: $1 chapter, $2 user, $3 by folder, $4 folder, $5 title pattern, $6 with minutes. */
export const DOCUMENTS_LIST_STATEMENT = `
  with member as (
    select m.role_ids
    from public.members m
    where m.user_id = $2::uuid
      and m.chapter_id = $1::uuid
  ),
  held_roles as (
    select r.id, r.tier_id, r.permissions
    from public.roles r
    join member m
      on r.id::text = any (array(select lower(x) from unnest(m.role_ids) x))
    where r.chapter_id = $1::uuid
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
          select 'group:' || g.group_id
          from public.chapter_group_memberships g
          where g.chapter_id = $1::uuid
            and g.user_id = $2::uuid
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
    from public.chapter_document_folders f
    where f.chapter_id = $1::uuid
  ),
  docs as (
    select d
    from public.chapter_documents d
    where d.chapter_id = $1::uuid
      and (not $3::boolean or d.folder is not distinct from $4::text)
      and ($5::text is null or d.title ilike $5::text)
      and ($6::boolean or d.meeting_id is null)
  ),
  meetings_on as (
    select coalesce(
      (select (c.enabled_modules -> 'meetings') is distinct from 'false'::jsonb
       from public.chapters c where c.id = $1::uuid),
      true
    ) as on_
  ),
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
    from public.meetings mt
    join public.meeting_transcript_flags tf on tf.id = mt.id
    cross join v
    where mt.chapter_id = $1::uuid
      and mt.status = 'posted'
      and mt.id in (select (x.d).meeting_id from docs x)
      and (select on_ from meetings_on)
      and (
        v.edits_meetings
        or exists (
          select 1
          from public.events e
          where e.id = mt.event_id
            and e.chapter_id = $1::uuid
            and (
              (
                coalesce(e.others_invited, coalesce(cardinality(e.required_role_ids), 0) = 0)
                and coalesce(cardinality(e.excluded_role_ids), 0) = 0
                and coalesce(cardinality(e.excluded_user_ids), 0) = 0
              )
              or v.sees_every_event
              or (
                case
                  when v.is_member
                    and ($2::uuid = any (e.required_user_ids)
                         or $2::uuid = any (e.optional_user_ids)) then true
                  when v.is_member and $2::uuid = any (e.excluded_user_ids) then false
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
  seen as (
    select
      x.d,
      hf.id is not null
        and not (hf.who_can_see is null or v.wildcard or hf.who_can_see && v.entries)
        as hide_held_folder
    from docs x
    cross join v
    left join folders hf on hf.id = (x.d).drive_held_folder_id
    left join folders ff on ff.name = (x.d).folder
    where ((x.d).meeting_id is null
           or (x.d).meeting_id in (select rm.id from readable_minutes rm))
      and (
        (
          (x.d).meeting_id is null
          and (x.d).uploaded_by = $2::uuid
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
  )
`;

/** `document_folders_for`: $1 chapter, $2 user. */
export const DOCUMENT_FOLDERS_STATEMENT = `
  with member as (
    select m.role_ids
    from public.members m
    where m.user_id = $2::uuid
      and m.chapter_id = $1::uuid
  ),
  held_roles as (
    select r.id, r.tier_id, r.permissions
    from public.roles r
    join member m
      on r.id::text = any (array(select lower(x) from unnest(m.role_ids) x))
    where r.chapter_id = $1::uuid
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
          from public.chapter_group_memberships g
          where g.chapter_id = $1::uuid
            and g.user_id = $2::uuid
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
    from public.chapter_document_folders f
    where f.chapter_id = $1::uuid
  ),
  series_docs as (
    select d
    from public.chapter_documents d
    where d.chapter_id = $1::uuid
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
       from public.chapters c where c.id = $1::uuid),
      true
    ) as on_
  ),
  readable_minutes as (
    select mt.id
    from public.meetings mt, v
    where mt.chapter_id = $1::uuid
      and mt.status = 'posted'
      and mt.id in (select (x.d).meeting_id from series_docs x)
      and (select on_ from meetings_on)
      and (
        v.edits_meetings
        or exists (
          select 1
          from public.events e
          where e.id = mt.event_id
            and e.chapter_id = $1::uuid
            and (
              (
                coalesce(e.others_invited, coalesce(cardinality(e.required_role_ids), 0) = 0)
                and coalesce(cardinality(e.excluded_role_ids), 0) = 0
                and coalesce(cardinality(e.excluded_user_ids), 0) = 0
              )
              or v.sees_every_event
              or (
                case
                  when v.is_member
                    and ($2::uuid = any (e.required_user_ids)
                         or $2::uuid = any (e.optional_user_ids)) then true
                  when v.is_member and $2::uuid = any (e.excluded_user_ids) then false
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
  widened as (
    select distinct (x.d).folder as name
    from series_docs x
    cross join v
    where (x.d).folder is not null
      and (x.d).also_seen_by && v.entries
      and ((x.d).meeting_id is null
           or (x.d).meeting_id in (select rm.id from readable_minutes rm))
  ),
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
          and (x.d).uploaded_by = $2::uuid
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
  from leveled l
`;
