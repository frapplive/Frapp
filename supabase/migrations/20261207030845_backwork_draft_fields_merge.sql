-- Backwork drafts: merge a draft's fields in Postgres, not in the API (#5237).
--
-- The review table's cell edits (`PATCH /v1/backwork/drafts`), the upload's
-- AI fill (#5233) and the pages check (#5252) each read a draft's whole
-- `draft_fields`, changed it in the API and wrote it back. When two of them
-- overlapped on one draft, the later write erased the earlier one: an edit
-- landing during a fill was reverted, or the fill's values, `ai_filled` and
-- `ai_fill` were lost and the next visit filled (and charged) again.
--
-- WHAT CHANGES
--
-- Three functions, each one statement against the row it changes, so the
-- merge is computed from the row as it stands when the write locks it:
--
-- 1. `backwork_edit_draft_fields(chapter, uploader, ids, set, clear)` sets
--    the keys in `set`, removes the keys in `clear`, and takes every key it
--    touched off `ai_filled` (dropping `ai_filled` when none is left). Under
--    READ COMMITTED, an UPDATE that waited on another write's row lock
--    re-evaluates its SET against the committed row, so it merges into the
--    other write instead of overwriting it.
-- 2. `backwork_apply_ai_fill(chapter, uploader, id, fields, outcome,
--    course_read)` locks the draft, sets each key of `fields` only where the
--    draft's value is still missing, null, blank text or an empty list (the
--    API's `hasValue`), adds those keys to `ai_filled`, and sets `ai_fill`.
--    `course_read` is the draft's department and course number as the fill
--    read them: when either has changed since, the fill sets neither, so a
--    course is never half the model's and half the uploader's.
-- 3. `backwork_replace_draft_file(chapter, uploader, id, path, hash)` is the
--    pages check that added boxes (#5252): it points the draft at the file
--    flattened again and removes `pages_unchecked` and `ai_fill` from the
--    fields as they stand, leaving every other key.
--
-- Both keep the API's filters: the draft's chapter, its uploader, and
-- `draft_fields is not null` (a published row is never touched). Both return
-- the changed row, or no row when the draft isn't the uploader's any more.
--
-- API-only, like the table: the service role calls them. Writes no rows and
-- takes no table lock.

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
  v_touched text[] := array(select jsonb_object_keys(coalesce(p_set, '{}'::jsonb)))
    || coalesce(p_clear, '{}'::text[]);
begin
  return query
    update public.backwork_resources r
       set draft_fields =
         ((r.draft_fields - coalesce(p_clear, '{}'::text[])) || coalesce(p_set, '{}'::jsonb))
           - 'ai_filled'
           || coalesce(
                (select jsonb_build_object('ai_filled', jsonb_agg(f.key order by f.ord))
                   from jsonb_array_elements_text(
                          case when jsonb_typeof(r.draft_fields -> 'ai_filled') = 'array'
                               then r.draft_fields -> 'ai_filled'
                               else '[]'::jsonb end
                        ) with ordinality as f(key, ord)
                  where f.key <> all (v_touched)
                 having count(*) > 0),
                '{}'::jsonb
              )
     where r.id = any (p_ids)
       and r.chapter_id = p_chapter_id
       and r.uploader_id = p_uploader_id
       and r.draft_fields is not null
    returning r.*;
end;
$$;

create or replace function public.backwork_apply_ai_fill(
  p_chapter_id uuid,
  p_uploader_id uuid,
  p_id uuid,
  p_fields jsonb,
  p_outcome text,
  p_course_read jsonb default null
)
returns setof public.backwork_resources
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_current jsonb;
  v_new jsonb;
  v_filled jsonb;
begin
  select draft_fields into v_current
    from public.backwork_resources
   where id = p_id
     and chapter_id = p_chapter_id
     and uploader_id = p_uploader_id
     and draft_fields is not null
   for update;
  if not found then
    return;
  end if;

  -- Only the keys the draft has no value for: a value the uploader set while
  -- the model ran is theirs.
  -- Department and course number are one course (`checkBackworkFill`): the
  -- fill chose its pair against the draft as it read it. If the uploader
  -- changed either since, half of the model's course could land beside half
  -- of theirs, so the fill sets neither.
  if p_course_read is not null
     and (coalesce(v_current -> 'department_code', 'null'::jsonb)
            is distinct from coalesce(p_course_read -> 'department_code', 'null'::jsonb)
          or coalesce(v_current -> 'course_number', 'null'::jsonb)
            is distinct from coalesce(p_course_read -> 'course_number', 'null'::jsonb)) then
    p_fields := coalesce(p_fields, '{}'::jsonb) - 'department_code' - 'course_number';
  end if;

  select coalesce(jsonb_object_agg(f.key, f.value), '{}'::jsonb)
    into v_new
    from jsonb_each(coalesce(p_fields, '{}'::jsonb)) as f
   where v_current -> f.key is null
      or jsonb_typeof(v_current -> f.key) = 'null'
      or (jsonb_typeof(v_current -> f.key) = 'string'
          and (v_current ->> f.key) ~ '^\s*$')
      or v_current -> f.key = '[]'::jsonb;

  select coalesce(jsonb_agg(k.key order by k.ord), '[]'::jsonb)
    into v_filled
    from (
      select e.key, e.ord
        from jsonb_array_elements_text(
               case when jsonb_typeof(v_current -> 'ai_filled') = 'array'
                    then v_current -> 'ai_filled'
                    else '[]'::jsonb end
             ) with ordinality as e(key, ord)
      union all
      select n.key, 1000000 + row_number() over (order by n.key)
        from jsonb_object_keys(v_new) as n(key)
       where not coalesce(v_current -> 'ai_filled', '[]'::jsonb) ? n.key
    ) k;

  return query
    update public.backwork_resources
       set draft_fields = v_current
             || v_new
             || case when jsonb_array_length(v_filled) > 0
                     then jsonb_build_object('ai_filled', v_filled)
                     else '{}'::jsonb end
             || jsonb_build_object('ai_fill', p_outcome)
     where id = p_id
       and chapter_id = p_chapter_id
       and uploader_id = p_uploader_id
       and draft_fields is not null
    returning *;
end;
$$;

create or replace function public.backwork_replace_draft_file(
  p_chapter_id uuid,
  p_uploader_id uuid,
  p_id uuid,
  p_storage_path text,
  p_file_hash text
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
           draft_fields = r.draft_fields - 'pages_unchecked' - 'ai_fill'
     where r.id = p_id
       and r.chapter_id = p_chapter_id
       and r.uploader_id = p_uploader_id
       and r.draft_fields is not null
    returning r.*;
end;
$$;

-- The roles are checked first, as `delete_role`'s grants are, for a database
-- without them.
revoke execute on function public.backwork_edit_draft_fields(uuid, uuid, uuid[], jsonb, text[])
  from public;
revoke execute on function public.backwork_apply_ai_fill(uuid, uuid, uuid, jsonb, text, jsonb)
  from public;
revoke execute on function public.backwork_replace_draft_file(uuid, uuid, uuid, text, text)
  from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.backwork_edit_draft_fields(uuid, uuid, uuid[], jsonb, text[]) from anon;
    revoke execute on function public.backwork_apply_ai_fill(uuid, uuid, uuid, jsonb, text, jsonb) from anon;
    revoke execute on function public.backwork_replace_draft_file(uuid, uuid, uuid, text, text) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.backwork_edit_draft_fields(uuid, uuid, uuid[], jsonb, text[]) from authenticated;
    revoke execute on function public.backwork_apply_ai_fill(uuid, uuid, uuid, jsonb, text, jsonb) from authenticated;
    revoke execute on function public.backwork_replace_draft_file(uuid, uuid, uuid, text, text) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.backwork_edit_draft_fields(uuid, uuid, uuid[], jsonb, text[]) to service_role;
    grant execute on function public.backwork_apply_ai_fill(uuid, uuid, uuid, jsonb, text, jsonb) to service_role;
    grant execute on function public.backwork_replace_draft_file(uuid, uuid, uuid, text, text) to service_role;
  end if;
end;
$$;
