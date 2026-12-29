-- A connected AI app is not one of the member's devices (#9419).
--
-- Supabase Auth keeps an app's sign-in as a session of the member's, told apart
-- by `auth.sessions.oauth_client_id`. Signed-in devices listed it as "Unknown
-- device", and signing out everywhere else ended it while Linked apps still
-- said it was connected. Now:
--
-- 1. `list_member_devices` and `sign_out_other_member_devices` skip those
--    sessions. Otherwise both are as 20261216064227_member_devices.sql made
--    them, grants included.
-- 2. `live_ai_connections` is the member's connections whose app still has a
--    session: what Linked apps shows, and what an approval is kept for.
--
-- spec/behavior/ai.md § Connected AI apps owns the rule.
--
-- Undo: put back both functions from 20261216064227_member_devices.sql and drop
-- function public.live_ai_connections(uuid).

-- 1. ------------------------------------------------------------------------

create or replace function public.list_member_devices(p_user_id uuid)
returns table (
  session_id uuid,
  app text,
  platform text,
  label text,
  user_agent text,
  signed_in_at timestamptz,
  last_seen_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.id,
         d.app,
         d.platform,
         d.label,
         s.user_agent,
         s.created_at,
         greatest(d.last_seen_at, s.updated_at, s.created_at)
  from public.users u
  join auth.sessions s on s.user_id = u.supabase_auth_id
  left join public.member_devices d on d.session_id = s.id
  where u.id = p_user_id
    and u.deleted_at is null
    and s.oauth_client_id is null
    and (s.not_after is null or s.not_after > now())
  order by 7 desc nulls last;
$$;

create or replace function public.sign_out_other_member_devices(
  p_user_id uuid,
  p_keep_session_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  delete from auth.sessions s
  using public.users u
  where s.user_id = u.supabase_auth_id
    and u.id = p_user_id
    and s.id <> p_keep_session_id
    and s.oauth_client_id is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.sign_out_other_member_devices(uuid, uuid) is
  'Deletes every one of the member''s Auth sessions except the one named and their connected apps'' (#6564, #9419). Returns how many. Service role only.';

-- 2. ------------------------------------------------------------------------

create or replace function public.live_ai_connections(p_user_id uuid)
returns setof public.ai_connections
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.*
  from public.ai_connections c
  join public.users u on u.id = c.user_id
  where c.user_id = p_user_id
    and (
      -- Connected just now: the app has as long as Auth's code lasts, ten
      -- minutes, to begin its session.
      c.created_at > now() - interval '10 minutes'
      or exists (
        select 1 from auth.sessions s
        where s.user_id = u.supabase_auth_id
          and s.oauth_client_id = c.client_id
          and (s.not_after is null or s.not_after > now())
      )
    );
$$;

comment on function public.live_ai_connections(uuid) is
  'The member''s ai_connections, in every chapter, whose app still has a live Auth session or is about to begin one (#9419). Service role only.';

revoke execute on function public.live_ai_connections(uuid) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.live_ai_connections(uuid) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.live_ai_connections(uuid) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.live_ai_connections(uuid) to service_role;
  end if;
end $$;
