-- Invites remember their role by id, not only by name (#7613).
--
-- `invites.role` holds the role's NAME, and the API matched it by name at
-- redeem. Renaming a role between sending an invite and opening it lost the
-- match: the joiner silently got only the Everyone role. Officers rename
-- roles, so the invite now carries the role's id beside its name.
--
-- WHAT CHANGES
--
-- 1. `invites.role_id`: the role the invite grants, by id. Nullable, and set
--    null when the role is deleted, so a deleted role's invite keeps today's
--    behaviour (the API falls back to the name, then to Everyone; a role
--    created later under that name still captures it, #7621). The name
--    column stays: installed phone builds still send and read names.
--
-- 2. Backfill: every invite whose name matches a role in its chapter gets
--    that role's id. `roles` is `unique (chapter_id, name)`, so a name
--    matches one role or none. It only fills the new column; nothing is
--    deleted or rewritten.
--
-- 3. `invites_one_chapter_link_per_role_id`: at most one live chapter link
--    per role by id, so two officers making a link for the same role at the
--    same moment can't both win once the role has been renamed. The name
--    index (`invites_one_chapter_link_per_role`) stays, so this migration
--    only adds.
--
-- 4. `create_emailed_invites` writes `role_id` from each invite's JSON. JSON
--    without the key still inserts, with `role_id` null.

alter table public.invites
  add column if not exists role_id uuid
    references public.roles (id) on delete set null;

comment on column public.invites.role_id is
  'The role this invite grants, by id, so a renamed role still applies at redeem (#7613). Null for an invite whose role was deleted, one that named no role in its chapter when this column was added, and one an older API made; the API then matches `role` by name. See 20261210215141_invites_role_id.sql.';

create index if not exists invites_role_id_idx
  on public.invites (role_id)
  where role_id is not null;

update public.invites i
   set role_id = r.id
  from public.roles r
 where r.chapter_id = i.chapter_id
   and r.name = i.role
   and i.role_id is null;

create unique index if not exists invites_one_chapter_link_per_role_id
  on public.invites (chapter_id, role_id)
  where reusable and revoked_at is null and role_id is not null;

create or replace function public.create_emailed_invites(
  p_chapter_id uuid,
  p_created_by uuid,
  p_invites jsonb,
  p_since timestamptz,
  p_chapter_limit integer,
  p_inviter_limit integer
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_needed integer := jsonb_array_length(p_invites);
  v_chapter timestamptz[];
  v_inviter timestamptz[];
  v_rows jsonb;
begin
  -- Chapter, then sender, in every call: two calls never wait on each other
  -- in opposite orders.
  perform pg_advisory_xact_lock(
    hashtextextended('invite_email_chapter:' || p_chapter_id::text, 0)
  );
  perform pg_advisory_xact_lock(
    hashtextextended('invite_email_sender:' || p_created_by::text, 0)
  );

  select coalesce(array_agg(i.created_at order by i.created_at), '{}')
    into v_chapter
    from public.invites i
   where i.chapter_id = p_chapter_id
     and i.email is not null
     and i.email_failed_at is null
     and i.created_at > p_since;

  select coalesce(array_agg(i.created_at order by i.created_at), '{}')
    into v_inviter
    from public.invites i
   where i.created_by = p_created_by
     and i.email is not null
     and i.email_failed_at is null
     and i.created_at > p_since;

  if cardinality(v_chapter) + v_needed > p_chapter_limit
     or cardinality(v_inviter) + v_needed > p_inviter_limit then
    return jsonb_build_object(
      'outcome', 'over',
      'chapter', to_jsonb(v_chapter),
      'inviter', to_jsonb(v_inviter)
    );
  end if;

  with inserted as (
    insert into public.invites (token, chapter_id, role, role_id, expires_at, created_by, email)
    select a.token, p_chapter_id, a.role, a.role_id, a.expires_at, p_created_by, a.email
      from jsonb_to_recordset(p_invites)
             as a(token text, role text, role_id uuid, expires_at timestamptz, email text)
    returning *
  )
  select coalesce(jsonb_agg(to_jsonb(inserted)), '[]'::jsonb)
    into v_rows
    from inserted;

  return jsonb_build_object('outcome', 'ok', 'invites', v_rows);
end;
$$;

comment on function public.create_emailed_invites(uuid, uuid, jsonb, timestamptz, integer, integer) is
  'Inserts a batch of emailed invites for one chapter and sender when it fits under both daily ceilings, counted under advisory locks; otherwise inserts nothing and answers the counted times (POST /v1/invites/email). Writes role_id since 20261210215141_invites_role_id.sql. See 20261117172019_daily_limits_counted_under_lock.sql.';
