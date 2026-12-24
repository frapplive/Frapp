-- Someone who signs in with their school address doesn't type a second code
-- (#8757, epic #5833; `spec/architecture/school-layer.md` § 2.2).
--
-- * `hold_school_address`: an address already proved makes its holder a member
--   of the school, under the rules a typed code always had: the school takes
--   the address's domain, and one address holds one account's place. The API
--   calls it with the address Supabase Auth verified for the sign-in
--   (`verified_via` 'sso'), never one from a request.
-- * `confirm_school_email_verification` ends with it, in place of its own
--   copy of those rules. What it answers is unchanged.
--
-- Posture: service role only, like the function it came out of.
--
-- Promotion: apply before the API that calls it. No data step.
-- Rollback: a forward migration that restores
-- confirm_school_email_verification(uuid, uuid, uuid, text, integer) as
-- 20261224030340 wrote it, then drops
-- hold_school_address(uuid, uuid, text, text), once no deployed API calls it.

create or replace function public.hold_school_address(
  p_user_id   uuid,
  p_school_id uuid,
  p_email     text,
  p_via       text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(p_email));
  v_key text := public.school_email_key(p_email);
  v_member_id uuid;
begin
  if not exists (
    select 1 from public.schools s
     where s.id = p_school_id and s.status <> 'suspended'
  ) or not public.school_takes_email_domain(
    p_school_id, public.school_email_domain(v_email)
  ) then
    return jsonb_build_object('ok', false, 'reason', 'school_not_verifiable');
  end if;

  -- One school address proves one account. Asked only once the address is
  -- proved, so only its holder learns it is taken, and under a lock on the
  -- school and mailbox, so two accounts can't both pass and meet the unique
  -- index.
  perform pg_advisory_xact_lock(hashtextextended(
    'school_email_member:' || p_school_id::text || ':' || v_key, 0));
  if exists (
    select 1 from public.school_members m
     where m.school_id = p_school_id
       and public.school_email_key(m.verified_email) = v_key
       and m.user_id <> p_user_id
  ) then
    return jsonb_build_object('ok', false, 'reason', 'address_taken');
  end if;

  insert into public.school_members as m (
    school_id, user_id, status, verified_via, verified_email, verified_at
  ) values (
    p_school_id, p_user_id, 'member', p_via, v_email, now()
  )
  on conflict (school_id, user_id) do update
     set verified_via = excluded.verified_via,
         verified_email = excluded.verified_email,
         verified_at = excluded.verified_at,
         left_at = null,
         -- A PNM or alum who proves the address again keeps that status.
         status = m.status
  returning m.id into v_member_id;

  return jsonb_build_object('ok', true, 'member_id', v_member_id);
end;
$$;

revoke all on function public.hold_school_address(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.hold_school_address(uuid, uuid, text, text)
  to service_role;

-- As 20261224030340 wrote it, but for its last step.
create or replace function public.confirm_school_email_verification(
  p_user_id         uuid,
  p_school_id       uuid,
  p_verification_id uuid,
  p_code_hash       text,
  p_max_attempts    integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.school_email_verifications;
  v_held jsonb;
begin
  select * into v_row
    from public.school_email_verifications
   where id = p_verification_id
     and user_id = p_user_id
     and school_id = p_school_id
   for update;

  if not found or v_row.closed_at is not null then
    if found and v_row.outcome = 'exhausted' then
      return jsonb_build_object('ok', false, 'reason', 'too_many_attempts');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'no_code');
  end if;

  if v_row.expires_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;

  if v_row.attempts >= p_max_attempts then
    update public.school_email_verifications
       set closed_at = now(), outcome = 'exhausted'
     where id = v_row.id;
    return jsonb_build_object('ok', false, 'reason', 'too_many_attempts');
  end if;

  if v_row.code_hash is distinct from p_code_hash then
    update public.school_email_verifications
       set attempts = attempts + 1,
           closed_at = case when attempts + 1 >= p_max_attempts then now() end,
           outcome = case when attempts + 1 >= p_max_attempts then 'exhausted' end
     where id = v_row.id;
    if v_row.attempts + 1 >= p_max_attempts then
      return jsonb_build_object('ok', false, 'reason', 'too_many_attempts');
    end if;
    return jsonb_build_object(
      'ok', false, 'reason', 'wrong_code',
      'attempts_left', p_max_attempts - v_row.attempts - 1
    );
  end if;

  -- The school or its domain may have changed since the code went out.
  v_held := public.hold_school_address(p_user_id, p_school_id, v_row.email, 'email_code');
  if not (v_held ->> 'ok')::boolean then
    if v_held ->> 'reason' = 'address_taken' then
      update public.school_email_verifications
         set closed_at = now(), outcome = 'superseded'
       where id = v_row.id;
    end if;
    return v_held;
  end if;

  update public.school_email_verifications
     set closed_at = now(), outcome = 'verified'
   where id = v_row.id;
  update public.school_email_verifications
     set closed_at = now(), outcome = 'superseded'
   where user_id = p_user_id and school_id = p_school_id and closed_at is null;

  return v_held;
end;
$$;

revoke all on function public.confirm_school_email_verification(uuid, uuid, uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.confirm_school_email_verification(uuid, uuid, uuid, text, integer)
  to service_role;
