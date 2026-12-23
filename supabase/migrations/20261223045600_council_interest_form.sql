-- The council's own sign-up form (#8802, `spec/behavior/ifc-recruitment.md`
-- § The council's form): one page where a candidate ticks chapters, and lands
-- in New at each. Fixes #8610 on the way.
--
-- A council's form is a `chapter_interest_forms` row whose tenant is the
-- council, so the page, its codes, its links and its withdraw link are the
-- chapter form's. It takes sign-ups while the council is approved, recruits
-- and has an open season.
--
-- What it changes:
-- * `interest_form_chapter_ok`, `interest_form_has_school`,
--   `interest_form_school_for` and `start_interest_form_code` answer for a
--   council too.
-- * `submit_council_interest_form` records a submission: the person, their
--   place on the master list, and each ticked chapter's interest, candidate
--   and submission, in one transaction. Unticking one withdraws from it.
-- * `council_interest_form_state` and `council_interest_form_picks` are what
--   the form's page and its settings read.
-- * `submit_interest_form` finds or makes its candidate through the helper
--   both forms share, `interest_form_candidate`, which reopens someone who
--   withdrew and signs up again (#8610). Someone the chapter closed for
--   another reason stays closed.
-- * `withdraw_interest_form` and its preview take a council's link: out of
--   the council's list, and of every chapter there but one they joined.
--
-- Promotion: apply before the API that calls these. Writes no rows, and the
-- API before it calls the replaced functions unchanged.
-- Rollback: a forward migration that drops submit_council_interest_form,
-- council_interest_form_state, council_interest_form_picks,
-- council_interest_form_chapters, council_form_season,
-- interest_form_leave_chapter and interest_form_candidate, and restores
-- interest_form_chapter_ok, interest_form_has_school,
-- interest_form_school_for, start_interest_form_code,
-- preview_interest_form_withdrawal and
-- withdraw_interest_form from 20261125005308 and submit_interest_form from
-- 20261222233411. Drop interest_form_schools last.

-- 1. A council takes sign-ups --------------------------------------------------

-- The season a council's form signs people up for: the open one, before its
-- end. No row when there is none.
create or replace function public.council_form_season(p_council_id uuid)
returns setof public.council_recruitment_seasons
language sql
stable
set search_path = public, pg_temp
as $$
  select * from public.council_recruitment_seasons
   where council_id = p_council_id and status = 'open' and closes_at > now()
   order by opens_at desc
   limit 1;
$$;

revoke all on function public.council_form_season(uuid) from public, anon, authenticated;

-- Whether the tenant takes interest now: a chapter that isn't NPHC with
-- Recruitment on, or an approved council that recruits, in an open season.
create or replace function public.interest_form_chapter_ok(p_chapter_id uuid)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.chapters c
     where c.id = p_chapter_id
       and case c.kind
             when 'chapter' then
               c.org_archetype is distinct from 'nphc'
               and coalesce(c.enabled_modules ->> 'rush', 'true') <> 'false'
             when 'council' then
               c.council_verified_at is not null
               and c.recruitment_model is distinct from 'none'
               and exists (select 1 from public.council_form_season(c.id))
             else false
           end
  );
$$;

-- The schools a tenant's form can prove an address for: a chapter's active
-- ones, or the council's own.
create or replace function public.interest_form_schools(p_chapter_id uuid)
returns table (school_id uuid, since timestamptz)
language sql
stable
set search_path = public, pg_temp
as $$
  select sc.school_id, sc.created_at
    from public.school_chapters sc
   where sc.chapter_id = p_chapter_id and sc.status = 'active'
  union all
  select c.council_school_id, c.created_at
    from public.chapters c
   where c.id = p_chapter_id and c.kind = 'council' and c.council_school_id is not null;
$$;

revoke all on function public.interest_form_schools(uuid) from public, anon, authenticated;

create or replace function public.interest_form_has_school(p_chapter_id uuid)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$ select exists (select 1 from public.interest_form_schools(p_chapter_id)) $$;

create or replace function public.interest_form_school_for(p_chapter_id uuid, p_email text)
returns uuid
language sql
stable
set search_path = public, pg_temp
as $$
  select at.school_id
    from public.interest_form_schools(p_chapter_id) at
    join public.schools s on s.id = at.school_id
   where s.status = 'verified'
     and public.school_accepts_email_domain(at.school_id, public.school_email_domain(p_email))
   order by at.since
   limit 1;
$$;

-- As in 20261125005308, reading the tenant's schools through the helper.
create or replace function public.start_interest_form_code(
  p_form_id          uuid,
  p_email            text,
  p_code_salt        text,
  p_code_hash        text,
  p_ip_hash          text,
  p_ttl_seconds      integer,
  p_window_seconds   integer,
  p_max_per_address  integer,
  p_max_per_ip       integer,
  p_cooldown_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(p_email));
  v_form public.chapter_interest_forms;
  v_since timestamptz := now() - make_interval(secs => p_window_seconds);
  v_last timestamptz;
  v_oldest timestamptz;
  v_count integer;
  v_id uuid;
  v_expires timestamptz;
begin
  select * into v_form from public.chapter_interest_forms where id = p_form_id;
  if v_form.id is null or v_form.replaced_at is not null or not v_form.is_open
     or not public.interest_form_chapter_ok(v_form.chapter_id) then
    return jsonb_build_object('ok', false, 'reason', 'form_closed');
  end if;

  if public.interest_form_has_school(v_form.chapter_id)
     and public.interest_form_school_for(v_form.chapter_id, v_email) is null then
    if not exists (
      select 1 from public.interest_form_schools(v_form.chapter_id) at
        join public.schools s on s.id = at.school_id and s.status = 'verified'
        join public.school_email_domains d on d.school_id = s.id and d.status = 'verified'
    ) then
      return jsonb_build_object('ok', false, 'reason', 'school_not_verifiable');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'wrong_domain');
  end if;

  -- Fixed order: address, then IP.
  perform pg_advisory_xact_lock(hashtextextended('interest_form_code:addr:' || v_email, 0));
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('interest_form_code:ip:' || p_ip_hash, 0));
  end if;

  delete from public.interest_form_verifications
   where created_at < now() - interval '1 day';

  select max(created_at) into v_last
    from public.interest_form_verifications
   where form_id = p_form_id and lower(email) = v_email;
  if v_last is not null and v_last > now() - make_interval(secs => p_cooldown_seconds) then
    return jsonb_build_object(
      'ok', false, 'reason', 'cooldown',
      'retry_after_seconds',
      ceil(extract(epoch from (v_last + make_interval(secs => p_cooldown_seconds) - now())))::integer
    );
  end if;

  select count(*), min(created_at) into v_count, v_oldest
    from public.interest_form_verifications
   where lower(email) = v_email and created_at > v_since;
  if v_count >= p_max_per_address then
    return jsonb_build_object(
      'ok', false, 'reason', 'address_limit',
      'retry_after_seconds',
      greatest(1, ceil(extract(epoch from (v_oldest + make_interval(secs => p_window_seconds) - now())))::integer)
    );
  end if;

  if p_ip_hash is not null then
    select count(*), min(created_at) into v_count, v_oldest
      from public.interest_form_verifications
     where ip_hash = p_ip_hash and created_at > v_since;
    if v_count >= p_max_per_ip then
      return jsonb_build_object(
        'ok', false, 'reason', 'ip_limit',
        'retry_after_seconds',
        greatest(1, ceil(extract(epoch from (v_oldest + make_interval(secs => p_window_seconds) - now())))::integer)
      );
    end if;
  end if;

  v_expires := now() + make_interval(secs => p_ttl_seconds);
  insert into public.interest_form_verifications (
    form_id, email, code_salt, code_hash, ip_hash, expires_at
  ) values (
    p_form_id, v_email, p_code_salt, p_code_hash, p_ip_hash, v_expires
  )
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'expires_at', v_expires);
end;
$$;

revoke all on function public.start_interest_form_code(
  uuid, text, text, text, text, integer, integer, integer, integer, integer
) from public, anon, authenticated;
grant execute on function public.start_interest_form_code(
  uuid, text, text, text, text, integer, integer, integer, integer, integer
) to service_role;

-- The chapters a council's form lists: accepted, at its school, and taking
-- interest themselves.
create or replace function public.council_interest_form_chapters(p_council_id uuid)
returns setof public.chapters
language sql
stable
set search_path = public, pg_temp
as $$
  select c.*
    from public.council_chapters cc
    join public.chapters council on council.id = cc.council_id and council.kind = 'council'
    join public.chapters c on c.id = cc.chapter_id and c.kind = 'chapter'
   where cc.council_id = p_council_id
     and cc.status = 'accepted'
     and public.interest_form_chapter_ok(c.id)
     and exists (
       select 1 from public.school_chapters sc
        where sc.chapter_id = c.id and sc.status = 'active'
          and sc.school_id = council.council_school_id
     );
$$;

revoke all on function public.council_interest_form_chapters(uuid) from public, anon, authenticated;

-- 2. What the form's page and settings read ------------------------------------

-- Everything about a council's form but the form itself, in one trip.
-- `left_off` is each accepted chapter the form can't list because it has
-- Recruitment off, which the council can ask it to turn on; NPHC chapters take
-- no interest forms at all, so they aren't named. Null for a tenant that isn't
-- a council.
create or replace function public.council_interest_form_state(p_council_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'approved', council.council_verified_at is not null,
    'takes_signups', public.interest_form_chapter_ok(council.id),
    -- The next one, when none is open.
    'opens_at', (
      select min(s.opens_at) from public.council_recruitment_seasons s
       where s.council_id = council.id and s.status = 'planned' and s.closes_at > now()
         and not exists (select 1 from public.council_form_season(council.id))),
    'school', (
      select jsonb_build_object(
               'id', s.id, 'name', s.name,
               'domains', (select coalesce(jsonb_agg(d.domain order by d.domain), '[]'::jsonb)
                             from public.school_email_domains d
                            where d.school_id = s.id and d.status = 'verified'))
        from public.schools s where s.id = council.council_school_id),
    'chapters', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', c.id, 'name', c.name, 'branding', c.branding,
               'accent_color', c.accent_color) order by lower(c.name), c.id), '[]'::jsonb)
        from public.council_interest_form_chapters(council.id) c),
    'left_off', (
      select coalesce(jsonb_agg(c.name order by lower(c.name), c.id), '[]'::jsonb)
        from public.council_chapters cc
        join public.chapters c on c.id = cc.chapter_id
       where cc.council_id = council.id and cc.status = 'accepted'
         and c.org_archetype is distinct from 'nphc'
         and not public.interest_form_chapter_ok(c.id))
  )
    from public.chapters council
   where council.id = p_council_id and council.kind = 'council';
$$;

revoke all on function public.council_interest_form_state(uuid) from public, anon, authenticated;
grant execute on function public.council_interest_form_state(uuid) to service_role;

-- The listed chapters an address is already interested in, by any form: what
-- the page ticks once the code proves the address. An address merged into
-- another record is that record's person, as `upsert_verified_pnm` has it.
create or replace function public.council_interest_form_picks(p_council_id uuid, p_email text)
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with person as (
    select case when p.merged_into_id is null then p.id
                else public.pnm_survivor(p.id) end as id
      from public.pnms p
     where p.school_email = lower(btrim(p_email))
       and p.school_id = public.interest_form_school_for(p_council_id, p_email)
     order by p.merged_into_id is not null, p.created_at
     limit 1
  )
  select coalesce(array_agg(c.id), '{}')
    from public.council_interest_form_chapters(p_council_id) c
   where exists (
     select 1 from public.pnm_interests i
      where i.chapter_id = c.id and i.withdrawn_at is null
        and i.pnm_id = (select id from person)
   );
$$;

revoke all on function public.council_interest_form_picks(uuid, text) from public, anon, authenticated;
grant execute on function public.council_interest_form_picks(uuid, text) to service_role;

-- 3. A person's candidate at one chapter ---------------------------------------

-- Finds the candidate a submission belongs to, or makes one in the chapter's
-- first New stage. One closed because they withdrew goes back to New (#8610);
-- one the chapter closed for another reason stays where it is.
create or replace function public.interest_form_candidate(
  p_chapter_id uuid,
  p_pnm_id     uuid,
  p_email      text,
  p_name       text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_candidate_id uuid;
  v_new_stage text;
  v_link_id uuid;
  v_created boolean := false;
  v_reopened boolean;
begin
  -- Each lookup reads twice: a lock wait on the first can end on a form row a
  -- namesake link deleted, and the second's fresh snapshot sees the hand-added
  -- row that took its place (#8496).
  for v_try in 1..2 loop
    exit when p_pnm_id is null or v_candidate_id is not null;
    select id into v_candidate_id
      from public.rush_candidates
     where chapter_id = p_chapter_id and pnm_id = p_pnm_id
     for update;
  end loop;

  -- This address's earlier form candidate at the chapter: before the chapter
  -- joined a school, or a school record since deleted. A hand-added row only
  -- when a namesake link pointed this address's submissions at it (#8496);
  -- never matched by email otherwise.
  for v_try in 1..2 loop
    exit when v_candidate_id is not null;
    select rc.id into v_candidate_id
      from public.interest_form_submissions s
      join public.rush_candidates rc on rc.id = s.candidate_id
     where s.chapter_id = p_chapter_id
       and s.email = p_email
       and rc.pnm_id is null
     order by s.created_at desc
     limit 1
     for update of rc;
  end loop;

  select key into v_new_stage
    from public.rush_stages
   where chapter_id = p_chapter_id and category = 'new' and not hidden
   order by position
   limit 1;
  v_new_stage := coalesce(v_new_stage, 'new');

  if v_candidate_id is null then
    insert into public.rush_candidates (chapter_id, display_name, stage, origin, pnm_id, created_by)
    values (p_chapter_id, left(p_name, 200), v_new_stage, 'pnm', p_pnm_id, null)
    returning id into v_candidate_id;
    v_created := true;

    -- A hand-added candidate with the name: the chapter confirms a link
    -- (rush:add); it never links on its own. Only one still unlinked: no PNM,
    -- and no submission pointing at it (a link at a chapter with no school
    -- carries no PNM, #8496).
    select rc.id into v_link_id
      from public.rush_candidates rc
     where rc.chapter_id = p_chapter_id and rc.origin = 'manual'
       and rc.pnm_id is null
       and rc.name_key = lower(trim(left(p_name, 200)))
       and not exists (
         select 1 from public.interest_form_submissions s where s.candidate_id = rc.id
       )
     limit 1;
  else
    update public.rush_candidates
       set stage = v_new_stage, closed_reason = null
     where id = v_candidate_id and closed_reason = 'withdrew';
    v_reopened := found;
    -- A hand-added row keeps the name a member typed (#8496).
    update public.rush_candidates
       set display_name = case when origin = 'pnm'
                               then left(p_name, 200) else display_name end,
           pnm_id = coalesce(pnm_id, p_pnm_id)
     where id = v_candidate_id;
  end if;

  return jsonb_build_object(
    'candidate_id', v_candidate_id,
    'created', v_created,
    'reopened', coalesce(v_reopened, false),
    'link_candidate_id', v_link_id
  );
end;
$$;

revoke all on function public.interest_form_candidate(uuid, uuid, text, text)
  from public, anon, authenticated;

-- 4. The chapter's form, through the helper ------------------------------------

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
  v_candidate_created boolean;
  v_candidate_reopened boolean;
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
  end if;

  v_result := public.interest_form_candidate(v_form.chapter_id, v_pnm_id, v_email, v_name);
  v_candidate_id := (v_result ->> 'candidate_id')::uuid;
  v_candidate_created := (v_result ->> 'created')::boolean;
  v_candidate_reopened := (v_result ->> 'reopened')::boolean;
  v_link_id := (v_result ->> 'link_candidate_id')::uuid;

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
    'candidate_reopened', v_candidate_reopened,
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

-- 5. The council's form --------------------------------------------------------

-- Takes a person out of one chapter: the interest is withdrawn, its candidate
-- moves to the chapter's first Closed stage with "Withdrew", and what they
-- sent there is deleted. One the chapter already closed keeps its own reason,
-- so signing up again doesn't undo a pass. With `p_keep_joined`, someone who
-- joined stays: read once the candidate is held, so a bid being accepted
-- meanwhile counts. Answers how many candidates moved.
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
   where chapter_id = p_chapter_id and email = p_email;
  return v_moved;
end;
$$;

revoke all on function public.interest_form_leave_chapter(uuid, text, uuid, boolean)
  from public, anon, authenticated;

-- Records a submission of a council's form in one transaction. A listed
-- chapter they unticked (`p_left_ids`) is withdrawn, except one they joined;
-- one merely left unticked isn't, since the page may never have shown it
-- ticked. Ticking none is allowed. Each ticked chapter gets the submission too
-- (its form is the council's), with what the same address told that chapter on
-- its own form, since the newest submission is the one a chapter reads. The
-- council's own row carries the withdraw link's token.
-- Reasons: `bad_proof`, `form_closed`, `consent_outdated`, `wrong_domain`,
-- `chapters_changed` (a tick the form no longer lists; the proof stays good),
-- and `upsert_verified_pnm`'s.
create or replace function public.submit_council_interest_form(
  p_form_id         uuid,
  p_verification_id uuid,
  p_proof_hash      text,
  p_first_name      text,
  p_last_name       text,
  p_preferred_name  text,
  p_class_year      smallint,
  p_phone           text,
  p_chapter_ids     uuid[],
  p_left_ids        uuid[],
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
  v_season public.council_recruitment_seasons;
  v_email text;
  v_name text;
  v_label text;
  v_school_id uuid;
  v_pnm_id uuid;
  v_listed uuid[];
  v_result jsonb;
  v_candidate jsonb;
  v_chapter_id uuid;
  v_first boolean;
  v_own public.interest_form_submissions;
  v_picks jsonb := '[]'::jsonb;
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
  select s.* into v_season
    from public.council_recruitment_seasons s
   where s.council_id = v_form.chapter_id
     and s.term = (select term from public.council_form_season(v_form.chapter_id))
   for share;
  if v_form.id is null or v_form.replaced_at is not null or not v_form.is_open
     or not public.interest_form_chapter_ok(v_form.chapter_id)
     or v_season.council_id is null then
    return jsonb_build_object('ok', false, 'reason', 'form_closed');
  end if;
  if not public.interest_form_names_chapters(p_consent_version) then
    return jsonb_build_object('ok', false, 'reason', 'consent_outdated');
  end if;

  v_school_id := public.interest_form_school_for(v_form.chapter_id, v_email);
  if v_school_id is null then
    return jsonb_build_object('ok', false, 'reason', 'wrong_domain');
  end if;

  -- Held, so none leaves the council before this is done.
  perform 1 from public.council_chapters
    where council_id = v_form.chapter_id and status = 'accepted'
    order by chapter_id
    for share;
  select coalesce(array_agg(id), '{}') into v_listed
    from public.council_interest_form_chapters(v_form.chapter_id);
  if not coalesce(p_chapter_ids, '{}') <@ v_listed then
    return jsonb_build_object('ok', false, 'reason', 'chapters_changed');
  end if;

  -- A label the form no longer has is recorded as none, not refused: the
  -- QR code was printed, and the person is still interested.
  select l.label into v_label
    from public.chapter_interest_form_labels l
   where l.form_id = p_form_id and l.label = lower(btrim(p_source_label));
  v_name := coalesce(nullif(btrim(p_preferred_name), ''), btrim(p_first_name))
            || ' ' || btrim(p_last_name);

  v_result := public.upsert_verified_pnm(
    v_school_id, v_email, p_first_name, p_last_name, p_preferred_name,
    p_class_year, p_phone, null, 'council_registration', null
  );
  if not (v_result ->> 'ok')::boolean then
    return v_result;
  end if;
  -- A merge it waited on can have folded that record into another meanwhile.
  v_pnm_id := public.pnm_survivor((v_result ->> 'pnm_id')::uuid);
  perform 1 from public.pnms where id = v_pnm_id for update;

  -- On the list from here, chapters or none. The first time and its code stay.
  insert into public.pnm_council_registrations as r (pnm_id, council_id, term, form_at, form_label)
  values (v_pnm_id, v_form.chapter_id, v_season.term, now(), v_label)
  on conflict (pnm_id, council_id, term) do update
    set status = case when r.status = 'withdrawn' then 'registered' else r.status end,
        form_label = case when r.form_at is null then excluded.form_label else r.form_label end,
        form_at = coalesce(r.form_at, excluded.form_at);

  -- The same order every time, so two submissions never wait on each other.
  for v_chapter_id in
    select distinct ticked.id from unnest(p_chapter_ids) as ticked(id) order by ticked.id
  loop
    v_result := public.record_pnm_interest(
      v_pnm_id, v_chapter_id, 'council_registration', null, v_form.chapter_id, v_season.term
    );
    if not (v_result ->> 'ok')::boolean then
      -- Everything it refuses was checked above, under locks.
      raise exception 'record_pnm_interest refused a listed chapter: %', v_result ->> 'reason';
    end if;
    v_candidate := public.interest_form_candidate(v_chapter_id, v_pnm_id, v_email, v_name);
    v_first := not exists (
      select 1 from public.interest_form_submissions
       where chapter_id = v_chapter_id
         and candidate_id = (v_candidate ->> 'candidate_id')::uuid
    );
    select * into v_own
      from public.interest_form_submissions
     where chapter_id = v_chapter_id and email = v_email
       and candidate_id = (v_candidate ->> 'candidate_id')::uuid
     order by created_at desc
     limit 1;
    insert into public.interest_form_submissions (
      form_id, chapter_id, pnm_id, candidate_id, email, first_name, last_name,
      preferred_name, class_year, phone, answers, questions, referrer_text,
      referrer_user_id, referrer_confirmed_at, referrer_confirmed_by,
      link_candidate_id, source_label, consent_version, consent_boxes
    ) values (
      p_form_id, v_chapter_id, v_pnm_id, (v_candidate ->> 'candidate_id')::uuid, v_email,
      btrim(p_first_name), btrim(p_last_name), nullif(btrim(p_preferred_name), ''),
      p_class_year, coalesce(nullif(btrim(p_phone), ''), v_own.phone),
      coalesce(v_own.answers, '{}'::jsonb), coalesce(v_own.questions, '[]'::jsonb),
      v_own.referrer_text, v_own.referrer_user_id, v_own.referrer_confirmed_at,
      v_own.referrer_confirmed_by, (v_candidate ->> 'link_candidate_id')::uuid,
      v_own.source_label, p_consent_version, p_consent_boxes
    );
    v_picks := v_picks || jsonb_build_array(jsonb_build_object(
      'chapter_id', v_chapter_id,
      'candidate_id', v_candidate -> 'candidate_id',
      -- New to the chapter: made now, or back after withdrawing.
      'new', (v_candidate ->> 'created')::boolean or (v_candidate ->> 'reopened')::boolean,
      'first', v_first,
      -- The candidate's own name, which a hand-added one keeps (#8496).
      'display_name', (select display_name from public.rush_candidates
                        where id = (v_candidate ->> 'candidate_id')::uuid)
    ));
  end loop;

  for v_chapter_id in
    select i.chapter_id from public.pnm_interests i
     where i.pnm_id = v_pnm_id and i.withdrawn_at is null
       and i.chapter_id = any(v_listed)
       and i.chapter_id = any(coalesce(p_left_ids, '{}'))
       and not i.chapter_id = any(coalesce(p_chapter_ids, '{}'))
     order by i.chapter_id
  loop
    perform public.interest_form_leave_chapter(v_chapter_id, v_email, v_pnm_id, true);
  end loop;

  insert into public.interest_form_submissions (
    form_id, chapter_id, pnm_id, email, first_name, last_name, preferred_name,
    class_year, phone, source_label, consent_version, consent_boxes,
    withdraw_token_hash, withdraw_expires_at
  ) values (
    p_form_id, v_form.chapter_id, v_pnm_id, v_email, btrim(p_first_name),
    btrim(p_last_name), nullif(btrim(p_preferred_name), ''), p_class_year,
    nullif(btrim(p_phone), ''), v_label, p_consent_version, p_consent_boxes,
    p_withdraw_token_hash, now() + make_interval(secs => p_withdraw_ttl_seconds)
  );

  update public.interest_form_verifications
     set outcome = 'used', proof_hash = null
   where id = v_ver.id;

  return jsonb_build_object(
    'ok', true, 'pnm_id', v_pnm_id, 'email', v_email,
    'submitted_at', now(), 'picks', v_picks);
end;
$$;

revoke all on function public.submit_council_interest_form(
  uuid, uuid, text, text, text, text, smallint, text, uuid[], uuid[], text, text, text[], text, integer
) from public, anon, authenticated;
grant execute on function public.submit_council_interest_form(
  uuid, uuid, text, text, text, text, smallint, text, uuid[], uuid[], text, text, text[], text, integer
) to service_role;

-- 6. The withdraw link, for a council's too ------------------------------------

create or replace function public.preview_interest_form_withdrawal(p_token_hash text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select jsonb_build_object(
              'ok', true,
              'kind', c.kind,
              'chapter_name', c.name,
              'at_school', s.pnm_id is not null)
       from public.interest_form_submissions s
       join public.chapters c on c.id = s.chapter_id
      where s.withdraw_token_hash = p_token_hash
        and s.withdraw_expires_at > now()),
    jsonb_build_object('ok', false, 'reason', 'bad_token'));
$$;

-- `chapter`: out of the tenant the link came from. A chapter's: its interest,
-- candidate and submissions, as `interest_form_leave_chapter` does. A
-- council's: off its list, and out of every chapter on it except one they
-- joined, which is that chapter's membership now.
-- `everywhere`: the PNM record (with its interests and registrations) and
-- every submission from the address are deleted; each chapter's candidate
-- moves to Closed with "Deleted their information", unlinked, and one their
-- form created is renamed "Withdrawn prospect" (a hand-added one keeps the
-- name a member typed). Reasons: `bad_token`, `bad_scope`.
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
  v_candidates uuid[];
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

  select array_agg(distinct x.id) into v_candidates from (
    select candidate_id as id from public.interest_form_submissions
     where email = v_sub.email
       and (pnm_id is null or pnm_id = v_sub.pnm_id)
       and candidate_id is not null
    union
    select id from public.rush_candidates where v_pnm is not null and pnm_id = v_pnm
  ) x;
  update public.rush_candidates
     set display_name = 'Withdrawn prospect'
   where id = any(coalesce(v_candidates, '{}')) and origin = 'pnm';
  delete from public.interest_form_submissions
   where email = v_sub.email and (pnm_id is null or pnm_id = v_sub.pnm_id);
  if v_pnm is not null then
    perform public.delete_pnm(v_pnm);
  end if;

  -- Into each chapter's first Closed stage (the default's key is `closed`).
  update public.rush_candidates rc
     set stage = coalesce(
           (select st.key from public.rush_stages st
             where st.chapter_id = rc.chapter_id and st.category = 'closed'
             order by st.position limit 1),
           'closed'),
         closed_reason = 'deleted_info'
   where rc.id = any(coalesce(v_candidates, '{}'));

  return jsonb_build_object(
    'ok', true,
    'candidates', coalesce(array_length(v_candidates, 1), 0)
  );
end;
$$;
