-- The new Frapp's preview switch (cutover Stage 0, #6443).
--
-- The new app is built on main behind a per-account switch until the flip
-- (#6440). A row here puts an account on the allowlist: only an account with a
-- row can see the "New Frapp" switch or turn it on, and `switched_on` is that
-- account's switch. No row, no switch, and the API answers 403 to a write.
--
-- Rows are added by hand on staging, for the accounts Paul names (the steps
-- are in spec/ui/cutover.md); nothing in the app adds one, and production gets
-- none. RLS on with no policy, so no client can read or write the table
-- directly: an account can't put itself on the allowlist. The API reads and
-- writes it through the service role.
--
-- The whole table goes at the cutover's sweep (Stage 5), when everyone is on
-- the new app.

create table if not exists public.new_frapp_preview (
  user_id uuid primary key references public.users(id) on delete cascade,
  switched_on boolean not null default false,
  added_at timestamptz not null default now(),
  switched_at timestamptz
);

alter table public.new_frapp_preview enable row level security;

comment on table public.new_frapp_preview is
  'The new Frapp preview allowlist (#6443): a row lets that account see and use the New Frapp switch; switched_on is the switch. Rows are added by hand on staging only. API only (RLS on, no policy). Dropped at the cutover sweep (#6440).';
comment on column public.new_frapp_preview.switched_on is
  'Whether this account sees the new app. Only the account itself changes it, through PUT /v1/users/me/new-frapp.';
comment on column public.new_frapp_preview.switched_at is
  'When switched_on last changed, or null if it never has.';
