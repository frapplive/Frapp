-- Which app each member last used, on which version, and on which day
-- (#6611): the web dashboard, the phone app, or the desktop app, which loads
-- the web app and names itself in `X-Client-Version` (`desktop-windows/0.4.1`).
-- PostHog can't answer this for staging (one project, production only), and
-- the API reads it from requests it already gets.
--
-- One row per member and app, rewritten at most once a day: the API remembers
-- what it last wrote, and `record_member_app_seen` skips a row that already
-- holds today's date and the same version, so a repeat from another API
-- instance writes nothing either. No IP address, no user agent string, no
-- content: the app, the kind of device, the version and a date.
--
-- RLS on and no policies, and no client grants: only the service role reads
-- or writes it. Additive: one new, empty table and one new function.

create table if not exists public.member_app_seen (
  user_id uuid not null references public.users(id) on delete cascade,
  app text not null check (app in ('web', 'mobile', 'desktop')),
  -- `ios` / `android` for the phone app, `mac` / `windows` / `linux` for the
  -- desktop app; null for the web dashboard, which doesn't say.
  platform text check (platform in ('ios', 'android', 'mac', 'windows', 'linux')),
  -- The version as the client reports it (`0.13`, `0.4.1`), and the phone
  -- app's build number; null where the client sends none (the web dashboard).
  version text check (version ~ '^\d{1,9}(\.\d{1,9}){0,2}$'),
  build integer check (build >= 0),
  -- The UTC day of the latest request recorded.
  last_seen_on date not null,
  primary key (user_id, app)
);

alter table public.member_app_seen enable row level security;
revoke all on table public.member_app_seen from anon, authenticated;

comment on table public.member_app_seen is
  'Which app (web, mobile, desktop) each member last used, its platform and version, and the UTC day, one row per member and app, written by the API at most once a day (#6611). Service role only. See 20261205014255_member_app_seen.sql.';

-- Insert the row, or move it to today and this version. A row that already
-- holds today's date and the same platform, version and build is left as it
-- is. Returns whether a row was written.
create or replace function public.record_member_app_seen(
  p_user_id uuid,
  p_app text,
  p_platform text,
  p_version text,
  p_build integer
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  insert into public.member_app_seen as seen
    (user_id, app, platform, version, build, last_seen_on)
  values
    (p_user_id, p_app, p_platform, p_version, p_build, (now() at time zone 'utc')::date)
  on conflict (user_id, app) do update
    set platform = excluded.platform,
        version = excluded.version,
        build = excluded.build,
        last_seen_on = excluded.last_seen_on
    where seen.last_seen_on is distinct from excluded.last_seen_on
       or seen.platform is distinct from excluded.platform
       or seen.version is distinct from excluded.version
       or seen.build is distinct from excluded.build;
  return found;
end;
$$;

comment on function public.record_member_app_seen(uuid, text, text, text, integer) is
  'Records that a member used an app today (#6611): inserts the member_app_seen row, or moves it to today and this platform, version and build; a row already holding all four is left alone. Returns whether a row was written. Service role only.';

do $$
declare
  v_fn text := 'public.record_member_app_seen(uuid, text, text, text, integer)';
begin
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
end $$;
