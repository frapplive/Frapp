-- The council's master list: which form each candidate filled out, which
-- chapters they picked, and who joined where (#8788,
-- `spec/behavior/ifc-recruitment.md` § The council master list). Paul,
-- 2026-12-22: the council sees every candidate with every chapter from the
-- first day, in place of counts only until the season closes.
--
-- What it changes:
-- * `pnm_interests` gains `own_form_at` (when they filled out that chapter's
--   own form) and `bid_state`, sent up from the chapter's candidate by a
--   trigger. The council's reads never touch `rush_candidates`.
-- * `pnm_council_registrations` gains `form_at` and `form_label`: when they
--   filled out the council's own form, and its code.
-- * `council_master_list` answers the whole page in one trip and logs one
--   read per person before it answers.
-- * `advance_recruitment_seasons` opens and closes seasons on their dates.
-- * Only a sign-up whose words said the council sees the chapters goes up
--   (`interest_form_names_chapters`): on submit, on a later push-up, and one
--   already sent up under the older words is taken back to its chapter.
-- * A season past its end takes no more sign-ups, even before the hourly job
--   closes it (`interest_form_push_target`).
-- * `council:recruitment_view` moves off the Executive board tier onto the
--   President and VP Recruitment roles, in councils that exist too.
--
-- Promotion: apply before the API that calls these. Writes rows: it fills
-- `own_form_at` and `bid_state` from what is stored, takes back the older
-- sign-ups (their registration is marked withdrawn, never deleted, and comes
-- back when they sign up again), and moves the key above.
-- Check, both 0:
--   select count(*) from pnm_interests
--    where source = 'interest_form' and own_form_at is null;
--   select count(*) from role_tiers t join chapters c on c.id = t.chapter_id
--    where c.kind = 'council' and 'council:recruitment_view' = any(t.permissions);
-- A council made between this and the API's deploy has the older tier: run the
-- two updates in section 7 again if the second check isn't 0. A council that
-- renamed its President gives that role `council:recruitment_view` by hand.
-- Rollback: a forward migration that drops the triggers
-- rush_candidates_push_up_bid and rush_candidates_push_up_bid_gone with
-- their function, council_master_list(uuid, text, uuid) and
-- advance_recruitment_seasons(timestamptz), restores record_pnm_interest and
-- merge_pnms from 20261124223705, push_up_chapter_form_interests from
-- 20261221085559, interest_form_push_target from 20261125005308 and
-- submit_interest_form from 20261221125234, drops
-- pnm_chapter_bid(uuid, uuid) and interest_form_names_chapters(text), puts the key back on the tier, then drops the four columns.

-- 1. What a sign-up says -------------------------------------------------------

alter table public.pnm_interests
  add column if not exists own_form_at timestamptz,
  add column if not exists bid_state text not null default 'none'
    constraint pnm_interests_bid_state_check
    check (bid_state in ('none', 'extended', 'accepted', 'declined', 'expired', 'rescinded'));

comment on column public.pnm_interests.own_form_at is
  'When they first filled out this chapter''s own form. Null when the chapter was only picked on the council''s form.';
comment on column public.pnm_interests.bid_state is
  'The chapter''s bid to them, sent up from rush_candidates.bid_state by a trigger. A council sees counts per chapter, and by name only who accepted.';

alter table public.pnm_council_registrations
  add column if not exists form_at timestamptz,
  add column if not exists form_label text
    constraint pnm_council_registrations_form_label_len
    check (form_label is null or char_length(form_label) between 1 and 60);

comment on column public.pnm_council_registrations.form_at is
  'When they filled out the council''s own form. Null when they came in on a chapter''s.';

update public.pnm_interests
   set own_form_at = created_at
 where source = 'interest_form' and own_form_at is null;

-- 2. A chapter's bid, sent up --------------------------------------------------

-- A chapter's bid to one person: the furthest along of its candidates for
-- them. There are two after a council merges two records the chapter had both
-- of (`merge_pnms` leaves the second on the merged-away record).
create or replace function public.pnm_chapter_bid(p_pnm_id uuid, p_chapter_id uuid)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce((
    select rc.bid_state
      from public.rush_candidates rc
     where rc.chapter_id = p_chapter_id
       and rc.pnm_id in (select id from public.pnms
                          where id = p_pnm_id or merged_into_id = p_pnm_id)
     order by array_position(
       array['accepted', 'extended', 'declined', 'expired', 'rescinded', 'none'], rc.bid_state)
     limit 1), 'none');
$$;

revoke all on function public.pnm_chapter_bid(uuid, uuid) from public, anon, authenticated;

update public.pnm_interests i
   set bid_state = public.pnm_chapter_bid(i.pnm_id, i.chapter_id)
 where bid_state <> public.pnm_chapter_bid(i.pnm_id, i.chapter_id);

-- The bid's state and nothing else of the candidate's: no stage, note, tag,
-- rating or vote. A deleted or unlinked candidate takes back a bid that
-- wasn't accepted; someone who joined still joined.
create or replace function public.push_up_candidate_bid()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pnm uuid;
begin
  if tg_op <> 'INSERT' and old.pnm_id is not null
     and (tg_op = 'DELETE' or new.pnm_id is distinct from old.pnm_id) then
    v_pnm := public.pnm_survivor(old.pnm_id);
    update public.pnm_interests
       set bid_state = public.pnm_chapter_bid(v_pnm, old.chapter_id)
     where pnm_id = v_pnm and chapter_id = old.chapter_id and bid_state <> 'accepted';
  end if;
  if tg_op <> 'DELETE' and new.pnm_id is not null then
    v_pnm := public.pnm_survivor(new.pnm_id);
    update public.pnm_interests
       set bid_state = public.pnm_chapter_bid(v_pnm, new.chapter_id)
     where pnm_id = v_pnm and chapter_id = new.chapter_id;
  end if;
  return null;
end;
$$;

revoke all on function public.push_up_candidate_bid() from public, anon, authenticated;

drop trigger if exists rush_candidates_push_up_bid on public.rush_candidates;
create trigger rush_candidates_push_up_bid
  after insert or update of bid_state, pnm_id on public.rush_candidates
  for each row
  execute function public.push_up_candidate_bid();
drop trigger if exists rush_candidates_push_up_bid_gone on public.rush_candidates;
create trigger rush_candidates_push_up_bid_gone
  after delete on public.rush_candidates
  for each row when (old.pnm_id is not null)
  execute function public.push_up_candidate_bid();

-- 3. The form is recorded, and a merge keeps it --------------------------------

create or replace function public.record_pnm_interest(
  p_pnm_id       uuid,
  p_chapter_id   uuid,
  p_source       text,
  p_source_label text,
  p_council_id   uuid,
  p_term         text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pnm public.pnms;
  v_chapter public.chapters;
  v_council public.chapters;
  v_season public.council_recruitment_seasons;
  v_registration_id uuid;
  v_interest public.pnm_interests;
begin
  select * into v_pnm from public.pnms where id = public.pnm_survivor(p_pnm_id);
  if v_pnm.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_pnm.email_verified_at is null then
    return jsonb_build_object('ok', false, 'reason', 'unverified');
  end if;

  select * into v_chapter from public.chapters where id = p_chapter_id;
  if v_chapter.id is null or v_chapter.kind <> 'chapter' then
    return jsonb_build_object('ok', false, 'reason', 'wrong_kind');
  end if;
  if v_chapter.org_archetype = 'nphc' then
    return jsonb_build_object('ok', false, 'reason', 'chapter_refuses');
  end if;
  if not exists (
    select 1 from public.school_chapters
     where chapter_id = p_chapter_id and status = 'active' and school_id = v_pnm.school_id
  ) then
    return jsonb_build_object('ok', false, 'reason', 'not_at_school');
  end if;

  if p_council_id is not null then
    select * into v_council from public.chapters where id = p_council_id;
    if v_council.id is null or v_council.kind <> 'council'
       or v_council.council_school_id <> v_pnm.school_id then
      return jsonb_build_object('ok', false, 'reason', 'wrong_kind');
    end if;
    if v_council.recruitment_model = 'none' then
      return jsonb_build_object('ok', false, 'reason', 'council_model_none');
    end if;
    if not exists (
      select 1 from public.council_chapters
       where council_id = p_council_id and chapter_id = p_chapter_id and status = 'accepted'
    ) then
      return jsonb_build_object('ok', false, 'reason', 'not_affiliated');
    end if;
    select * into v_season
      from public.council_recruitment_seasons
     where council_id = p_council_id and term = p_term;
    if v_season.council_id is null or v_season.status <> 'open' or v_season.closes_at <= now() then
      return jsonb_build_object('ok', false, 'reason', 'season_closed');
    end if;
    insert into public.pnm_council_registrations (pnm_id, council_id, term)
    values (v_pnm.id, p_council_id, p_term)
    on conflict (pnm_id, council_id, term) do update
      set status = case when pnm_council_registrations.status = 'withdrawn'
                        then 'registered' else pnm_council_registrations.status end
    returning id into v_registration_id;
  end if;

  insert into public.pnm_interests
    (pnm_id, chapter_id, registration_id, source, source_label, own_form_at)
  values (v_pnm.id, p_chapter_id, v_registration_id, p_source, nullif(btrim(p_source_label), ''),
          case when p_source = 'interest_form' then now() end)
  on conflict (pnm_id, chapter_id) do update
    set withdrawn_at = null,
        -- The first time they filled out this chapter's own form, and its code.
        own_form_at = coalesce(pnm_interests.own_form_at, excluded.own_form_at),
        source_label = coalesce(pnm_interests.source_label, excluded.source_label),
        registration_id = coalesce(excluded.registration_id, pnm_interests.registration_id)
  returning * into v_interest;

  update public.pnms set updated_at = now() where id = v_pnm.id;

  return jsonb_build_object(
    'ok', true,
    'pnm_id', v_pnm.id,
    'interest_id', v_interest.id,
    'registration_id', v_registration_id
  );
end;
$$;

revoke all on function public.record_pnm_interest(uuid, uuid, text, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.record_pnm_interest(uuid, uuid, text, text, uuid, text) to service_role;

create or replace function public.merge_pnms(
  p_council_id uuid,
  p_survivor   uuid,
  p_loser      uuid,
  p_actor      uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_council public.chapters;
  v_survivor public.pnms;
  v_loser public.pnms;
  v_conflicts int;
begin
  if p_survivor = p_loser then
    return jsonb_build_object('ok', false, 'reason', 'same_record');
  end if;

  select * into v_council from public.chapters where id = p_council_id;
  if v_council.id is null or v_council.kind <> 'council' then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- Both rows, locked in id order so two merges can't deadlock.
  perform 1 from public.pnms where id in (p_survivor, p_loser) order by id for update;
  select * into v_survivor from public.pnms where id = p_survivor;
  select * into v_loser from public.pnms where id = p_loser;

  if v_survivor.id is null or v_loser.id is null
     or v_survivor.school_id <> v_council.council_school_id
     or v_loser.school_id <> v_council.council_school_id then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_survivor.merged_into_id is not null or v_loser.merged_into_id is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_merged');
  end if;
  if not exists (select 1 from public.pnm_council_registrations
                     where pnm_id = p_survivor and council_id = p_council_id)
     or not exists (select 1 from public.pnm_council_registrations
                     where pnm_id = p_loser and council_id = p_council_id) then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_survivor.user_id is not null and v_loser.user_id is not null
     and v_survivor.user_id <> v_loser.user_id then
    return jsonb_build_object('ok', false, 'reason', 'two_accounts');
  end if;

  insert into public.pnm_merges (council_id, survivor_id, loser_id, actor_user_id, survivor_before, loser_before)
  values (p_council_id, p_survivor, p_loser, p_actor, to_jsonb(v_survivor), to_jsonb(v_loser));

  -- 1. Registrations and interests. Where both hold one, the survivor's
  --    takes the live state before the loser's goes.
  update public.pnm_council_registrations s
     set status = 'registered'
    from public.pnm_council_registrations l
   where s.pnm_id = p_survivor and l.pnm_id = p_loser
     and s.council_id = l.council_id and s.term = l.term
     and s.status = 'withdrawn' and l.status <> 'withdrawn';
  update public.pnm_interests s
     set withdrawn_at = null
    from public.pnm_interests l
   where s.pnm_id = p_survivor and l.pnm_id = p_loser
     and s.chapter_id = l.chapter_id
     and s.withdrawn_at is not null and l.withdrawn_at is null;
  -- What each side's forms and bids said is kept where both hold a row.
  update public.pnm_council_registrations s
     set form_at    = least(s.form_at, l.form_at),
         form_label = case when l.form_at < s.form_at or s.form_at is null
                           then l.form_label else s.form_label end,
         created_at = least(s.created_at, l.created_at)
    from public.pnm_council_registrations l
   where s.pnm_id = p_survivor and l.pnm_id = p_loser
     and s.council_id = l.council_id and s.term = l.term;
  update public.pnm_interests s
     set own_form_at  = least(s.own_form_at, l.own_form_at),
         source_label = coalesce(s.source_label, l.source_label),
         bid_state    = case when l.bid_state = 'accepted' then 'accepted' else s.bid_state end,
         registration_id = coalesce(s.registration_id, l.registration_id)
    from public.pnm_interests l
   where s.pnm_id = p_survivor and l.pnm_id = p_loser
     and s.chapter_id = l.chapter_id;
  -- A pick keeps the registration it went up with when the loser's goes.
  update public.pnm_interests i
     set registration_id = s.id
    from public.pnm_council_registrations l
    join public.pnm_council_registrations s
      on s.pnm_id = p_survivor and s.council_id = l.council_id and s.term = l.term
   where l.pnm_id = p_loser and i.registration_id = l.id;
  delete from public.pnm_council_registrations l
   using public.pnm_council_registrations s
   where l.pnm_id = p_loser and s.pnm_id = p_survivor
     and s.council_id = l.council_id and s.term = l.term;
  update public.pnm_council_registrations set pnm_id = p_survivor where pnm_id = p_loser;

  delete from public.pnm_interests l
   using public.pnm_interests s
   where l.pnm_id = p_loser and s.pnm_id = p_survivor and s.chapter_id = l.chapter_id;
  update public.pnm_interests set pnm_id = p_survivor where pnm_id = p_loser;

  -- 2. Chapter candidates.
  update public.rush_candidates rc
     set pnm_id = p_survivor
   where rc.pnm_id = p_loser
     and not exists (
       select 1 from public.rush_candidates o
        where o.chapter_id = rc.chapter_id and o.pnm_id = p_survivor
     );
  select count(*) into v_conflicts from public.rush_candidates where pnm_id = p_loser;

  -- 3. The survivor keeps the earlier start and fills its gaps; the loser,
  --    and anything merged into it before, points at the survivor.
  update public.pnms
     set created_at        = least(v_survivor.created_at, v_loser.created_at),
         user_id           = coalesce(v_survivor.user_id, v_loser.user_id),
         preferred_name    = coalesce(v_survivor.preferred_name, v_loser.preferred_name),
         class_year        = coalesce(v_survivor.class_year, v_loser.class_year),
         phone             = coalesce(v_survivor.phone, v_loser.phone),
         phone_shared      = case when v_survivor.phone is null
                                  then v_loser.phone_shared else v_survivor.phone_shared end,
         updated_at        = now()
   where id = p_survivor;
  update public.pnms set merged_into_id = p_survivor where merged_into_id = p_loser;
  update public.pnms set merged_into_id = p_survivor, user_id = null, updated_at = now()
   where id = p_loser;

  -- Now that both records read as one person: their bid at each chapter.
  update public.pnm_interests
     set bid_state = public.pnm_chapter_bid(pnm_id, chapter_id)
   where pnm_id = p_survivor and bid_state <> 'accepted';

  return jsonb_build_object('ok', true, 'survivor_id', p_survivor, 'candidate_conflicts', v_conflicts);
end;
$$;

revoke all on function public.merge_pnms(uuid, uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.merge_pnms(uuid, uuid, uuid, uuid) to service_role;

-- 4. Only a sign-up whose words said so goes up -------------------------------

-- Whether a consent text says the council sees which chapters they picked.
-- The versions are dates (`INTEREST_FORM_CONSENT_VERSION` in
-- packages/validation/src/interest-form.ts).
create or replace function public.interest_form_names_chapters(p_consent_version text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$ select p_consent_version >= '2026-12-22' $$;

revoke all on function public.interest_form_names_chapters(text) from public, anon, authenticated;

-- As in 20261125005308, and only a season that hasn't passed its end.
create or replace function public.interest_form_push_target(p_chapter_id uuid, p_school_id uuid)
returns table (council_id uuid, term text)
language sql
stable
set search_path = public, pg_temp
as $$
  select c.id, s.term
    from public.council_chapters cc
    join public.chapters c on c.id = cc.council_id
    join public.council_recruitment_seasons s
      on s.council_id = c.id and s.status = 'open' and s.closes_at > now()
   where cc.chapter_id = p_chapter_id
     and cc.status = 'accepted'
     and c.kind = 'council'
     and c.council_school_id = p_school_id
     and c.council_verified_at is not null
     and c.recruitment_model is distinct from 'none'
   order by s.opens_at desc
   limit 1;
$$;

revoke all on function public.interest_form_push_target(uuid, uuid) from public, anon, authenticated;

-- As in 20261221125234, except which sign-ups go to the council.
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

    -- To the council only under words that say it sees the chapters.
    select * into v_target
      from public.interest_form_push_target(v_form.chapter_id, v_school_id)
     where public.interest_form_names_chapters(p_consent_version);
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


create or replace function public.push_up_chapter_form_interests(
  p_chapter_id uuid,
  p_owe_email boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_school record;
  v_target record;
  v_interest record;
  v_result jsonb;
  v_pushed jsonb := '[]'::jsonb;
  v_council uuid;
  v_listed boolean;
begin
  for v_school in
    select sc.school_id from public.school_chapters sc
     where sc.chapter_id = p_chapter_id and sc.status = 'active'
  loop
    select * into v_target from public.interest_form_push_target(p_chapter_id, v_school.school_id);
    continue when v_target.council_id is null;
    v_council := v_target.council_id;
    for v_interest in
      select i.id, i.pnm_id, p.school_email, p.first_name
        from public.pnm_interests i
        join public.pnms p on p.id = i.pnm_id
       where i.chapter_id = p_chapter_id
         and i.source = 'interest_form'
         and i.withdrawn_at is null
         and i.registration_id is null
         -- Only someone who read the words that say the council sees which
         -- chapters they picked. An older sign-up stays the chapter's until
         -- they sign up again.
         and exists (
           select 1 from public.interest_form_submissions s
            where s.chapter_id = i.chapter_id
              -- A merge leaves a submission on the record it came in on.
              and s.pnm_id in (select id from public.pnms
                                where id = i.pnm_id or merged_into_id = i.pnm_id)
              and public.interest_form_names_chapters(s.consent_version)
         )
         and p.merged_into_id is null
         and p.school_id = v_school.school_id
       -- One replica sends each sign-up up, and one email goes out.
       for update of i
    loop
      select exists (
        select 1 from public.pnm_council_registrations r
         where r.pnm_id = v_interest.pnm_id and r.council_id = v_target.council_id
           and r.term = v_target.term and r.status <> 'withdrawn'
      ) into v_listed;
      v_result := public.record_pnm_interest(
        v_interest.pnm_id, p_chapter_id, 'interest_form', null, v_target.council_id, v_target.term
      );
      if (v_result ->> 'ok')::boolean and not v_listed then
        -- Owed until the API says it went; the API's own send is try one.
        if p_owe_email then
          update public.pnm_interests
             set push_up_email_due_at = now() + interval '30 minutes',
                 push_up_email_attempts = 1
           where id = v_interest.id;
        end if;
        v_pushed := v_pushed || jsonb_build_array(jsonb_build_object(
          'pnm_id', v_interest.pnm_id, 'email', v_interest.school_email,
          'first_name', v_interest.first_name
        ));
      end if;
    end loop;
  end loop;
  return jsonb_build_object('council_id', v_council, 'pushed', v_pushed);
end;
$$;

revoke all on function public.push_up_chapter_form_interests(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.push_up_chapter_form_interests(uuid, boolean) to service_role;

-- What already went up under the older words goes back to its chapter.
update public.pnm_interests i
   set registration_id = null
 where i.registration_id is not null and i.source = 'interest_form'
   and not exists (
     select 1 from public.interest_form_submissions s
      where s.chapter_id = i.chapter_id
        and s.pnm_id in (select id from public.pnms
                          where id = i.pnm_id or merged_into_id = i.pnm_id)
        and public.interest_form_names_chapters(s.consent_version)
   );
update public.pnm_council_registrations r
   set status = 'withdrawn'
 where r.status <> 'withdrawn' and r.form_at is null
   and not exists (select 1 from public.pnm_interests i where i.registration_id = r.id);

-- 5. The page, in one trip -----------------------------------------------------

-- The council's season (the one named, else the open one, else the next
-- planned, else the last closed), its other seasons, its accepted chapters
-- with their counts, and everyone on the list. One read is logged per person
-- in the same transaction, so no one is shown whose read wasn't recorded. A
-- phone number is never here, only whether there is one. Null for a tenant
-- that isn't a council, or a term it doesn't have.
create or replace function public.council_master_list(
  p_council_id    uuid,
  p_term          text,
  p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_council public.chapters;
  v_season public.council_recruitment_seasons;
  v_seasons jsonb;
  v_chapters jsonb;
  v_people jsonb;
begin
  select * into v_council from public.chapters where id = p_council_id;
  if v_council.id is null or v_council.kind <> 'council' then
    return null;
  end if;

  select * into v_season
    from public.council_recruitment_seasons s
   where s.council_id = p_council_id and (p_term is null or s.term = p_term)
   order by case s.status when 'open' then 0 when 'planned' then 1 else 2 end,
            case when s.status = 'planned' then s.opens_at end,
            s.opens_at desc
   limit 1;
  if p_term is not null and v_season.council_id is null then
    return null;
  end if;

  select coalesce(jsonb_agg(to_jsonb(s) order by s.opens_at desc), '[]'::jsonb)
    into v_seasons
    from public.council_recruitment_seasons s
   where s.council_id = p_council_id;

  if v_season.council_id is null then
    return jsonb_build_object(
      'season', null, 'seasons', v_seasons, 'chapters', '[]'::jsonb, 'people', '[]'::jsonb);
  end if;

  with members as (
    select c.id, c.name, c.branding
      from public.council_chapters cc
      join public.chapters c on c.id = cc.chapter_id
     where cc.council_id = p_council_id and cc.status = 'accepted'
  ), people as (
    select p.id, p.first_name, p.last_name, p.preferred_name, p.school_email,
           p.class_year, p.phone is not null as has_phone,
           p.email_verified_at is not null as email_verified,
           r.created_at as registered_at, r.form_at, r.form_label
      from public.pnm_council_registrations r
      join public.pnms p on p.id = r.pnm_id
     where r.council_id = p_council_id and r.term = v_season.term
       and r.status <> 'withdrawn'
       -- Nobody until Frapp approves the council.
       and v_council.council_verified_at is not null
       and p.merged_into_id is null
       and p.school_id = v_council.council_school_id
  ), picks as (
    -- Sent up to this council, for this season or a later one (signing up
    -- again moves a pick's registration on), and made by this one's close.
    -- One without a registration is still the chapter's own.
    select i.pnm_id, i.chapter_id, i.own_form_at, i.source_label, i.bid_state,
           members.name as chapter_name
      from public.pnm_interests i
      join people on people.id = i.pnm_id
      join members on members.id = i.chapter_id
      join public.pnm_council_registrations sent
        on sent.id = i.registration_id and sent.council_id = p_council_id
      join public.council_recruitment_seasons sent_for
        on sent_for.council_id = sent.council_id and sent_for.term = sent.term
       and sent_for.closes_at >= v_season.closes_at
     where i.withdrawn_at is null and i.created_at <= v_season.closes_at
  ), by_person as (
    select pnm_id,
           jsonb_agg(jsonb_build_object(
             'chapter_id', chapter_id, 'form_at', own_form_at,
             'label', source_label, 'joined', bid_state = 'accepted')
             order by chapter_name, chapter_id) as picks
      from picks group by pnm_id
  ), logged as (
    insert into public.council_pnm_access_log (council_id, actor_user_id, pnm_id, fields)
    select p_council_id, p_actor_user_id, id,
           array['name', 'school_email', 'class_year', 'chapters']
      from people
  )
  select
    (select coalesce(jsonb_agg(jsonb_build_object(
              'id', m.id, 'name', m.name, 'branding', m.branding,
              'interested', coalesce(n.interested, 0),
              'bids', coalesce(n.bids, 0),
              'bids_out', coalesce(n.bids_out, 0),
              'joined', coalesce(n.joined, 0))), '[]'::jsonb)
       from members m
       left join (
         select chapter_id, count(*) as interested,
                count(*) filter (where bid_state <> 'none') as bids,
                count(*) filter (where bid_state = 'extended') as bids_out,
                count(*) filter (where bid_state = 'accepted') as joined
           from picks group by chapter_id
       ) n on n.chapter_id = m.id),
    (select coalesce(jsonb_agg(
              to_jsonb(people) || jsonb_build_object('picks', coalesce(b.picks, '[]'::jsonb))
              order by people.registered_at desc, people.id), '[]'::jsonb)
       from people left join by_person b on b.pnm_id = people.id)
    into v_chapters, v_people;

  return jsonb_build_object('season', to_jsonb(v_season), 'seasons', v_seasons,
                            'chapters', v_chapters, 'people', v_people);
end;
$$;

revoke all on function public.council_master_list(uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.council_master_list(uuid, text, uuid) to service_role;

-- 6. Seasons keep their dates --------------------------------------------------

-- Opens each season whose day has come and closes each whose end has passed.
-- Returns every council with an open season: its chapters' sign-ups go up
-- next. Each hour, not only when it opens, so one that failed is tried again;
-- what already went up isn't sent twice.
create or replace function public.advance_recruitment_seasons(p_now timestamptz)
returns setof uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.council_recruitment_seasons
     set status = 'closed', updated_at = p_now
   where status <> 'closed' and closes_at <= p_now;
  update public.council_recruitment_seasons
     set status = 'open', updated_at = p_now
   where status = 'planned' and opens_at <= p_now and closes_at > p_now;
  return query
    select distinct s.council_id from public.council_recruitment_seasons s
     where s.status = 'open';
end;
$$;

revoke all on function public.advance_recruitment_seasons(timestamptz)
  from public, anon, authenticated;
grant execute on function public.advance_recruitment_seasons(timestamptz) to service_role;

-- 7. Who opens the list --------------------------------------------------------

-- The tier's trigger writes each role's permissions again from its tier and
-- its own overrides, so the roles that keep the key get it first.
update public.roles r
   set permission_overrides = r.permission_overrides || '{"council:recruitment_view": true}'::jsonb
  from public.chapters c
 where c.id = r.chapter_id and c.kind = 'council'
   -- A title can be renamed, so whoever runs recruitment is known by the key.
   and (r.name in ('President', 'VP Recruitment')
        or r.permission_overrides @> '{"council:recruitment_manage": true}'::jsonb)
   and 'council:recruitment_view' = any (r.permissions);
update public.role_tiers t
   set permissions = array_remove(t.permissions, 'council:recruitment_view')
  from public.chapters c
 where c.id = t.chapter_id and c.kind = 'council'
   and 'council:recruitment_view' = any (t.permissions);
