-- Undo for deleting minutes (#9373).
--
-- Deleting minutes takes thirteen other tables' rows with it (the notes, the
-- recording, the draft, the Documents row and so on), so taking it back needs
-- all of them. `delete_minutes` copies the minutes and everything that goes
-- with them into `deleted_minutes` and then deletes them, in one transaction;
-- `restore_minutes` puts every row back as it was, ids included, so links,
-- stars and tasks made from them still point at them.
--
-- Which tables go with minutes is read from the foreign keys each time, so a
-- table added later is held and put back with no change here. The tier
-- `scripts/pglite/tiers/minutes-delete-undo.mjs` fails until it has a row in
-- its fixture.
--
-- The Documents folder they were filed in may be renamed, made again or deleted
-- before Undo. They come back to the folder they were in, under its name now,
-- and never to more readers than it let in.
--
-- * `deleted_minutes`: one row per deleted minutes until Undo has passed, when
--   the API's sweep empties it, clears the stored files and drops it. Nobody
--   reads it.
-- * `meeting_audio_still_named`: the audio sweep's question, which now counts
--   a recording Undo could still bring back.
-- * Deleting an account empties every held copy that names the person, so Undo
--   can't bring back what their deletion removed.
--
-- Posture: RLS on with no policy and no client grant; the API reaches the
-- table and the functions through the service role and checks who may delete
-- first.
--
-- Promotion: apply before the API that calls these. No data step, and the API
-- already running deletes minutes as before.
-- Rollback: a forward migration that drops trigger
-- users_empty_deleted_minutes on public.users with its function, then
-- functions delete_minutes(uuid, uuid, uuid),
-- restore_minutes(uuid, uuid, uuid, timestamptz),
-- restore_minutes_rows(regclass, jsonb) and meeting_audio_still_named(text[]),
-- then the table, once no deployed API calls them.

create table if not exists public.deleted_minutes (
  meeting_id  uuid primary key,
  chapter_id  uuid not null references public.chapters(id) on delete cascade,
  deleted_by  uuid references public.users(id) on delete set null,
  deleted_at  timestamptz not null default now(),
  held        jsonb
);

create index if not exists idx_deleted_minutes_chapter
  on public.deleted_minutes (chapter_id);
create index if not exists idx_deleted_minutes_deleted_by
  on public.deleted_minutes (deleted_by) where deleted_by is not null;
create index if not exists idx_deleted_minutes_deleted_at
  on public.deleted_minutes (deleted_at);

alter table public.deleted_minutes enable row level security;
revoke all on table public.deleted_minutes from anon, authenticated;

comment on table public.deleted_minutes is
  'Deleted minutes while Undo can still bring them back. API only (RLS on, no policy).';
comment on column public.deleted_minutes.held is
  'Every row the delete took, as [{ table, rows }] with parents first. The Documents folder they were filed in is kept too, marked stays where the delete left it. Null once Undo has passed, or once someone it names deleted their account.';

-- 1. Deleting ------------------------------------------------------------------

create or replace function public.delete_minutes(
  p_chapter_id uuid,
  p_meeting_id uuid,
  p_deleted_by uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_held   jsonb;
  v_folder public.chapter_document_folders;
  v_at     integer := 0;
  v_fk     record;
  v_rows   jsonb;
begin
  -- Locked, so nothing is added to the minutes between the copy and the
  -- delete.
  perform 1 from public.meetings
    where id = p_meeting_id and chapter_id = p_chapter_id
    for update;
  if not found then
    return false;
  end if;

  -- The folder they are filed in, held as it is until these are gone. Asked
  -- twice: a rename that landed while the first waited is seen by the second.
  for v_look in 1..2 loop
    select f.* into v_folder
      from public.chapter_document_folders f
      join public.chapter_documents d
        on d.chapter_id = f.chapter_id and d.folder = f.name
     where d.chapter_id = p_chapter_id
       and d.meeting_id = p_meeting_id
       for share of f;
  end loop;

  -- What goes by a trigger, not a foreign key: the series folder these were
  -- the last minutes in (`drop_empty_minutes_series_folder`) and the tasks
  -- still suggested from them (`ai_suggestions_drop_for_source`).
  select coalesce(
           jsonb_agg(jsonb_build_object('table', part.name, 'rows', part.rows,
                                        'stays', part.stays)
                     order by part.place),
           '[]'::jsonb)
    into v_held
    from (
      select 1 as place, 'chapter_document_folders' as name,
             jsonb_build_array(to_jsonb(v_folder)) as rows,
             coalesce(v_folder.minutes_series_key, 'root') = 'root'
               or exists (select 1
                            from public.chapter_documents d
                           where d.chapter_id = p_chapter_id
                             and d.folder = v_folder.name
                             and d.meeting_id is distinct from p_meeting_id)
               as stays
       where v_folder.id is not null
      union all
      select 2, 'meetings', jsonb_agg(to_jsonb(m)), false
        from public.meetings m
       where m.id = p_meeting_id
      union all
      select 3, 'ai_suggestions', jsonb_agg(to_jsonb(s)), false
        from public.ai_suggestions s
       where s.chapter_id = p_chapter_id
         and s.source_type = 'meeting'
         and s.source_id = p_meeting_id
         and s.status in ('pending', 'accepting')
    ) part
   where part.rows is not null;

  -- Then what each of those takes with it, and what that takes, until nothing
  -- new turns up.
  while v_at < jsonb_array_length(v_held) loop
    for v_fk in
      select c.conrelid::regclass as child,
             c.confrelid::regclass as parent,
             string_agg(format('c.%I = p.%I', ca.attname, pa.attname), ' and ')
               as matches
        from pg_constraint c
       cross join lateral unnest(c.conkey, c.confkey) as k(child_no, parent_no)
        join pg_attribute ca
          on ca.attrelid = c.conrelid and ca.attnum = k.child_no
        join pg_attribute pa
          on pa.attrelid = c.confrelid and pa.attnum = k.parent_no
       where c.contype = 'f'
         and c.confdeltype = 'c'
         and c.confrelid = (v_held -> v_at ->> 'table')::regclass
         and not (v_held -> v_at ->> 'stays')::boolean
         and c.conrelid <> c.confrelid
       group by c.oid, c.conrelid, c.confrelid
       order by c.conrelid::regclass::text, c.oid
    loop
      execute format(
        'select jsonb_agg(to_jsonb(c)) from %s c where exists (
           select 1 from jsonb_populate_recordset(null::%s, $1) p where %s)',
        v_fk.child, v_fk.parent, v_fk.matches
      )
      into v_rows
      using v_held -> v_at -> 'rows';
      if v_rows is not null then
        v_held := v_held || jsonb_build_array(
          jsonb_build_object('table', v_fk.child::text, 'rows', v_rows,
                             'stays', false));
      end if;
    end loop;
    v_at := v_at + 1;
  end loop;

  insert into public.deleted_minutes (meeting_id, chapter_id, deleted_by, held)
  values (p_meeting_id, p_chapter_id, p_deleted_by, v_held);

  delete from public.meetings
   where id = p_meeting_id and chapter_id = p_chapter_id;
  return true;
end;
$$;

revoke all on function public.delete_minutes(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.delete_minutes(uuid, uuid, uuid)
  to service_role;

-- 2. Undo ----------------------------------------------------------------------

-- Puts held rows back in one table. What a row points at may have been deleted
-- since (the event, a task made from the minutes): the row is then left as
-- that delete would have left it, by its foreign key's own rule.
create or replace function public.restore_minutes_rows(
  p_table regclass,
  p_rows  jsonb
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_columns text;
  v_values  text;
  v_keep    text;
begin
  with fk as (
    select c.confdeltype as rule,
           coalesce(c.confdelsetcols, c.conkey) as emptied,
           '(' || string_agg(format('r.%I is not null', ca.attname), ' and ')
             || format(' and not exists (select 1 from %s p where ',
                       c.confrelid::regclass)
             || string_agg(format('p.%I = r.%I', pa.attname, ca.attname),
                           ' and ')
             || '))' as gone
      from pg_constraint c
     cross join lateral unnest(c.conkey, c.confkey) as k(child_no, parent_no)
      join pg_attribute ca
        on ca.attrelid = c.conrelid and ca.attnum = k.child_no
      join pg_attribute pa
        on pa.attrelid = c.confrelid and pa.attnum = k.parent_no
     where c.contype = 'f'
       and c.conrelid = p_table
       and c.confrelid <> c.conrelid
       and c.confdeltype in ('c', 'n')
     group by c.oid, c.confdeltype, c.confdelsetcols, c.conkey, c.confrelid
  )
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum),
         string_agg(
           coalesce(
             (select format('case when %s then null else r.%I end',
                            string_agg(fk.gone, ' or '), a.attname)
                from fk
               where fk.rule = 'n' and a.attnum = any(fk.emptied)
              having count(*) > 0),
             format('r.%I', a.attname)),
           ', ' order by a.attnum),
         coalesce((select string_agg('not ' || fk.gone, ' and ')
                     from fk where fk.rule = 'c'), 'true')
    into v_columns, v_values, v_keep
    from pg_attribute a
   where a.attrelid = p_table
     and a.attnum > 0
     and not a.attisdropped
     and a.attgenerated = '';

  execute format(
    'insert into %s (%s)
     select %s from jsonb_populate_recordset(null::%s, $1) r where %s
     on conflict do nothing',
    p_table, v_columns, v_values, p_table, v_keep
  )
  using p_rows;
end;
$$;

revoke all on function public.restore_minutes_rows(regclass, jsonb)
  from public, anon, authenticated;

-- 'restored'; 'gone' when these aren't theirs to bring back or it is too late;
-- 'event_taken' when the meeting has new minutes, and the held copy stays.
create or replace function public.restore_minutes(
  p_chapter_id    uuid,
  p_meeting_id    uuid,
  p_restored_by   uuid,
  p_deleted_since timestamptz
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_held jsonb;
  v_part jsonb;
  v_was  public.chapter_document_folders;
  v_now  public.chapter_document_folders;
begin
  delete from public.deleted_minutes d
   where d.meeting_id = p_meeting_id
     and d.chapter_id = p_chapter_id
     and d.deleted_by = p_restored_by
     and d.deleted_at > p_deleted_since
     and d.held is not null
  returning d.held into v_held;
  if not found then
    return 'gone';
  end if;

  -- The folder first. A series folder that is gone is made again, as filing
  -- minutes would make it, under the same lock (`file_minutes_document`).
  select f.* into v_was
    from jsonb_array_elements(v_held) as part
   cross join lateral jsonb_populate_recordset(
     null::public.chapter_document_folders, part -> 'rows') as f
   where part ->> 'table' = 'chapter_document_folders';
  if v_was.id is not null then
    perform pg_advisory_xact_lock(
      hashtextextended('minutes-folders:' || p_chapter_id::text, 0));
    select * into v_now
      from public.chapter_document_folders
     where id = v_was.id and chapter_id = p_chapter_id
       for share;
    if not found then
      select * into v_now
        from public.chapter_document_folders
       where chapter_id = p_chapter_id
         and minutes_series_key = v_was.minutes_series_key
         for share;
      if not found and v_was.minutes_series_key <> 'root' then
        v_was.name := public.free_document_folder_name(p_chapter_id, v_was.name);
        perform public.restore_minutes_rows(
          'public.chapter_document_folders',
          jsonb_build_array(to_jsonb(v_was)));
        -- A new series folder with nobody to edit it takes the Minutes
        -- folder's editors (`chapter_document_folders_keep_levels`).
        update public.chapter_document_folders
           set can_edit = v_was.can_edit, can_manage = v_was.can_manage
         where id = v_was.id
        returning * into v_now;
      end if;
    end if;
  end if;

  for v_part in
    select part from jsonb_array_elements(v_held) as part
     where part ->> 'table' <> 'chapter_document_folders'
  loop
    perform public.restore_minutes_rows(
      (v_part ->> 'table')::regclass, v_part -> 'rows');
  end loop;

  -- In another folder, or in none, they keep the list of the one they were in,
  -- as a deleted folder leaves its files (`delete_document_folder`).
  if v_was.id is not null then
    update public.chapter_documents d
       set folder = v_now.name,
           who_can_see = case
             when v_now.id = v_was.id or v_was.who_can_see is null
               then d.who_can_see
             when d.who_can_see is null then v_was.who_can_see
             else array(select entry from unnest(d.who_can_see) as entry
                         where entry = any (v_was.who_can_see))
           end
     where d.chapter_id = p_chapter_id
       and d.meeting_id = p_meeting_id
       and (d.folder is distinct from v_now.name
            or v_now.id is distinct from v_was.id);
  end if;

  -- A meeting has one set of minutes, so another set started since kept these
  -- out. Raising undoes the delete above with the rest.
  if not exists (select 1 from public.meetings where id = p_meeting_id) then
    raise exception using errcode = 'unique_violation';
  end if;
  return 'restored';
exception
  when unique_violation then
    return 'event_taken';
end;
$$;

revoke all on function public.restore_minutes(uuid, uuid, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.restore_minutes(uuid, uuid, uuid, timestamptz)
  to service_role;

-- 3. The audio sweep -----------------------------------------------------------

-- Which of these stored recordings something still names: a recording's row, or
-- held minutes Undo could bring back (a path is chapter/minutes/file). One
-- statement, so minutes deleted or brought back meanwhile are never seen as
-- neither.
create or replace function public.meeting_audio_still_named(p_paths text[])
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(path), '{}')
    from unnest(p_paths) as path
   where exists (select 1
                   from public.meeting_recordings r
                  where r.storage_path = path)
      or exists (select 1
                   from public.deleted_minutes d
                  where d.meeting_id::text = split_part(path, '/', 2)
                    and d.held is not null);
$$;

revoke all on function public.meeting_audio_still_named(text[])
  from public, anon, authenticated;
grant execute on function public.meeting_audio_still_named(text[])
  to service_role;

-- 4. Deleting an account -------------------------------------------------------

-- The row stays for the sweep, which still has the stored files to clear. An
-- account's deletion ends with a second `anonymize_user`, which sets
-- `deleted_at` again, so minutes deleted while the first ran are emptied too.
create or replace function public.users_empty_deleted_minutes()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.deleted_minutes
     set held = null
   where deleted_by = new.id
      or held::text like '%' || new.id::text || '%';
  return null;
end;
$$;

revoke all on function public.users_empty_deleted_minutes()
  from public, anon, authenticated;

drop trigger if exists users_empty_deleted_minutes on public.users;
create trigger users_empty_deleted_minutes
  after update of deleted_at on public.users
  for each row
  when (new.deleted_at is not null)
  execute function public.users_empty_deleted_minutes();
