-- Files uploaded to an event (#7974). `spec/behavior/chapter-docs.md`
-- § Event files.
--
-- 1. `chapter_documents.event_id`: the event a file was uploaded to. Who can
--    open the file is that event's own invite rule, read by the API each time
--    (`canSeeDocument`), never a copy of it stored here, so a changed invite
--    can't leave a stale list behind.
-- 2. `delete_replaced_occurrences`: a rebuilt meeting takes over the files of
--    the one it replaces, as it takes over the attachments that name them.
-- 3. `delete_document_folder`: leaves an event's file without a list.
--
-- No foreign key, on purpose: with `on delete set null` a deleted event would
-- hand its file to whatever folder it sits in, which can be more people than
-- the event invited. A file whose event is gone stays with its uploader, the
-- President and anyone the uploader adds.
--
-- Promotion: runs before the API, safe both ways. The API serving while this
-- runs neither reads nor writes the column. No data is written. Locks: a
-- nullable column (no rewrite), a partial index on a column that is null on
-- every row, and two functions replaced.
-- Rollback: `drop index public.chapter_documents_event_id_idx; alter table
-- public.chapter_documents drop column event_id;` and the functions as
-- 20261120222934 and 20261116185618 have them. Files uploaded to an event
-- meanwhile then follow their folder's list ("Event files", which starts at
-- the top tier alone).

set local lock_timeout = '5s';

alter table public.chapter_documents
  add column if not exists event_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'chapter_documents_event_file_has_no_list'
       and conrelid = 'public.chapter_documents'::regclass
  ) then
    -- An event's file is an upload, and its event's invite stands in for a
    -- list of its own.
    alter table public.chapter_documents
      add constraint chapter_documents_event_file_has_no_list check (
        event_id is null
        or (meeting_id is null and drive_file_id is null and who_can_see is null)
      ) not valid;
  end if;
end
$$;

alter table public.chapter_documents
  validate constraint chapter_documents_event_file_has_no_list;

create index if not exists chapter_documents_event_id_idx
  on public.chapter_documents (chapter_id, event_id)
  where event_id is not null;

comment on column public.chapter_documents.event_id is
  'The event this file was uploaded to (#7974), or null. Whoever that event invites opens the file, in place of its folder''s list; also_seen_by still adds readers. No foreign key: a file whose event is gone must not fall open to its folder.';

create or replace function public.delete_replaced_occurrences(
  p_chapter_id uuid,
  p_old_ids uuid[],
  p_from_ids uuid[],
  p_to_ids uuid[]
)
returns setof public.event_excuses
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
begin
  if coalesce(array_length(p_from_ids, 1), 0)
     <> coalesce(array_length(p_to_ids, 1), 0) then
    raise exception 'from and to must pair up'
      using errcode = '22023';
  end if;

  -- Both ends of every pair are this chapter's events, and only an old row
  -- being deleted is carried from.
  if exists (
    select 1
      from unnest(p_from_ids, p_to_ids) as m(from_id, to_id)
     where not (m.from_id = any(p_old_ids))
        or not exists (
          select 1 from public.events e
           where e.id = m.to_id and e.chapter_id = p_chapter_id
        )
  ) then
    raise exception 'every pair must carry from an old occurrence to one of the chapter''s events'
      using errcode = '22023';
  end if;

  -- A meeting's agenda and attachments are its own (#4934), so a rebuilt
  -- meeting takes over the one it replaces.
  update public.events e
     set agenda = o.agenda,
         attachments = o.attachments
    from unnest(p_from_ids, p_to_ids) as m(from_id, to_id)
    join public.events o
      on o.id = m.from_id
     and o.chapter_id = p_chapter_id
   where e.id = m.to_id
     and e.chapter_id = p_chapter_id;

  -- Files uploaded to the old meeting (#7974): the rebuilt meeting took over
  -- the attachment above, and who can open the file is its event's invite.
  update public.chapter_documents d
     set event_id = m.to_id
    from unnest(p_from_ids, p_to_ids) as m(from_id, to_id)
   where d.event_id = m.from_id
     and d.chapter_id = p_chapter_id;

  -- An approved excuse's EXCUSED row first, while the excuse still says which
  -- member it belongs to on the old meeting.
  update public.event_attendance a
     set event_id = m.to_id
    from unnest(p_from_ids, p_to_ids) as m(from_id, to_id)
   where a.event_id = m.from_id
     and a.status = 'EXCUSED'
     and exists (
       select 1 from public.event_excuses x
        where x.event_id = m.from_id
          and x.user_id = a.user_id
          and x.chapter_id = p_chapter_id
          and x.status = 'APPROVED'
     );

  update public.event_excuses x
     set event_id = m.to_id
    from unnest(p_from_ids, p_to_ids) as m(from_id, to_id)
   where x.event_id = m.from_id
     and x.chapter_id = p_chapter_id;

  -- Its suggested agenda items, decided ones included, and when the model
  -- last wrote them (#5534): what was added there stays added, what was
  -- dismissed stays dismissed, and the rebuilt meeting isn't asked again.
  update public.event_agenda_suggestions s
     set event_id = m.to_id
    from unnest(p_from_ids, p_to_ids) as m(from_id, to_id)
   where s.event_id = m.from_id
     and s.chapter_id = p_chapter_id;

  -- What an officer sent there from earlier minutes (#5790): the rebuilt
  -- meeting takes over the agenda item, so it takes over the record of it.
  update public.meeting_next_agenda_items n
     set event_id = m.to_id
    from unnest(p_from_ids, p_to_ids) as m(from_id, to_id)
   where n.event_id = m.from_id
     and n.chapter_id = p_chapter_id;

  update public.event_agenda_suggestion_runs r
     set event_id = m.to_id
    from unnest(p_from_ids, p_to_ids) as m(from_id, to_id)
   where r.event_id = m.from_id
     and r.chapter_id = p_chapter_id
     and not exists (
       select 1 from public.event_agenda_suggestion_runs t
        where t.event_id = m.to_id
     );

  return query
    select x.*
      from public.event_excuses x
     where x.event_id = any(p_old_ids)
       and x.chapter_id = p_chapter_id
       and x.status in ('PENDING', 'APPROVED');

  delete from public.events
   where id = any(p_old_ids)
     and chapter_id = p_chapter_id;
end;
$$;

-- Deleting a folder hands a restricted folder's list to the files it held,
-- except an event's: its event's invite decides who opens it wherever it is
-- filed, and the check above refuses it a list. Otherwise as 20261116185618
-- has it.
create or replace function public.delete_document_folder(
  p_chapter_id uuid,
  p_folder_id uuid
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_folder public.chapter_document_folders;
begin
  select * into v_folder
    from public.chapter_document_folders
   where id = p_folder_id and chapter_id = p_chapter_id
   for update;
  if not found then
    return false;
  end if;
  if v_folder.who_can_see is not null then
    update public.chapter_documents
       set who_can_see = case
             when who_can_see is null then v_folder.who_can_see
             else array(
               select entry from unnest(who_can_see) as entry
                where entry = any (v_folder.who_can_see)
             )
           end
     where chapter_id = p_chapter_id and folder = v_folder.name
       and event_id is null;
  end if;
  update public.chapter_documents
     set folder = null
   where chapter_id = p_chapter_id and folder = v_folder.name;
  delete from public.chapter_document_folders
   where id = p_folder_id and chapter_id = p_chapter_id;
  return true;
end;
$$;
