-- Real first and last names at setup (Paul's picks 2026-12-17, #8209).
--
-- `name_confirmed_at` is when the member last confirmed their first and last
-- name on setup's Your room (`PATCH /v1/users/me` with both parts). Null
-- means they never have: every account starts null, the ones that exist
-- today included, so each current member sees Your room once more, filled
-- in (Paul's pick: "Your room once on next open").
--
-- Once it is set, only an officer holding `roles:manage` changes the name
-- (Paul's pick: "Officers only, every chapter"). That one rule replaces the
-- per-chapter switch `chapters.members_can_change_name` (#5801) and its
-- 24-hour window. That column stays for now, read by nothing: the API before
-- this change selects it by name, so dropping it here would break that read
-- between this migration and the new API. A later migration drops it (#8218).

alter table public.users
  add column if not exists name_confirmed_at timestamptz;

comment on column public.users.name_confirmed_at is
  'When the member last confirmed their first and last name on setup''s Your room; null until they do (2026-12-17, #8209). Set, only an officer holding roles:manage changes the name.';
