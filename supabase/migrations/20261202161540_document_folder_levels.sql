-- Folder levels in Documents: Can view, Can edit, Can manage (#6449 item 6,
-- the UI cutover's backend; Paul picked the three levels on 2026-11-28,
-- `spec/behavior/chapter-docs.md` § Folder levels).
--
-- Seeing stays where it is: `chapter_document_folders.who_can_see` alone
-- decides who sees a folder and its files, so no read changes. Two lists beside
-- it say who may do more there:
--
-- - can_edit: `tier:<id>` and `role:<id>` entries that may add, rename, move
--   and delete files in the folder and upload new versions.
-- - can_manage: entries that may also pin, and change the folder's lists.
--
-- An entry holds one level, so one in can_manage is never also in can_edit.
-- While who_can_see is a list, both stay inside it: someone a folder doesn't
-- show to can't edit it. A trigger keeps both rules on every write, so the
-- legacy screens' "who can see" save (which writes who_can_see alone) takes a
-- removed entry's level with it, in the same statement.
--
-- Additive: both columns default to an empty list, which is today's rules
-- exactly (the two chapter-wide permissions keep deciding), and nothing reads
-- them until an officer sets a level. A constant default on a new column
-- rewrites no rows. Writes no data.

alter table public.chapter_document_folders
  add column if not exists can_edit text[] not null default '{}',
  add column if not exists can_manage text[] not null default '{}';

-- A level goes to a tier or a role, never a group: groups are being removed
-- (Paul, 2026-11-30), so nothing new reads one.
create or replace function public.document_level_list_valid(p_entries text[])
returns boolean
language sql
immutable
security invoker
set search_path = public, pg_temp
as $$
  select p_entries is not null and not exists (
    select 1
      from unnest(p_entries) as e
     where e is null
        or e !~ '^(tier|role):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  );
$$;

alter table public.chapter_document_folders
  drop constraint if exists chapter_document_folders_can_edit_valid;
alter table public.chapter_document_folders
  add constraint chapter_document_folders_can_edit_valid
  check (public.document_level_list_valid(can_edit));

alter table public.chapter_document_folders
  drop constraint if exists chapter_document_folders_can_manage_valid;
alter table public.chapter_document_folders
  add constraint chapter_document_folders_can_manage_valid
  check (public.document_level_list_valid(can_manage));

comment on column public.chapter_document_folders.can_edit is
  'tier: and role: entries that may add, rename, move and delete files here. Kept inside who_can_see and apart from can_manage by a trigger. See 20261202161540_document_folder_levels.sql.';
comment on column public.chapter_document_folders.can_manage is
  'tier: and role: entries that may also pin and change this folder''s lists. Kept inside who_can_see by a trigger. See 20261202161540_document_folder_levels.sql.';

-- ---------------------------------------------------------------------------
-- The two rules, kept on every insert and update.
--
-- Also here: a repeating meeting's own folder (20261125000245) is made by
-- `file_minutes_document` with the Minutes folder's who_can_see. It starts
-- with that folder's levels too, so whoever manages Minutes manages a series
-- made later, and the folder counts as following Minutes when its list is
-- next saved for the folders inside it (`set_document_folder_access`).
-- ---------------------------------------------------------------------------
create or replace function public.chapter_document_folders_keep_levels()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT'
     and new.minutes_series_key is not null
     and new.minutes_series_key <> 'root'
     and new.can_edit = '{}'
     and new.can_manage = '{}' then
    select f.can_edit, f.can_manage
      into new.can_edit, new.can_manage
      from public.chapter_document_folders f
     where f.chapter_id = new.chapter_id
       and f.minutes_series_key = 'root';
    new.can_edit := coalesce(new.can_edit, '{}');
    new.can_manage := coalesce(new.can_manage, '{}');
  end if;

  new.can_manage := array(
    select distinct e
      from unnest(new.can_manage) as e
     where new.who_can_see is null or e = any (new.who_can_see)
     order by e
  );
  new.can_edit := array(
    select distinct e
      from unnest(new.can_edit) as e
     where not (e = any (new.can_manage))
       and (new.who_can_see is null or e = any (new.who_can_see))
     order by e
  );
  return new;
end;
$$;

revoke execute on function public.chapter_document_folders_keep_levels() from public;

drop trigger if exists chapter_document_folders_keep_levels
  on public.chapter_document_folders;
create trigger chapter_document_folders_keep_levels
  before insert or update of who_can_see, can_edit, can_manage
  on public.chapter_document_folders
  for each row execute function public.chapter_document_folders_keep_levels();

-- ---------------------------------------------------------------------------
-- Deleting a role or a tier takes its entry off the level lists too. As
-- 20261116201337's, plus the two new columns: a folder everyone sees has no
-- who_can_see for the old statement to find the entry in.
-- ---------------------------------------------------------------------------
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
  update public.chapter_drive_connections
     set who_can_see = array_remove(who_can_see, v_key)
   where chapter_id = old.chapter_id
     and v_key = any (who_can_see);
  return old;
end;
$$;

revoke execute on function public.document_access_strip_entry() from public;

-- ---------------------------------------------------------------------------
-- Saving a folder's lists (`PUT /v1/documents/folders/{id}/access`).
--
-- One transaction under the folder's lock, because the API decides what the
-- caller may save from the lists it read (nobody lowers the level of someone
-- who outranks them): `p_expected_*` are those lists, and a folder whose
-- lists moved since answers `stale` and changes nothing, so a save never
-- lands on a list its caller didn't see.
--
-- `p_inside_ids` names the folders inside it the save may also land on: the
-- ones its caller sees, which the API works out, so a save never rewrites or
-- counts a folder hidden from whoever made it. Of those, the ones that are
-- inside it now (Documents folders are one flat list; "inside" is a name that
-- starts with this one's and " / ", the rule the apps draw the tree by) and
-- held the same three lists take the new ones in the same transaction. One
-- that was given its own lists keeps them, and is counted. Rows are locked in
-- name order, which puts a folder before everything inside it, so two saves
-- on a folder and one inside it can't deadlock.
-- ---------------------------------------------------------------------------
create or replace function public.document_access_lists_match(a text[], b text[])
returns boolean
language sql
immutable
security invoker
set search_path = public, pg_temp
as $$
  select (a is null and b is null)
      or (a is not null and b is not null and a @> b and b @> a);
$$;

create or replace function public.set_document_folder_access(
  p_chapter_id uuid,
  p_folder_id uuid,
  p_expected_who_can_see text[],
  p_expected_can_edit text[],
  p_expected_can_manage text[],
  p_who_can_see text[],
  p_can_edit text[],
  p_can_manage text[],
  p_inside_ids uuid[]
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_folder public.chapter_document_folders;
  v_saved public.chapter_document_folders;
  v_prefix text;
  v_inside integer := 0;
  v_following uuid[] := '{}';
begin
  select * into v_folder
    from public.chapter_document_folders
   where id = p_folder_id and chapter_id = p_chapter_id
   for update;
  if not found then
    return jsonb_build_object('status', 'missing');
  end if;
  if not (public.document_access_lists_match(v_folder.who_can_see, p_expected_who_can_see)
          and public.document_access_lists_match(v_folder.can_edit, coalesce(p_expected_can_edit, '{}'))
          and public.document_access_lists_match(v_folder.can_manage, coalesce(p_expected_can_manage, '{}'))) then
    return jsonb_build_object('status', 'stale');
  end if;

  if coalesce(array_length(p_inside_ids, 1), 0) > 0 then
    v_prefix := v_folder.name || ' / ';
    perform 1
       from public.chapter_document_folders
      where chapter_id = p_chapter_id
        and id = any (p_inside_ids)
        and id <> p_folder_id
        and left(name, length(v_prefix)) = v_prefix
      order by name collate "C"
        for update;
    select count(*),
           coalesce(array_agg(id) filter (
             where public.document_access_lists_match(who_can_see, v_folder.who_can_see)
               and public.document_access_lists_match(can_edit, v_folder.can_edit)
               and public.document_access_lists_match(can_manage, v_folder.can_manage)
           ), '{}')
      into v_inside, v_following
      from public.chapter_document_folders
     where chapter_id = p_chapter_id
       and id = any (p_inside_ids)
       and id <> p_folder_id
       and left(name, length(v_prefix)) = v_prefix;
  end if;

  update public.chapter_document_folders
     set who_can_see = p_who_can_see,
         can_edit = coalesce(p_can_edit, '{}'),
         can_manage = coalesce(p_can_manage, '{}')
   where chapter_id = p_chapter_id
     and id = any (v_following);

  update public.chapter_document_folders
     set who_can_see = p_who_can_see,
         can_edit = coalesce(p_can_edit, '{}'),
         can_manage = coalesce(p_can_manage, '{}')
   where id = p_folder_id and chapter_id = p_chapter_id
  returning * into v_saved;

  return jsonb_build_object(
    'status', 'saved',
    'folder', to_jsonb(v_saved),
    'inside_changed', coalesce(array_length(v_following, 1), 0),
    'inside_kept', v_inside - coalesce(array_length(v_following, 1), 0)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Making a folder inside another (`POST /v1/documents/folders` with
-- `inside_folder_id`). It starts with its parent's three lists, read and
-- written in one statement under the parent's lock: copied by the API from
-- an earlier read, a list narrowed in between would leave the new folder
-- wider than the folder it sits in. Named from the parent's name as it is
-- now, for the same reason. A name the chapter uses fails on the unique
-- index, as any folder's does.
-- ---------------------------------------------------------------------------
create or replace function public.create_document_folder_inside(
  p_chapter_id uuid,
  p_parent_id uuid,
  p_name text,
  p_sort_order integer,
  p_name_max integer
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_parent public.chapter_document_folders;
  v_made public.chapter_document_folders;
  v_name text;
begin
  select * into v_parent
    from public.chapter_document_folders
   where id = p_parent_id and chapter_id = p_chapter_id
   for update;
  if not found then
    return jsonb_build_object('status', 'missing');
  end if;
  v_name := v_parent.name || ' / ' || p_name;
  if char_length(v_name) > p_name_max then
    return jsonb_build_object('status', 'too_long', 'parent_name', v_parent.name);
  end if;
  insert into public.chapter_document_folders
    (chapter_id, name, sort_order, who_can_see, can_edit, can_manage)
  values (
    p_chapter_id,
    v_name,
    coalesce(p_sort_order,
             (select max(sort_order) + 1
                from public.chapter_document_folders
               where chapter_id = p_chapter_id),
             0),
    v_parent.who_can_see,
    v_parent.can_edit,
    v_parent.can_manage)
  returning * into v_made;
  return jsonb_build_object('status', 'created', 'folder', to_jsonb(v_made));
end;
$$;

-- API-only, like the table: the service role calls it. The roles are checked
-- first, as 20261116185618's grants are, for a database without them. The two
-- pure helpers (`document_level_list_valid`, `document_access_lists_match`)
-- keep the default grant, as `chat_access_list_valid` does: a check
-- constraint's function runs as whoever writes the row.
revoke execute on function public.set_document_folder_access(
  uuid, uuid, text[], text[], text[], text[], text[], text[], uuid[]) from public;
revoke execute on function public.create_document_folder_inside(uuid, uuid, text, integer, integer) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.chapter_document_folders_keep_levels() from anon;
    revoke execute on function public.document_access_strip_entry() from anon;
    revoke execute on function public.set_document_folder_access(
      uuid, uuid, text[], text[], text[], text[], text[], text[], uuid[]) from anon;
    revoke execute on function public.create_document_folder_inside(uuid, uuid, text, integer, integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.chapter_document_folders_keep_levels() from authenticated;
    revoke execute on function public.document_access_strip_entry() from authenticated;
    revoke execute on function public.set_document_folder_access(
      uuid, uuid, text[], text[], text[], text[], text[], text[], uuid[]) from authenticated;
    revoke execute on function public.create_document_folder_inside(uuid, uuid, text, integer, integer) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.set_document_folder_access(
      uuid, uuid, text[], text[], text[], text[], text[], text[], uuid[]) to service_role;
    grant execute on function public.create_document_folder_inside(uuid, uuid, text, integer, integer) to service_role;
  end if;
end
$$;
