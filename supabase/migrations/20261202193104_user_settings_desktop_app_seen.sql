-- Which desktop app version a member runs, on what kind of computer (#6614).
--
-- Paul, 2026-12-02: the desktop app "shows up as web", and a copy that sat
-- on 0.1.0 for days was invisible (#6593). The web app inside the desktop
-- app now reports the shell's version and kind of computer each time it
-- loads, through PATCH /v1/settings, and the API stamps when. One row per
-- member, the last copy they ran: enough to count installs by version and
-- platform, and to see who is on a stale copy.
--
-- Additive and nullable: an API older than this never reads the columns,
-- and null means the member has not run the desktop app since.

alter table public.user_settings
  add column if not exists desktop_app_version text,
  add column if not exists desktop_app_platform text,
  add column if not exists desktop_app_seen_at timestamptz;

alter table public.user_settings
  drop constraint if exists user_settings_desktop_app_platform_check;
alter table public.user_settings
  add constraint user_settings_desktop_app_platform_check
  check (desktop_app_platform is null or desktop_app_platform in ('windows', 'mac', 'linux'));

comment on column public.user_settings.desktop_app_version is
  'The version of the desktop app the member last ran signed in, such as 0.1.3061. Reported by the web app inside the shell through PATCH /v1/settings.';
comment on column public.user_settings.desktop_app_platform is
  'The kind of computer that copy ran on: windows, mac or linux.';
comment on column public.user_settings.desktop_app_seen_at is
  'When the desktop app last reported its version for this member. Set by the API.';
