-- "Delete my information everywhere" on the withdraw link goes back to the rule
-- deleting an account uses, `delete_recruitment_information` (#9492).
--
-- 20261223011019 gave both doors that one rule (#8769). 20261223045600 was
-- written beside it from the version before, and put the withdraw link's own
-- copy back; 20261224180051 carried the copy on. The copy misses a card tied to
-- a record merged into the person's, which kept their name and stayed open.
-- From the version in 20261224180051; only the "everywhere" half changes.
--
-- Promotion: any order against the API: the signature and the answer are the
-- same. Writes no rows. A card left behind before this is not found again: the
-- record that tied it to the person is gone.
-- Rollback: a forward migration that re-runs `withdraw_interest_form` from
-- 20261224180051_council_chapter_invites.sql, which brings the gap back.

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
     where chapter_id = v_sub.chapter_id and email = v_sub.email;
    return jsonb_build_object('ok', true, 'candidates', v_moved);
  elsif p_scope = 'chapter' then
    return jsonb_build_object(
      'ok', true,
      'candidates',
      public.interest_form_leave_chapter(v_sub.chapter_id, v_sub.email, v_pnm, false));
  end if;

  return jsonb_build_object(
    'ok', true,
    'candidates', public.delete_recruitment_information(array[v_pnm], v_sub.email)
  );
end;
$$;
