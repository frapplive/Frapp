-- Deleting an account clears the copies of who the person was that it used to
-- leave behind (#8769, Paul 2026-12-22):
--
-- 1. The address on invites sent to them or that they joined with, and the
--    Discord name and account number saved when they connected the chapter's
--    server. The invite and the connection stay, because they are the
--    chapter's.
-- 2. Their recruitment information, as the withdraw link's "Delete my
--    recruitment information" does it (ifc-recruitment.md): their record and
--    form answers go, and each chapter's card is closed and loses a name the
--    person gave. A name a member typed stays.
--
-- 1. Contact copies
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
-- 2. Recruitment information
--
-- `delete_recruitment_information` is the one rule for both doors, lifted out
-- of `withdraw_interest_form`. For a withdraw link it reaches a little further
-- than before: a card tied to a record merged into the person's, or to a form
-- they sent from another address, closes too instead of staying open by name.
-- On an account it finds the person by their records, by forms sent from their
-- address at a chapter with no school, and by a card linked to the account
-- whose record a season's close already deleted.
--
-- Undo: drop trigger users_clear_contact_copies on public.users;
--       drop function public.users_clear_contact_copies();
--       re-run `withdraw_interest_form` from 20261125005308_chapter_interest_forms.sql
--       and `users_drop_school_rows` from 20261124223705_school_layer_affiliations_and_pnms.sql;
--       drop function public.delete_recruitment_information(uuid[], text, uuid);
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
     set connected_discord_username = null,
         connected_discord_user_id = null
   where connected_by = new.id
     and (connected_discord_username is not null or connected_discord_user_id is not null);
  return null;
end;
$$;

comment on function public.users_clear_contact_copies() is
  'Clears a deleted person''s address from invites and their name and number from a Discord connection. See 20261223011019_clear_contact_copies_on_account_deletion.sql.';

revoke execute on function public.users_clear_contact_copies()
  from public, anon, authenticated;

drop trigger if exists users_clear_contact_copies on public.users;
create trigger users_clear_contact_copies
  after update on public.users
  for each row
  when (new.deleted_at is not null)
  execute function public.users_clear_contact_copies();

create or replace function public.delete_recruitment_information(
  p_pnm_ids uuid[],
  p_email   text,
  p_user_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_records uuid[];
  v_candidates uuid[];
begin
  -- The person's records, and every record merged into one of them.
  with recursive family as (
    select id from public.pnms where id = any (p_pnm_ids)
    union
    select p.id from public.pnms p join family f on p.merged_into_id = f.id
  )
  select coalesce(array_agg(id), '{}') into v_records from family;

  select coalesce(array_agg(distinct x.id), '{}') into v_candidates from (
    select candidate_id as id from public.interest_form_submissions
     where candidate_id is not null
       and (pnm_id = any (v_records) or (pnm_id is null and email = p_email))
    union
    select id from public.rush_candidates where pnm_id = any (v_records)
    union
    select id from public.rush_candidates where user_id = p_user_id and origin = 'pnm'
  ) x;

  delete from public.interest_form_submissions where pnm_id is null and email = p_email;
  -- Takes the forms, interests and registrations with it.
  delete from public.pnms where id = any (v_records);

  -- Into each chapter's first Closed stage (the default's key is `closed`).
  update public.rush_candidates rc
     set display_name = case when rc.origin = 'pnm' then 'Withdrawn prospect' else rc.display_name end,
         stage = coalesce(
           (select st.key from public.rush_stages st
             where st.chapter_id = rc.chapter_id and st.category = 'closed'
             order by st.position limit 1),
           'closed'),
         closed_reason = 'deleted_info'
   where rc.id = any (v_candidates);

  return cardinality(v_candidates);
end;
$$;

comment on function public.delete_recruitment_information(uuid[], text, uuid) is
  'Deletes a person''s recruitment records and form answers, and closes each chapter''s card without a name they gave. Returns how many cards. ifc-recruitment.md, "Delete my recruitment information".';

revoke all on function public.delete_recruitment_information(uuid[], text, uuid)
  from public, anon, authenticated;

create or replace function public.withdraw_interest_form(
  p_token_hash text,
  p_scope      text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.interest_form_submissions;
  v_pnm uuid;
  v_candidates uuid[];
begin
  if p_scope not in ('chapter', 'everywhere') then
    return jsonb_build_object('ok', false, 'reason', 'bad_scope');
  end if;
  select * into v_sub
    from public.interest_form_submissions
   where withdraw_token_hash = p_token_hash and withdraw_expires_at > now()
   for update;
  if v_sub.id is null then
    return jsonb_build_object('ok', false, 'reason', 'bad_token');
  end if;
  v_pnm := public.pnm_survivor(v_sub.pnm_id);

  if p_scope = 'everywhere' then
    return jsonb_build_object(
      'ok', true,
      'candidates', public.delete_recruitment_information(array[v_pnm], v_sub.email)
    );
  end if;

  select array_agg(distinct x.id) into v_candidates from (
    select candidate_id as id from public.interest_form_submissions
     where chapter_id = v_sub.chapter_id and email = v_sub.email and candidate_id is not null
    union
    select id from public.rush_candidates
     where chapter_id = v_sub.chapter_id and v_pnm is not null and pnm_id = v_pnm
  ) x;
  if v_pnm is not null then
    update public.pnm_interests set withdrawn_at = now()
     where pnm_id = v_pnm and chapter_id = v_sub.chapter_id and withdrawn_at is null;
  end if;
  delete from public.interest_form_submissions
   where chapter_id = v_sub.chapter_id and email = v_sub.email;

  -- Into the chapter's first Closed stage (the default's key is `closed`).
  update public.rush_candidates rc
     set stage = coalesce(
           (select st.key from public.rush_stages st
             where st.chapter_id = rc.chapter_id and st.category = 'closed'
             order by st.position limit 1),
           'closed'),
         closed_reason = 'withdrew'
   where rc.id = any(coalesce(v_candidates, '{}'));

  return jsonb_build_object(
    'ok', true,
    'candidates', coalesce(array_length(v_candidates, 1), 0)
  );
end;
$$;

-- Fires on the update that sets `deleted_at`, where `old.email` is still the
-- address before the scrub.
create or replace function public.users_drop_school_rows()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.school_members where user_id = new.id;
  delete from public.school_email_verifications where user_id = new.id;
  perform public.delete_recruitment_information(
    array(select id from public.pnms where user_id = new.id),
    lower(btrim(old.email)),
    new.id
  );
  return null;
end;
$$;
