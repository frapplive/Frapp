-- Minutes readers are the event's invite AND the minutes' folder; folders
-- start Actives-only (#7890, step A of #7889; Paul, 2026-12-14).
--
-- 1. `chapter_documents.also_seen_by`: readers a file adds past its folder's
--    list and its own (Paul's rule of 2026-12-02 for Drive: a single file can
--    carry more access than its folder). `who_can_see` keeps meaning what it
--    meant (it narrows), so no stored list changes meaning. Null adds nobody.
-- 2. `meetings.readers_added`: what a minutes draft's Readers picker adds for
--    that one set, copied onto its Documents row when it is filed.
-- 3. `closed_document_list`: the list a folder starts with when nobody picked
--    one: the chapter's Actives (the MEMBER base role) and its top tier.
-- 4. `file_minutes_document`: the Minutes folder it makes starts with that
--    list, it takes a "Minutes" folder the chapter already keeps whatever its
--    list (it no longer insists the folder be open), and a minutes row starts
--    with the draft's added readers.
-- 5. Data (Paul's pick on #7889): every folder and every Drive connection open
--    to everyone (`who_can_see` null) becomes the closed list, keeping every
--    entry given Can edit or Can manage (the levels trigger would drop one
--    outside the list). Officers reopen the few that should stay open. No row
--    is deleted and files' own lists are untouched.
-- 6. `documents_list_for` / `document_folders_for` (the one-trip reads of
--    #7606): a file's added readers pass past its lists, and a folder shows to
--    a member who can open a file in it that way.
--
-- Locks: two nullable columns (no rewrite), checks added `not valid` and then
-- validated (a share lock, no write block), functions replaced, and one
-- update of the open folders and connections (row locks on those rows only).

set local lock_timeout = '5s';

-- 1-2. Columns ---------------------------------------------------------------

alter table public.chapter_documents
  add column if not exists also_seen_by text[];
alter table public.chapter_documents
  drop constraint if exists chapter_documents_also_seen_by_valid;
alter table public.chapter_documents
  add constraint chapter_documents_also_seen_by_valid
  check (
    public.chat_access_list_valid(also_seen_by)
    and (also_seen_by is null or cardinality(also_seen_by) > 0)
  ) not valid;
alter table public.chapter_documents
  validate constraint chapter_documents_also_seen_by_valid;
comment on column public.chapter_documents.also_seen_by is
  'tier:, role: and group: entries who see this file past its folder''s list and its own (#7890). Null adds nobody. For a meeting''s minutes, the event''s invite still applies. See 20261214050634_minutes_readers_and_closed_folders.sql.';

alter table public.meetings
  add column if not exists readers_added text[];
alter table public.meetings
  drop constraint if exists meetings_readers_added_valid;
alter table public.meetings
  add constraint meetings_readers_added_valid
  check (
    public.chat_access_list_valid(readers_added)
    and (readers_added is null or cardinality(readers_added) > 0)
  ) not valid;
alter table public.meetings
  validate constraint meetings_readers_added_valid;
comment on column public.meetings.readers_added is
  'Readers these minutes add past their folder''s list, set on the draft (#7890) and copied to the Documents row (chapter_documents.also_seen_by) when it is filed.';

-- Deleting a role, tier or pledge class takes its entry off the two new
-- lists too, as it does off every other access list (20261202161540). A list
-- left empty becomes null (adds nobody), which the checks above require.
create or replace function public.document_access_strip_entry()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_key text := tg_argv[0] || ':' || old.id::text;
begin
  update public.chapter_document_folders
     set who_can_see = array_remove(who_can_see, v_key),
         can_edit = array_remove(can_edit, v_key),
         can_manage = array_remove(can_manage, v_key)
   where chapter_id = old.chapter_id
     and (v_key = any (who_can_see)
          or v_key = any (can_edit)
          or v_key = any (can_manage));
  update public.chapter_documents
     set who_can_see = array_remove(who_can_see, v_key)
   where chapter_id = old.chapter_id
     and v_key = any (who_can_see);
  update public.chapter_documents
     set also_seen_by = nullif(array_remove(also_seen_by, v_key), '{}'::text[])
   where chapter_id = old.chapter_id
     and v_key = any (also_seen_by);
  update public.meetings
     set readers_added = nullif(array_remove(readers_added, v_key), '{}'::text[])
   where chapter_id = old.chapter_id
     and v_key = any (readers_added);
  update public.chapter_drive_connections
     set who_can_see = array_remove(who_can_see, v_key)
   where chapter_id = old.chapter_id
     and v_key = any (who_can_see);
  return old;
end;
$$;

revoke execute on function public.document_access_strip_entry() from public;

-- 3. The closed list ---------------------------------------------------------

-- The chapter's Actives role (`system_key` MEMBER) and its top tier (the
-- lowest `position`, `role-rank.ts`), sorted as `normalizeChannelAccessList`
-- sorts; null when the chapter has neither, so a caller can tell. The top
-- tier stands in for what a list set by the President keeps: the rank rule
-- keeps no tier for `*`, and an officer with no base role would otherwise be
-- locked out of the folders they run.
create or replace function public.closed_document_list(p_chapter_id uuid)
returns text[]
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select nullif(
    array(
      select e from (
        select 'role:' || lower(r.id::text) as e
          from public.roles r
         where r.chapter_id = p_chapter_id
           and r.system_key = 'MEMBER'
        union
        (select 'tier:' || lower(t.id::text)
           from public.role_tiers t
          where t.chapter_id = p_chapter_id
          order by t.position
          limit 1)
      ) entries
      order by e
    ),
    '{}'::text[]
  );
$$;

revoke all on function public.closed_document_list(uuid)
  from public, anon, authenticated;
grant execute on function public.closed_document_list(uuid) to service_role;

-- 4. Filing minutes ----------------------------------------------------------

create or replace function public.file_minutes_document(
  p_chapter_id uuid,
  p_meeting_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_meeting public.meetings;
  v_document_id uuid;
  v_root public.chapter_document_folders;
  v_series uuid;
  v_series_name text;
  v_folder text;
  v_type text;
begin
  select * into v_meeting
    from public.meetings
   where id = p_meeting_id and chapter_id = p_chapter_id;
  if not found or v_meeting.status <> 'posted' then
    return null;
  end if;

  update public.chapter_documents
     set title = v_meeting.event_name
   where meeting_id = p_meeting_id
     and chapter_id = p_chapter_id
     and title is distinct from v_meeting.event_name;
  select id into v_document_id
    from public.chapter_documents
   where meeting_id = p_meeting_id and chapter_id = p_chapter_id;
  if found then
    return v_document_id;
  end if;

  -- One filing at a time per chapter, so two posts never both make the
  -- Minutes folder or the same series folder. The look for an existing row
  -- is made again once the lock is held: a filing of the same meeting that
  -- held it first (a post racing the sweep, or two API instances sweeping)
  -- has committed its row by then, and this one returns it.
  perform pg_advisory_xact_lock(
    hashtextextended('minutes-folders:' || p_chapter_id::text, 0));
  select id into v_document_id
    from public.chapter_documents
   where meeting_id = p_meeting_id and chapter_id = p_chapter_id;
  if found then
    return v_document_id;
  end if;

  select * into v_root
    from public.chapter_document_folders
   where chapter_id = p_chapter_id and minutes_series_key = 'root';
  if not found then
    select * into v_root
      from public.chapter_document_folders
     where chapter_id = p_chapter_id
       and minutes_series_key is null
       and drive_folder_id is null
       and lower(btrim(name)) in ('minutes', 'meeting minutes')
     order by (lower(btrim(name)) = 'minutes') desc, sort_order, name
     limit 1;
    if found then
      update public.chapter_document_folders
         set minutes_series_key = 'root'
       where id = v_root.id
      returning * into v_root;
    else
      insert into public.chapter_document_folders
        (chapter_id, name, sort_order, minutes_series_key, who_can_see)
      values (
        p_chapter_id,
        public.free_document_folder_name(p_chapter_id, 'Minutes'),
        coalesce((select max(sort_order) + 1
                    from public.chapter_document_folders
                   where chapter_id = p_chapter_id), 0),
        'root',
        public.closed_document_list(p_chapter_id))
      returning * into v_root;
    end if;
  end if;

  if v_meeting.event_id is not null then
    select coalesce(
             e.parent_event_id,
             case when nullif(btrim(e.recurrence_rule), '') is not null
                  then e.id end)
      into v_series
      from public.events e
     where e.id = v_meeting.event_id and e.chapter_id = p_chapter_id;
  end if;

  if v_series is null then
    v_folder := v_root.name;
  else
    select name into v_folder
      from public.chapter_document_folders
     where chapter_id = p_chapter_id
       and minutes_series_key = v_series::text;
    if not found then
      select nullif(btrim(e.name), '') into v_series_name
        from public.events e
       where e.id = v_series and e.chapter_id = p_chapter_id;
      v_folder := public.free_document_folder_name(
        p_chapter_id,
        v_root.name || ' / ' || coalesce(v_series_name, v_meeting.event_name));
      insert into public.chapter_document_folders
        (chapter_id, name, sort_order, minutes_series_key, who_can_see)
      values (
        p_chapter_id,
        v_folder,
        coalesce((select max(sort_order) + 1
                    from public.chapter_document_folders
                   where chapter_id = p_chapter_id), 0),
        v_series::text,
        v_root.who_can_see);
    end if;
  end if;

  -- The chapter's own spelling of the Minutes type; added when the chapter
  -- has none and its list has room (50, `DOCUMENT_TYPES_MAX`).
  select name into v_type
    from public.chapter_document_types
   where chapter_id = p_chapter_id
     and public.document_type_key(name) = 'minutes'
   limit 1;
  if not found then
    v_type := 'Minutes';
    if (select count(*) from public.chapter_document_types
         where chapter_id = p_chapter_id) < 50 then
      insert into public.chapter_document_types (chapter_id, name, sort_order)
      values (
        p_chapter_id,
        v_type,
        coalesce((select max(sort_order) + 1
                    from public.chapter_document_types
                   where chapter_id = p_chapter_id), 0));
    end if;
  end if;

  insert into public.chapter_documents
    (chapter_id, title, folder, document_type, meeting_id, created_at,
     also_seen_by)
  values (
    p_chapter_id,
    v_meeting.event_name,
    v_folder,
    v_type,
    p_meeting_id,
    coalesce(v_meeting.posted_at, now()),
    v_meeting.readers_added)
  -- A filing in another chapter's lock can't race this meeting (the meeting
  -- has one chapter), so this only answers a row that landed regardless.
  on conflict (meeting_id) where meeting_id is not null do nothing
  returning id into v_document_id;
  if v_document_id is null then
    select id into v_document_id
      from public.chapter_documents
     where meeting_id = p_meeting_id and chapter_id = p_chapter_id;
  end if;
  return v_document_id;
end;
$$;

-- 5. Close what is open ------------------------------------------------------

-- Which rows this step closed, so a rollback can reopen exactly those (an
-- officer's later list can't be told apart from this one). Service role
-- only; drop it once the change has settled (#7890).
create table if not exists public.documents_closed_20261214 (
  kind       text not null check (kind in ('folder', 'drive_connection')),
  id         uuid not null,
  chapter_id uuid not null,
  closed_at  timestamptz not null default now(),
  primary key (kind, id)
);
alter table public.documents_closed_20261214 enable row level security;
revoke all on public.documents_closed_20261214 from public, anon, authenticated;
comment on table public.documents_closed_20261214 is
  'The folders and Drive connections 20261214050634 closed (were open to everyone), for its rollback. Drop once settled (#7890).';

insert into public.documents_closed_20261214 (kind, id, chapter_id)
select 'folder', f.id, f.chapter_id
  from public.chapter_document_folders f
 where f.who_can_see is null
   and public.closed_document_list(f.chapter_id) is not null
on conflict do nothing;
insert into public.documents_closed_20261214 (kind, id, chapter_id)
select 'drive_connection', c.id, c.chapter_id
  from public.chapter_drive_connections c
 where c.who_can_see is null
   and public.closed_document_list(c.chapter_id) is not null
on conflict do nothing;

do $$
declare
  v_folders integer;
  v_connections integer;
  v_left integer;
begin
  update public.chapter_document_folders f
     set who_can_see = array(
           select distinct e
             from unnest(
               public.closed_document_list(f.chapter_id)
               || f.can_edit
               || f.can_manage
             ) as e
            order by e)
   where f.who_can_see is null
     and public.closed_document_list(f.chapter_id) is not null;
  get diagnostics v_folders = row_count;

  update public.chapter_drive_connections c
     set who_can_see = public.closed_document_list(c.chapter_id)
   where c.who_can_see is null
     and public.closed_document_list(c.chapter_id) is not null;
  get diagnostics v_connections = row_count;

  select count(*) into v_left
    from public.chapter_document_folders
   where who_can_see is null;

  raise notice 'closed % folders and % Drive connections; % folders left open (their chapter has no Actives role and no tier)',
    v_folders, v_connections, v_left;
end
$$;

-- 6. One-trip reads ----------------------------------------------------------

-- The chapter's documents `p_user_id` sees: as 20261211033614, with a file's
-- added readers (#7890) passing past its folder's list and its own. A minutes
-- row still needs its minutes readable (the event's invite) first.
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

-- The chapter's folders `p_user_id` sees: as 20261211033614, and a folder
-- whose list leaves them out still shows when it holds a file they open
-- through its added readers (#7890).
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
