-- Invites can give roles beside their own (#8315).
--
-- An invite (emailed, or a chapter link) granted one role, `role_id` (the
-- name in `role`), plus Everyone. Paul wants the inviter to give a new member
-- several: one base role or none as the invite's own role, plus any number of
-- other roles. The invite's own role stays as it is; the others ride beside it.
--
-- WHAT CHANGES
--
-- 1. `invites.extra_role_ids uuid[] not null default '{}'`: the other roles
--    the redeem grants, by id. Not foreign-keyed (an array can't be), so a
--    deleted role's id stays in the array; the API drops any id that no longer
--    names a role in the chapter, and re-checks each one against the sender's
--    reach at redeem, as it does the invite's own role. A constant default, so
--    adding the column rewrites no rows; every existing invite reads `{}`.
--
-- 2. `create_emailed_invites` writes `extra_role_ids` from each invite's JSON
--    (a JSON array of uuids). JSON without the key still inserts, with `{}`.
--    It keeps writing `rush_candidate_id` as
--    `20261223054924_rush_marks_by_hand.sql` made it do (#8823). Same
--    signature, so `create or replace` keeps its grants.
--
-- 3. A chapter link is one per SET of roles, not one per role. The two
--    one-live-link indexes (`invites_one_chapter_link_per_role` by name,
--    `invites_one_chapter_link_per_role_id` by id) gain `extra_role_ids`, so a
--    New Member link and a New Member + Social Chair link can both be live.
--    Without it, making the second turned the first off: a link already
--    posted in a group chat died because an officer ticked one more role.
--    The API stores a link's `extra_role_ids` sorted, so the same set is
--    always the same array and two officers can't both make it. Every live
--    link reads `{}` today, so no existing pair collides.
--
-- Promotion: migration before the API. The API that reads the column needs it;
-- an older API keeps working beside it (its inserts take the default, and the
-- function still accepts JSON without the key). Writes no data. Check:
--   select count(*) from public.invites where extra_role_ids <> '{}';  -- 0
--   select pg_get_functiondef('public.create_emailed_invites(uuid, uuid, jsonb, timestamptz, integer, integer)'::regprocedure) like '%extra_role_ids%';  -- true
-- Rollback: a later forward migration that restores `create_emailed_invites`
-- as 20261210215141_invites_role_id.sql defines it, turns off all but one live
-- link per role, recreates the two indexes as 20261120021816 and
-- 20261210215141 define them, then
--   alter table public.invites drop column extra_role_ids;
-- (an invite made in between loses its other roles, not its own).

alter table public.invites
  add column if not exists extra_role_ids uuid[] not null default '{}';

comment on column public.invites.extra_role_ids is
  'Roles this invite grants beside its own (role_id) and Everyone, by id (#8315). Never a base role, Everyone, or a role carrying *; the API checks each at create and again at redeem against the sender''s reach, and drops one that no longer passes or no longer exists. See 20261223083347_invite_extra_roles.sql.';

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
    insert into public.invites
      (token, chapter_id, role, role_id, extra_role_ids, expires_at, created_by, email, rush_candidate_id)
    select a.token, p_chapter_id, a.role, a.role_id, coalesce(a.extra_role_ids, '{}'), a.expires_at, p_created_by, a.email,
           a.rush_candidate_id
      from jsonb_to_recordset(p_invites)
             as a(token text, role text, role_id uuid, extra_role_ids uuid[], expires_at timestamptz, email text,
                  rush_candidate_id uuid)
    returning *
  )
  select coalesce(jsonb_agg(to_jsonb(inserted)), '[]'::jsonb)
    into v_rows
    from inserted;

  return jsonb_build_object('outcome', 'ok', 'invites', v_rows);
end;
$$;

comment on function public.create_emailed_invites(uuid, uuid, jsonb, timestamptz, integer, integer) is
  'Inserts a batch of emailed invites for one chapter and sender when it fits under both daily ceilings, counted under advisory locks; otherwise inserts nothing and answers the counted times (POST /v1/invites/email). Writes role_id since 20261210215141_invites_role_id.sql and extra_role_ids since 20261223083347_invite_extra_roles.sql. See 20261117172019_daily_limits_counted_under_lock.sql.';

drop index if exists public.invites_one_chapter_link_per_role;
create unique index if not exists invites_one_chapter_link_per_roles
  on public.invites (chapter_id, role, extra_role_ids)
  where reusable and revoked_at is null;

drop index if exists public.invites_one_chapter_link_per_role_id;
create unique index if not exists invites_one_chapter_link_per_role_ids
  on public.invites (chapter_id, role_id, extra_role_ids)
  where reusable and revoked_at is null and role_id is not null;
