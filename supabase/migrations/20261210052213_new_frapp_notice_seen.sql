-- When an account first saw the new Frapp's notice (#6484).
--
-- The first time an account turns the New Frapp switch on, the new app shows
-- a short notice that it is still being built and how to get back. It shows
-- once per account, not once per device, so "seen" lives here beside the
-- switch rather than in a browser or on a phone. Null until the account
-- closes the notice; the API sets it through PUT /v1/users/me/new-frapp and
-- never clears it.
--
-- Additive and nullable: the API before this never selects it. The column
-- goes with the table at the cutover's sweep (#6440).

alter table public.new_frapp_preview
  add column if not exists notice_seen_at timestamptz;

comment on column public.new_frapp_preview.notice_seen_at is
  'When this account closed the new Frapp''s first-time notice, or null if it never has. Set once by the API (PUT /v1/users/me/new-frapp, notice_seen: true).';

comment on table public.new_frapp_preview is
  'The new Frapp preview switch (#6443): one row per account that has pressed it; switched_on is the switch and notice_seen_at when it closed the first-time notice (#6484). Every signed-in account may preview since 2026-12-10. API only (RLS on, no policy). Dropped at the cutover sweep (#6440).';
