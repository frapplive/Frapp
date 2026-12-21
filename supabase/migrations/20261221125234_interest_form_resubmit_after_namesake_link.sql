-- Interest form: a re-submission after a namesake link (#8496, from #5985).
-- `link_interest_form_namesake` (20261221091358) gives a hand-added
-- prospect the PNM and points the address's submissions at it; this
-- function predates that. Re-created from the 20261125005308 body with
-- these changes:
--
-- * A repeat submission no longer renames a hand-added (`origin = 'manual'`)
--   prospect, which kept the submitted name and could fail the whole
--   submission on `rush_candidates_chapter_manual_name_key`.
-- * At a chapter with no school, the earlier submission's prospect is found
--   whatever its origin (a hand-added one is reachable only through a link),
--   so the re-submission updates it rather than making a new form prospect.
-- * Each lookup (by `pnm_id`, and by the address's earlier submission) reads
--   once more when the first read comes back empty: a lock wait on a form
--   row a concurrent link deleted would otherwise end in a new prospect
--   (at a school, one that breaks the (chapter, pnm) unique index).
-- * A hand-added namesake is offered only while unlinked: no PNM, and no
--   submission pointing at it (a link at a chapter with no school carries
--   no PNM).
-- * It answers the prospect's own name, so the push names the card it
--   opens.
--
-- Promotion: replaces one function; apply with or before the API, which
-- calls it unchanged. Writes no data. Check: a repeat submission from a
-- linked PNM leaves the hand-added name in place.
-- Rollback: a forward migration that re-creates the 20261125005308 body of
-- submit_interest_form.

create or replace function public.submit_interest_form(
  p_form_id         uuid,
  p_verification_id uuid,
  p_proof_hash      text,
  p_first_name      text,
  p_last_name       text,
  p_preferred_name  text,
  p_class_year      smallint,
  p_phone           text,
  p_answers         jsonb,
  p_referrer_text   text,
  p_source_label    text,
  p_consent_version text,
  p_consent_boxes   text[],
  p_withdraw_token_hash   text,
  p_withdraw_ttl_seconds  integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ver public.interest_form_verifications;
  v_form public.chapter_interest_forms;
  v_email text;
  v_school_id uuid;
  v_pnm_id uuid;
  v_result jsonb;
  v_target record;
  v_council_id uuid;
  v_pushed boolean := false;
  v_label text;
  v_candidate_id uuid;
  v_candidate_created boolean := false;
  v_stage text;
  v_name text;
  v_link_id uuid;
  v_referrer_id uuid;
  v_submission_id uuid;
begin
  select * into v_ver
    from public.interest_form_verifications
   where id = p_verification_id and form_id = p_form_id
   for update;
  if v_ver.id is null or v_ver.outcome is distinct from 'verified'
     or v_ver.proof_hash is distinct from p_proof_hash
     or v_ver.proof_expires_at is null or v_ver.proof_expires_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'bad_proof');
  end if;
  v_email := lower(btrim(v_ver.email));

  select * into v_form from public.chapter_interest_forms where id = p_form_id for share;
  if v_form.id is null or v_form.replaced_at is not null or not v_form.is_open
     or not public.interest_form_chapter_ok(v_form.chapter_id) then
    return jsonb_build_object('ok', false, 'reason', 'form_closed');
  end if;

  -- A label the form no longer has is recorded as none, not refused: the
  -- QR code was printed, and the person is still interested.
  select l.label into v_label
    from public.chapter_interest_form_labels l
   where l.form_id = p_form_id and l.label = lower(btrim(p_source_label));

  v_name := coalesce(nullif(btrim(p_preferred_name), ''), btrim(p_first_name))
            || ' ' || btrim(p_last_name);

  v_school_id := public.interest_form_school_for(v_form.chapter_id, v_email);
  if v_school_id is null and public.interest_form_has_school(v_form.chapter_id) then
    return jsonb_build_object('ok', false, 'reason', 'wrong_domain');
  end if;

  if v_school_id is not null then
    v_result := public.upsert_verified_pnm(
      v_school_id, v_email, p_first_name, p_last_name, p_preferred_name,
      p_class_year, p_phone, null, 'interest_form', null
    );
    if not (v_result ->> 'ok')::boolean then
      return v_result;
    end if;
    v_pnm_id := (v_result ->> 'pnm_id')::uuid;

    select * into v_target from public.interest_form_push_target(v_form.chapter_id, v_school_id);
    if v_target.council_id is not null then
      v_result := public.record_pnm_interest(
        v_pnm_id, v_form.chapter_id, 'interest_form', v_label, v_target.council_id, v_target.term
      );
      v_pushed := (v_result ->> 'ok')::boolean;
      if v_pushed then
        v_council_id := v_target.council_id;
      end if;
    end if;
    if not v_pushed then
      v_result := public.record_pnm_interest(
        v_pnm_id, v_form.chapter_id, 'interest_form', v_label, null, null
      );
      if not (v_result ->> 'ok')::boolean then
        return v_result;
      end if;
    end if;
    v_pnm_id := (v_result ->> 'pnm_id')::uuid;
    update public.pnm_interests
       set source_label = coalesce(v_label, source_label)
     where id = (v_result ->> 'interest_id')::uuid;

    select id into v_candidate_id
      from public.rush_candidates
     where chapter_id = v_form.chapter_id and pnm_id = v_pnm_id
     for update;
    -- Read once more: a lock wait above can end on a form row a namesake
    -- link deleted, and this statement's fresh snapshot sees the hand-added
    -- row that took the PNM (#8496).
    if v_candidate_id is null then
      select id into v_candidate_id
        from public.rush_candidates
       where chapter_id = v_form.chapter_id and pnm_id = v_pnm_id
       for update;
    end if;
  end if;

  -- This address's earlier form candidate at the chapter: before the
  -- chapter joined a school, or a school record since deleted.
  if v_candidate_id is null then
    select rc.id into v_candidate_id
      from public.interest_form_submissions s
      join public.rush_candidates rc on rc.id = s.candidate_id
     where s.chapter_id = v_form.chapter_id
       and s.email = v_email
       -- A hand-added row only when a namesake link pointed this address's
       -- submissions at it (#8496); never matched by email otherwise.
       and rc.pnm_id is null
     order by s.created_at desc
     limit 1
     for update of rc;
    -- Once more, as for the PNM above: a lock wait can end on a form row a
    -- concurrent link deleted after moving these submissions (#8496).
    if v_candidate_id is null then
      select rc.id into v_candidate_id
        from public.interest_form_submissions s
        join public.rush_candidates rc on rc.id = s.candidate_id
       where s.chapter_id = v_form.chapter_id
         and s.email = v_email
         and rc.pnm_id is null
       order by s.created_at desc
       limit 1
       for update of rc;
    end if;
  end if;

  if v_candidate_id is null then
    select key into v_stage
      from public.rush_stages
     where chapter_id = v_form.chapter_id and category = 'new' and not hidden
     order by position
     limit 1;
    insert into public.rush_candidates (chapter_id, display_name, stage, origin, pnm_id, created_by)
    values (v_form.chapter_id, left(v_name, 200), coalesce(v_stage, 'new'), 'pnm', v_pnm_id, null)
    returning id into v_candidate_id;
    v_candidate_created := true;

    -- A hand-added candidate with the name: the chapter confirms a link
    -- (rush:add); it never links on its own.
    -- Only one still unlinked: no PNM, and no submission pointing at it
    -- (a link at a chapter with no school carries no PNM, #8496).
    select rc.id into v_link_id
      from public.rush_candidates rc
     where rc.chapter_id = v_form.chapter_id and rc.origin = 'manual'
       and rc.pnm_id is null
       and rc.name_key = lower(trim(left(v_name, 200)))
       and not exists (
         select 1 from public.interest_form_submissions s where s.candidate_id = rc.id
       )
     limit 1;
  else
    -- A hand-added row keeps the name a member typed (#8496).
    update public.rush_candidates
       set display_name = case when origin = 'pnm'
                               then left(v_name, 200) else display_name end,
           pnm_id = coalesce(pnm_id, v_pnm_id)
     where id = v_candidate_id;
  end if;

  -- The member the referrer text names, when exactly one does.
  if nullif(btrim(p_referrer_text), '') is not null then
    select min(m.user_id::text)::uuid into v_referrer_id
      from public.members m
      join public.users u on u.id = m.user_id
     where m.chapter_id = v_form.chapter_id
       and lower(btrim(u.display_name)) = lower(btrim(p_referrer_text))
    having count(*) = 1;
  end if;

  update public.interest_form_verifications
     set outcome = 'used', proof_hash = null
   where id = v_ver.id;

  insert into public.interest_form_submissions (
    form_id, chapter_id, pnm_id, candidate_id, email, first_name, last_name,
    preferred_name, class_year, phone, answers, questions, referrer_text, referrer_user_id,
    link_candidate_id, source_label, consent_version, consent_boxes,
    withdraw_token_hash, withdraw_expires_at
  ) values (
    p_form_id, v_form.chapter_id, v_pnm_id, v_candidate_id, v_email, btrim(p_first_name),
    btrim(p_last_name), nullif(btrim(p_preferred_name), ''), p_class_year,
    nullif(btrim(p_phone), ''), coalesce(p_answers, '{}'::jsonb), v_form.questions,
    nullif(btrim(p_referrer_text), ''), v_referrer_id, v_link_id, v_label,
    p_consent_version, p_consent_boxes,
    p_withdraw_token_hash, now() + make_interval(secs => p_withdraw_ttl_seconds)
  )
  returning id into v_submission_id;

  return jsonb_build_object(
    'ok', true,
    'submission_id', v_submission_id,
    'chapter_id', v_form.chapter_id,
    'pnm_id', v_pnm_id,
    'candidate_id', v_candidate_id,
    'candidate_created', v_candidate_created,
    'pushed_up', v_pushed,
    'council_id', v_council_id,
    'email', v_email,
    -- The prospect's own name, which a hand-added one keeps (#8496).
    'display_name', (select display_name from public.rush_candidates where id = v_candidate_id)
  );
end;
$$;

revoke all on function public.submit_interest_form(
  uuid, uuid, text, text, text, text, smallint, text, jsonb, text, text, text, text[], text, integer
) from public, anon, authenticated;
grant execute on function public.submit_interest_form(
  uuid, uuid, text, text, text, text, smallint, text, jsonb, text, text, text, text[], text, integer
) to service_role;
