-- Deleting an account clears two copies of who the person was (#8769, Paul
-- 2026-12-22): the address on invites sent to them or that they joined with,
-- and the Discord name saved when they connected the chapter's server. The
-- invite and the connection stay, because they are the chapter's.
--
-- `anonymize_user` updates the `users` row before it deletes the member rows,
-- so `joined_via_invite_id` can still be read here. `old.email` is the address
-- before the scrub. The trigger fires on every update of a deleted row, not
-- only the first, because the scrub runs again after a retry and an old token
-- may have written a new address in between.
--
-- An invite still waiting for the person keeps working as a one-use link.
-- Accounts deleted before this migration are not covered.
--
-- Undo: drop trigger users_clear_contact_copies on public.users;
--       drop function public.users_clear_contact_copies();
-- What was cleared does not come back.

create or replace function public.users_clear_contact_copies()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  update public.invites
     set email = null
   where email is not null
     and (lower(btrim(email)) = lower(btrim(old.email))
       or (not reusable and id in (
         select m.joined_via_invite_id from public.members m where m.user_id = new.id
       )));
  update public.discord_connections
     set connected_discord_username = null
   where connected_by = new.id
     and connected_discord_username is not null;
  return null;
end;
$$;

comment on function public.users_clear_contact_copies() is
  'Clears a deleted person''s address from invites and their name from a Discord connection. See 20261223011019_clear_contact_copies_on_account_deletion.sql.';

revoke execute on function public.users_clear_contact_copies()
  from public, anon, authenticated;

drop trigger if exists users_clear_contact_copies on public.users;
create trigger users_clear_contact_copies
  after update on public.users
  for each row
  when (new.deleted_at is not null)
  execute function public.users_clear_contact_copies();
