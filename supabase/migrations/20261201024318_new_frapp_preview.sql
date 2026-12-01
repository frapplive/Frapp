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

-- A deleted account leaves the allowlist. `anonymize_user` tombstones the
-- users row rather than deleting it, so the cascade above never fires for it;
-- a trigger on `users.deleted_at`, as `meeting_drafts` does
-- (20261112180000), rather than another redefinition of that function.
create or replace function public.new_frapp_preview_drop_for_deleted_user()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  delete from public.new_frapp_preview where user_id = new.id;
  return new;
end;
$$;

revoke execute on function public.new_frapp_preview_drop_for_deleted_user()
  from public, anon, authenticated;

drop trigger if exists users_drop_new_frapp_preview on public.users;
create trigger users_drop_new_frapp_preview
  after update of deleted_at on public.users
  for each row
  when (new.deleted_at is not null and old.deleted_at is null)
  execute function public.new_frapp_preview_drop_for_deleted_user();
