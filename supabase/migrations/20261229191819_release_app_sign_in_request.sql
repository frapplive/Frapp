-- Switch account on the connect page (#9416).
--
-- Supabase Auth ties an app's sign-in request to the first account that opens
-- it, and answers every other account that the request doesn't exist. This lets
-- the account it is tied to let go of it, so the next one to open it can answer.
-- spec/behavior/ai.md § Connected AI apps owns the rule.
--
-- It touches one row of `auth.oauth_authorizations`: the account's own, still
-- unanswered and not expired. One nobody has opened answers true as well, so a
-- second press after a sign-out that failed goes on.
--
-- Undo: drop function public.release_app_sign_in_request(uuid, text);

create or replace function public.release_app_sign_in_request(
  p_user_id uuid,
  p_request_id text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update auth.oauth_authorizations a
     set user_id = null
    from public.users u
   where a.authorization_id = p_request_id
     and a.status = 'pending'
     and a.expires_at > now()
     and u.id = p_user_id
     and (a.user_id is null or a.user_id = u.supabase_auth_id);
  return found;
end;
$$;

comment on function public.release_app_sign_in_request(uuid, text) is
  'Unties an unanswered app sign-in request from the member''s account so another can open it (#9416). Returns whether there was one. Service role only.';

revoke execute on function public.release_app_sign_in_request(uuid, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.release_app_sign_in_request(uuid, text) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.release_app_sign_in_request(uuid, text) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.release_app_sign_in_request(uuid, text) to service_role;
  end if;
end $$;
