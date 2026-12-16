-- Signed-in devices (#6564, Cutover 4.6): the devices a member is signed in
-- on, and signing one out from another.
--
-- A "device" is one Supabase Auth session (`auth.sessions`), the thing a
-- refresh token belongs to. Auth already keeps one row per signed-in device;
-- what it doesn't keep is what the device is. `member_devices` adds that:
-- which app (web, phone, desktop), the kind of device, a label the member
-- recognises ("iPhone 17", "Chrome on Windows") and when the API last saw a
-- request from it. The API writes it from requests it already gets, at most
-- every few minutes per session.
--
-- No IP address and no location: the devices list shows the label and the
-- last-used date only (the issue's "needs Paul" line; without his yes there
-- is no location). No content.
--
-- `session_id` references `auth.sessions` with `on delete cascade`, so a
-- session that ends by any route (sign-out, expiry clean-up, the member
-- deleting their account, the sign-out functions below) takes its row with
-- it. A member's rows also go with their `users` row's cascade, and with
-- their account: account deletion deletes the Auth user, whose sessions
-- cascade here.
--
-- Every function is `security definer`, because `auth.sessions` is readable
-- only by its owner, and each one takes the member's `users.id` and touches
-- only sessions whose Auth user is that member's. RLS on with no policies and
-- no client grants: only the service role (the API) reads or writes any of
-- it. Additive: one new, empty table and five new functions.

create table if not exists public.member_devices (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  app text not null check (app in ('web', 'mobile', 'desktop')),
  -- As `member_app_seen.platform`: `ios` / `android` for the phone app,
  -- `mac` / `windows` / `linux` for the desktop app; null for the web.
  platform text check (platform in ('ios', 'android', 'mac', 'windows', 'linux')),
  -- What the member would call it: the phone's model ("iPhone 17"), or the
  -- browser and system read from the user agent ("Chrome on Windows").
  label text check (char_length(label) between 1 and 80),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists member_devices_user_id_idx
  on public.member_devices (user_id);

alter table public.member_devices enable row level security;
revoke all on table public.member_devices from anon, authenticated;

comment on table public.member_devices is
  'What each signed-in Auth session is (app, platform, label) and when the API last saw it, one row per auth.sessions row, cascading with it (#6564). Service role only. See 20261216064227_member_devices.sql.';

-- Record that a request came from this session: insert its row, or move
-- `last_seen_at` and keep the newest app, platform and label. Writes nothing
-- unless the session is live and belongs to this member's Auth user, and
-- nothing for a deleted account. Returns whether a row was written.
create or replace function public.record_member_device(
  p_user_id uuid,
  p_session_id uuid,
  p_app text,
  p_platform text,
  p_label text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.member_devices as d
    (session_id, user_id, app, platform, label)
  select s.id, u.id, p_app, p_platform, p_label
  from public.users u
  join auth.sessions s
    on s.id = p_session_id
   and s.user_id = u.supabase_auth_id
  where u.id = p_user_id
    and u.deleted_at is null
  on conflict (session_id) do update
    set app = excluded.app,
        platform = excluded.platform,
        label = coalesce(excluded.label, d.label),
        last_seen_at = now()
    where d.user_id = excluded.user_id;
  return found;
end;
$$;

comment on function public.record_member_device(uuid, uuid, text, text, text) is
  'Records that a request came from this Auth session (#6564): upserts its member_devices row when the session is live and belongs to the member. Returns whether a row was written. Service role only.';

-- The member's live sessions, newest first, each with what `member_devices`
-- knows of it. A session from before #6564, or one the API has not seen
-- since, has no row: it comes back with a null app and label, its Auth user
-- agent and its last refresh, and the API names it as best it can.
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
    and (s.not_after is null or s.not_after > now())
  order by 7 desc nulls last;
$$;

comment on function public.list_member_devices(uuid) is
  'The member''s live Auth sessions with their member_devices row, newest first (#6564). Never returns an IP address. Service role only.';

-- Sign one of the member's sessions out: delete it from `auth.sessions`,
-- which takes its refresh tokens (Auth's own cascade) and its
-- `member_devices` row with it. A session that isn't the member's is left
-- alone. Returns whether one was signed out.
create or replace function public.sign_out_member_device(
  p_user_id uuid,
  p_session_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from auth.sessions s
  using public.users u
  where s.id = p_session_id
    and s.user_id = u.supabase_auth_id
    and u.id = p_user_id;
  return found;
end;
$$;

comment on function public.sign_out_member_device(uuid, uuid) is
  'Deletes one of the member''s own Auth sessions (and so its refresh tokens and member_devices row) (#6564). Returns whether one was deleted. Service role only.';

-- Sign out every session of the member's but one (the device asking).
-- Returns how many were signed out.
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
    and s.id <> p_keep_session_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.sign_out_other_member_devices(uuid, uuid) is
  'Deletes every one of the member''s Auth sessions except the one named (#6564). Returns how many. Service role only.';

-- Whether a session is still live. The API asks this for a read it verifies
-- on the token alone (#5043), which Auth never sees, so a device signed out
-- from another one is refused at once rather than when its token expires.
create or replace function public.member_session_alive(p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from auth.sessions s
    where s.id = p_session_id
      and (s.not_after is null or s.not_after > now())
  );
$$;

comment on function public.member_session_alive(uuid) is
  'Whether an Auth session still exists and has not passed its not_after (#6564). Service role only.';

do $$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'public.record_member_device(uuid, uuid, text, text, text)',
    'public.list_member_devices(uuid)',
    'public.sign_out_member_device(uuid, uuid)',
    'public.sign_out_other_member_devices(uuid, uuid)',
    'public.member_session_alive(uuid)'
  ] loop
    execute format('revoke execute on function %s from public', v_fn);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke execute on function %s from anon', v_fn);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke execute on function %s from authenticated', v_fn);
    end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', v_fn);
    end if;
  end loop;
end $$;
