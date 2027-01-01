-- The withdraw link deletes everything it says it does (#9492).
--
-- 1. "Delete my information everywhere" goes back to the rule deleting an
--    account uses, `delete_recruitment_information`. 20261223011019 gave both
--    doors that one rule (#8769); 20261223045600 was written beside it from
--    the version before and put the withdraw link's own copy back, and
--    20261224180051 carried the copy on. The copy misses a card tied to a
--    record merged into the person's, which kept their name and stayed open.
-- 2. Both doors now also find the records under the person's own address: one
--    address has a record at each school that shares its domain, and none
--    behind a link from a chapter with no school. The withdraw link goes on to
--    the record a council merged one into, as it did. Deleting an account
--    doesn't: a merge made by mistake would take somebody else's record.
-- 3. Withdrawing from a chapter or a council deletes the answers sent from a
--    merged record's address there, whose card it already closed.
--
-- `delete_recruitment_information` is from 20261223011019, the other two from
-- 20261224180051.
--
-- Promotion: any order against the API: the signatures and the answers are the
-- same. Writes no rows. A card left behind before this is not found again: the
-- record that tied it to the person is gone.
-- Rollback: a forward migration that re-runs the three functions from the
-- migrations named above, which brings the gaps back.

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
  -- The person's records, the ones under their address at any school, and
  -- every record merged into one of them.
  with recursive family as (
    select id from public.pnms where id = any (p_pnm_ids)
    union
    select id from public.pnms where school_email = p_email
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

create or replace function public.interest_form_leave_chapter(
  p_chapter_id  uuid,
  p_email       text,
  p_pnm_id      uuid,
  p_keep_joined boolean
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_candidates uuid[];
  v_moved integer;
begin
  -- What an invite still holds for the chapter goes too, or joining the council
  -- would bring them back. The invite is held first, as joining holds it.
  perform 1
    from public.council_chapter_invites i
    join public.chapters c on c.directory_id = i.directory_id
   where c.id = p_chapter_id
   order by i.id
     for share of i;

  -- A merge can leave the other record's candidate beside this one's.
  select array_agg(held.id) into v_candidates from (
    select rc.id from public.rush_candidates rc
     where rc.chapter_id = p_chapter_id
       and (rc.pnm_id in (select id from public.pnms
                           where id = p_pnm_id or merged_into_id = p_pnm_id)
            or rc.id in (select s.candidate_id from public.interest_form_submissions s
                          where s.chapter_id = p_chapter_id and s.email = p_email))
     order by rc.id
     for update
  ) held;
  if p_keep_joined and public.pnm_chapter_bid(p_pnm_id, p_chapter_id) = 'accepted' then
    return 0;
  end if;
  delete from public.council_invite_picks p
   using public.council_chapter_invites i, public.chapters c
   where i.id = p.invite_id and c.directory_id = i.directory_id
     and c.id = p_chapter_id and p.pnm_id = p_pnm_id;
  update public.rush_candidates rc
     set stage = coalesce(
           (select st.key from public.rush_stages st
             where st.chapter_id = rc.chapter_id and st.category = 'closed'
             order by st.position limit 1),
           'closed'),
         closed_reason = 'withdrew'
   where rc.id = any(coalesce(v_candidates, '{}'))
     and rc.closed_reason is null
     and not exists (select 1 from public.rush_stages st
                      where st.chapter_id = rc.chapter_id and st.key = rc.stage
                        and st.category = 'closed');
  get diagnostics v_moved = row_count;
  update public.pnm_interests set withdrawn_at = now()
   where pnm_id = p_pnm_id and chapter_id = p_chapter_id and withdrawn_at is null;
  delete from public.interest_form_submissions
   where chapter_id = p_chapter_id
     and (email = p_email
          or pnm_id in (select id from public.pnms
                         where id = p_pnm_id or merged_into_id = p_pnm_id));
  return v_moved;
end;
$$;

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
  v_kind text;
  v_pnm uuid;
  v_chapter_id uuid;
  v_moved integer := 0;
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
  select kind into v_kind from public.chapters where id = v_sub.chapter_id;

  if p_scope = 'chapter' and v_kind = 'council' then
    -- Held as a submission holds them: a chapter joining meanwhile would give
    -- itself the person as they leave.
    perform 1 from public.council_chapter_invites
      where council_id = v_sub.chapter_id
      order by id
      for share;
    for v_chapter_id in
      select i.chapter_id
        from public.pnm_interests i
        join public.pnm_council_registrations r on r.id = i.registration_id
       where i.pnm_id = v_pnm and r.council_id = v_sub.chapter_id
         and i.withdrawn_at is null
       order by i.chapter_id
    loop
      v_moved := v_moved
        + public.interest_form_leave_chapter(v_chapter_id, v_sub.email, v_pnm, true);
    end loop;
    delete from public.council_invite_picks p
     using public.council_chapter_invites i
     where i.id = p.invite_id and i.council_id = v_sub.chapter_id and p.pnm_id = v_pnm;
    update public.pnm_council_registrations set status = 'withdrawn'
     where pnm_id = v_pnm and council_id = v_sub.chapter_id;
    delete from public.interest_form_submissions
     where chapter_id = v_sub.chapter_id
       and (email = v_sub.email
            or pnm_id in (select id from public.pnms
                           where id = v_pnm or merged_into_id = v_pnm));
    return jsonb_build_object('ok', true, 'candidates', v_moved);
  elsif p_scope = 'chapter' then
    return jsonb_build_object(
      'ok', true,
      'candidates',
      public.interest_form_leave_chapter(v_sub.chapter_id, v_sub.email, v_pnm, false));
  end if;

  return jsonb_build_object(
    'ok', true,
    'candidates', public.delete_recruitment_information(
      array(select public.pnm_survivor(id) from public.pnms
             where school_email = v_sub.email) || v_pnm,
      v_sub.email)
  );
end;
$$;
