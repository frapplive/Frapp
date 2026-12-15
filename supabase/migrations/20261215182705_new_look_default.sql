-- The new look becomes the default, on the phone and on web (#8023).
--
-- Until now `switched_on` was the preview switch, false until an account
-- turned it on. Paul, 2026-12-15: every member is moved onto the new look,
-- and each keeps a way back. `switched_on` keeps its meaning for the phone
-- builds already installed, which read it as `on`; the new default lives in
-- its own column so they aren't moved before they take the update.
--
-- `new_look` is the account's pick since the default flipped: null means it
-- hasn't picked, which reads as the new look, so every existing account and
-- every account with no row moves over with nothing written. The API sets
-- `switched_on` and `new_look` to the same pick on every press (a column
-- already reading it isn't written), so a pick made in an older build is a
-- pick here too.
--
-- `announcement_seen_at` is when the account closed the one-time notice that
-- Frapp has a new look. It shows once per account, not per device, so it
-- lives here beside the switch, as `notice_seen_at` does.
--
-- Additive and nullable: the API before this never selects them. They go
-- with the table at the cutover's sweep (#6440).

alter table public.new_frapp_preview
  add column if not exists new_look boolean,
  add column if not exists new_look_at timestamptz,
  add column if not exists announcement_seen_at timestamptz;

comment on column public.new_frapp_preview.new_look is
  'The account''s pick of look since the new look became the default (#8023): true the new look, false the previous one, null not picked (reads as the new look). Written with switched_on by PUT /v1/users/me/new-frapp.';
comment on column public.new_frapp_preview.new_look_at is
  'When new_look last changed, or null if it never has.';
comment on column public.new_frapp_preview.announcement_seen_at is
  'When this account closed the one-time "Frapp has a new look" notice (#8023), or null. Set once by the API (PUT /v1/users/me/new-frapp, announcement_seen: true).';
