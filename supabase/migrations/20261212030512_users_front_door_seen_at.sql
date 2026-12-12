-- The front door opens once per person (#6560, Cutover 4.2): the moment a
-- new member walks into the house after joining. Kept on the account, not the
-- membership, so it holds across devices and across chapters: someone who
-- joins a second chapter doesn't see the door again. Null until the joiner's
-- first front door; written by PATCH /v1/members/me/onboarding/front-door and
-- returned by GET /v1/users/me.
alter table public.users
  add column if not exists front_door_seen_at timestamptz;

comment on column public.users.front_door_seen_at is
  'When this person first walked through the front door after joining (#6560). Null until then; set once, never cleared.';
