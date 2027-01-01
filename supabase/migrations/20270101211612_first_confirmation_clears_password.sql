-- An account starts with no password.
--
-- Members join with an emailed code, Google or Apple, and neither app asks for
-- a password when someone joins. Supabase Auth still keeps one that was sent
-- with a sign-up, and it stays on the account after the address's owner
-- confirms it with a code. So the first confirmation of an emailed sign-up now
-- clears it. A password set later, by someone signed in, is kept.
--
-- An account the admin API makes already confirmed (`email_confirm: true`, as
-- the store reviewers' sign-in and the deploy walk do) keeps its password: Auth
-- sends it no email, so `confirmation_sent_at` is empty.
--
-- spec/behavior/onboarding.md owns the rule.
--
-- Promote: nothing by hand. An account that is already confirmed keeps whatever
-- password it has.
--
-- The trigger sits on a table Supabase manages, so a dump-only restore loses it:
-- scripts/db-restore.sh.
--
-- Undo: drop trigger first_confirmation_clears_password on auth.users; then
-- drop function public.first_confirmation_clears_password().

-- `create trigger` waits for writes to auth.users to finish and holds new ones
-- back. Give up after 5 seconds instead of holding every sign-in.
set local lock_timeout = '5s';

create function public.first_confirmation_clears_password()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.encrypted_password := null;
  return new;
end;
$$;

revoke all on function public.first_confirmation_clears_password()
  from public, anon, authenticated, service_role;

create trigger first_confirmation_clears_password
  before update of email_confirmed_at on auth.users
  for each row
  when (
    old.email_confirmed_at is null
    and new.email_confirmed_at is not null
    and old.confirmation_sent_at is not null
  )
  execute function public.first_confirmation_clears_password();
