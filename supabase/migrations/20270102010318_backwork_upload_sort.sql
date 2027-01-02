-- Backwork's upload, rebuilt: a whole folder sorted at once (#9546).
--
-- WHAT CHANGES
--
-- 1. Two more kinds of file, "Slides" and "Activity". A folder of lectures is
--    mostly slides, and both used to land in "Other".
-- 2. The `backwork` bucket takes Markdown, which class notes often are. The
--    list mirrors the `backwork` kind in
--    `packages/validation/src/upload-allowlists.ts`; HTML and SVG stay out.
-- 3. `backwork_edit_draft_fields` also takes the keys it touches off `unsure`,
--    the list of details the sort guessed at, exactly as it does `ai_filled`:
--    a detail the uploader set, or agreed with, is no longer a guess. An edit
--    that sends `unsure` itself (Undo) sets the list as sent.
--
--    Same signature and grants as 20261207030845.
-- 4. `backwork_replace_draft_file` takes `p_unseen`: a file covered without its
--    uploader looking keeps the draft waiting for that in the same statement
--    that swaps the file, so it can never be published in between. It has a
--    default, so the API running before this one calls it as it always did.
--
-- Adding values to the check only widens it: every row
-- already passes, so it is added unvalidated and validated after, which takes
-- no lock that blocks reads or writes for longer than an instant.

alter table public.backwork_resources
  drop constraint if exists backwork_resources_assignment_type_check;
alter table public.backwork_resources
  add constraint backwork_resources_assignment_type_check
  check (assignment_type in (
    'Exam', 'Midterm', 'Final Exam', 'Quiz', 'Homework', 'Lab', 'Project',
    'Activity', 'Study Guide', 'Notes', 'Slides', 'Other'
  )) not valid;
alter table public.backwork_resources
  validate constraint backwork_resources_assignment_type_check;

do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;
  update storage.buckets
     set allowed_mime_types = array[
           'image/jpeg',
           'image/png',
           'image/gif',
           'image/webp',
           'application/pdf',
           'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
           'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
           'application/vnd.openxmlformats-officedocument.presentationml.presentation',
           'application/msword',
           'application/vnd.ms-excel',
           'application/vnd.ms-powerpoint',
           'text/plain',
           'text/csv',
           'text/markdown'
         ]
   where id = 'backwork';
end;
$$;

create or replace function public.backwork_edit_draft_fields(
  p_chapter_id uuid,
  p_uploader_id uuid,
  p_ids uuid[],
  p_set jsonb,
  p_clear text[]
)
returns setof public.backwork_resources
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_set jsonb := coalesce(p_set, '{}'::jsonb);
  v_touched text[] := array(select jsonb_object_keys(v_set))
    || coalesce(p_clear, '{}'::text[]);
begin
  return query
    update public.backwork_resources r
       set draft_fields =
         (r.draft_fields - coalesce(p_clear, '{}'::text[]) - 'ai_filled' - 'unsure')
         || coalesce(
              (select jsonb_object_agg(l.list, l.keys)
                 from (
                   select m.list, jsonb_agg(f.key order by f.ord) as keys
                     from (values ('ai_filled'), ('unsure')) as m(list)
                    cross join lateral jsonb_array_elements_text(
                            case when jsonb_typeof(r.draft_fields -> m.list) = 'array'
                                 then r.draft_fields -> m.list
                                 else '[]'::jsonb end
                          ) with ordinality as f(key, ord)
                    where m.list <> all (v_touched)
                      and f.key <> all (v_touched)
                    group by m.list
                 ) l),
              '{}'::jsonb
            )
         || v_set
     where r.id = any (p_ids)
       and r.chapter_id = p_chapter_id
       and r.uploader_id = p_uploader_id
       and r.draft_fields is not null
    returning r.*;
end;
$$;

drop function if exists public.backwork_replace_draft_file(uuid, uuid, uuid, text, text);
create or replace function public.backwork_replace_draft_file(
  p_chapter_id uuid,
  p_uploader_id uuid,
  p_id uuid,
  p_storage_path text,
  p_file_hash text,
  p_unseen boolean default false
)
returns setof public.backwork_resources
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  return query
    update public.backwork_resources r
       set storage_path = p_storage_path,
           file_hash = p_file_hash,
           is_redacted = true,
           draft_fields = (r.draft_fields - 'pages_unchecked' - 'ai_fill')
             || case when p_unseen then '{"pages_unchecked": true}'::jsonb
                     else '{}'::jsonb end
     where r.id = p_id
       and r.chapter_id = p_chapter_id
       and r.uploader_id = p_uploader_id
       and r.draft_fields is not null
    returning r.*;
end;
$$;

-- The roles are checked first, for a database without them.
revoke execute on function public.backwork_replace_draft_file(uuid, uuid, uuid, text, text, boolean)
  from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.backwork_replace_draft_file(uuid, uuid, uuid, text, text, boolean) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.backwork_replace_draft_file(uuid, uuid, uuid, text, text, boolean) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.backwork_replace_draft_file(uuid, uuid, uuid, text, text, boolean) to service_role;
  end if;
end;
$$;
