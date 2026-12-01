-- Which desktop apps a member uses (Paul, 2026-11-30, #6491).
--
-- A web page can't tell whether an app is installed, so the web dashboard's
-- "Get the desktop app" bar offered Download to members who already had it
-- (Paul: "the 'download for windows' should be replaced with an open in
-- windows or something if the user is already on the desktop app"). The
-- desktop app says so itself: the first time it runs for a member it sets
-- that member's flag for its kind of computer, and the bar in a browser on
-- the same kind of computer offers Open instead.
--
-- Per account, like the rest of this table, so it follows the member to any
-- browser. Additive: an API older than this migration never reads the
-- columns, and the defaults leave every existing member on Download.

alter table public.user_settings
  add column if not exists desktop_app_windows boolean not null default false,
  add column if not exists desktop_app_mac boolean not null default false;

comment on column public.user_settings.desktop_app_windows is
  'The member has run the Windows desktop app signed in. Set by the app itself through PATCH /v1/settings; the web "Get the desktop app" bar reads it.';
comment on column public.user_settings.desktop_app_mac is
  'The member has run the Mac desktop app signed in. Set by the app itself through PATCH /v1/settings; the web "Get the desktop app" bar reads it.';
