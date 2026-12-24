-- A council invites a chapter that isn't on Frapp yet (#9071,
-- `spec/architecture/school-layer.md` § 2.4 "Inviting a chapter that isn't on
-- Frapp"), and what candidates pick on its form is held for that chapter
-- until it joins.
--
-- 1. `council_chapter_invites`: a directory row at the council's school and
--    the address the invite goes to, until the chapter joins or says no, or
--    the council cancels it. It carries what it still owes the address, as a
--    council link does (20261224062312).
-- 2. `council_invite_picks`: who ticked it on the council's form.
-- 3. The council's form, its picks, its submission, its withdraw link and the
--    master list read an invite beside the chapters that joined, under
--    the invite's own id.
-- 4. A trigger on `council_chapters` settles the invite: joining gives the
--    chapter everyone who picked it, in New; a no drops them. Leaving the
--    chapter itself drops them too.
-- 5. `accept_council_chapter_invites` turns the founder's own invite into a
--    council link that waits on their answer. Deleting an account clears its
--    address here too.
-- 6. The team's check of a council counts these invites among those approving
--    it sends.
-- 7. `chapter_was_used` is the API's own check, moved here so that the emails
--    ask the same question.
--
-- Promotion: before the API that reads it. Writes no rows, and the live API
-- calls the replaced functions unchanged.
-- Rollback: a forward migration that restores users_clear_contact_copies from
-- 20261223011019, council_interest_form_state,
-- council_interest_form_picks, interest_form_leave_chapter,
-- submit_council_interest_form and withdraw_interest_form from 20261223045600, council_master_list_data
-- from 20261223051536 and council_review_facts from 20261224030340, then drops triggers council_chapters_settle_invite and
-- pnms_move_invite_picks with their functions, the functions made here
-- and both tables, once no deployed API reads them.

-- 0. What "on Frapp" means ------------------------------------------------------

-- Whether anybody ever got into a chapter (#8873). Three signs, because any one
-- can be missing from a real chapter: the only member may have deleted their
-- account, and the welcome post and the milestone are each written best-effort
-- just after the founder gets in.
create or replace function public.chapter_was_used(p_chapter_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.members where chapter_id = p_chapter_id)
      or exists (select 1 from public.chapter_activation_milestones
                  where chapter_id = p_chapter_id)
      or exists (select 1 from public.chat_messages m
                   join public.chat_channels c on c.id = m.channel_id
                  where c.chapter_id = p_chapter_id);
$$;

revoke all on function public.chapter_was_used(uuid) from public, anon, authenticated;
grant execute on function public.chapter_was_used(uuid) to service_role;

-- Whether a directory row's chapter is on Frapp. What a setup that stopped
-- partway leaves isn't, and nor is a synthetic one.
create or replace function public.directory_chapter_on_frapp(p_directory_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.chapters c
     where c.directory_id = p_directory_id and not c.synthetic
       and public.chapter_was_used(c.id)
  );
$$;

revoke all on function public.directory_chapter_on_frapp(uuid)
  from public, anon, authenticated;

-- 1. The invite ----------------------------------------------------------------

create table if not exists public.council_chapter_invites (
  id              uuid primary key default gen_random_uuid(),
  council_id      uuid not null references public.chapters(id) on delete cascade,
  directory_id    uuid not null references public.chapter_directory(id) on delete cascade,
  email           text,
  invited_by      uuid references public.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  sent_at         timestamptz,
  notice_due_at   timestamptz default now() + interval '5 minutes',
  notice_sent     smallint not null default 0,
  notice_attempts smallint not null default 0,
  constraint council_chapter_invites_pair unique (council_id, directory_id),
  constraint council_chapter_invites_email_plain
    check (email = lower(btrim(email)) and char_length(email) between 3 and 320)
);

create index if not exists idx_council_chapter_invites_email
  on public.council_chapter_invites (email);
create index if not exists idx_council_chapter_invites_directory
  on public.council_chapter_invites (directory_id);
create index if not exists idx_council_chapter_invites_invited_by
  on public.council_chapter_invites (invited_by) where invited_by is not null;
create index if not exists idx_council_chapter_invites_notice_due
  on public.council_chapter_invites (notice_due_at)
  where notice_due_at is not null;

alter table public.council_chapter_invites enable row level security;
revoke all on table public.council_chapter_invites from anon, authenticated;

comment on table public.council_chapter_invites is
  'A council''s invite to a chapter that isn''t on Frapp, by email (#9071). API only (RLS on, no policy).';
comment on column public.council_chapter_invites.email is
  'Where it goes. Null once the account with that address is deleted.';
comment on column public.council_chapter_invites.sent_at is
  'When it first went out. Null while the council waits for approval.';
comment on column public.council_chapter_invites.notice_due_at is
  'When the next email goes. Null: nothing owed.';

-- 2. Who picked it -------------------------------------------------------------

create table if not exists public.council_invite_picks (
  invite_id  uuid not null references public.council_chapter_invites(id) on delete cascade,
  pnm_id     uuid not null references public.pnms(id) on delete cascade,
  term       text not null,
  created_at timestamptz not null default now(),
  primary key (invite_id, pnm_id)
);
create index if not exists idx_council_invite_picks_pnm
  on public.council_invite_picks (pnm_id);

alter table public.council_invite_picks enable row level security;
revoke all on table public.council_invite_picks from anon, authenticated;

comment on table public.council_invite_picks is
  'Who ticked an invited chapter on the council''s form, held until it joins (#9071). API only (RLS on, no policy).';

-- The invited chapters a council's form and its list name. NPHC chapters take
-- no interest forms.
create or replace function public.council_invited_chapters(p_council_id uuid)
returns table (id uuid, name text, branding jsonb)
language sql
stable
set search_path = public, pg_temp
as $$
  select i.id, d.org_name, jsonb_build_object('greek_letters', d.org_letters)
    from public.council_chapter_invites i
    join public.chapter_directory d on d.id = i.directory_id
   where i.council_id = p_council_id
     and d.archetype is distinct from 'nphc';
$$;

revoke all on function public.council_invited_chapters(uuid) from public, anon, authenticated;

-- A merged record's held picks follow it to the one that stays.
create or replace function public.move_invite_picks()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  insert into public.council_invite_picks (invite_id, pnm_id, term, created_at)
  select invite_id, new.merged_into_id, term, created_at
    from public.council_invite_picks where pnm_id = new.id
  on conflict (invite_id, pnm_id) do nothing;
  delete from public.council_invite_picks where pnm_id = new.id;
  return null;
end;
$$;

revoke all on function public.move_invite_picks() from public, anon, authenticated;

drop trigger if exists pnms_move_invite_picks on public.pnms;
create trigger pnms_move_invite_picks
  after update of merged_into_id on public.pnms
  for each row
  when (new.merged_into_id is not null and new.merged_into_id is distinct from old.merged_into_id)
  execute function public.move_invite_picks();

-- 3. What reads it -------------------------------------------------------------

-- As in 20261223045600, with the invited chapters beside the ones that joined.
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
        from (select id, name, branding, accent_color
                from public.council_interest_form_chapters(council.id)
              union all
              select id, name, branding, null
                from public.council_invited_chapters(council.id)) c),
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
  select coalesce(array_agg(picked.id), '{}') from (
    select c.id
      from public.council_interest_form_chapters(p_council_id) c
     where exists (
       select 1 from public.pnm_interests i
        where i.chapter_id = c.id and i.withdrawn_at is null
          and i.pnm_id = (select id from person)
     )
    union all
    select c.id
      from public.council_invited_chapters(p_council_id) c
      join public.council_invite_picks p on p.invite_id = c.id
     where p.pnm_id = (select id from person)
  ) picked;
$$;

-- As in 20261223045600, letting go of the invites' hold.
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
   where chapter_id = p_chapter_id and email = p_email;
  return v_moved;
end;
$$;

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
  v_invited uuid[];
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
  -- Nor an invite, whose picks go to its chapter as it joins.
  perform 1 from public.council_chapter_invites
    where council_id = v_form.chapter_id
    order by id
    for share;
  select coalesce(array_agg(id), '{}') into v_listed
    from public.council_interest_form_chapters(v_form.chapter_id);
  select coalesce(array_agg(id), '{}') into v_invited
    from public.council_invited_chapters(v_form.chapter_id);
  if not coalesce(p_chapter_ids, '{}') <@ (v_listed || v_invited) then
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
    select distinct ticked.id from unnest(p_chapter_ids) as ticked(id)
     where ticked.id = any(v_listed)
     order by ticked.id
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

  -- An invited chapter's are held for it.
  insert into public.council_invite_picks (invite_id, pnm_id, term)
  select distinct ticked.id, v_pnm_id, v_season.term
    from unnest(p_chapter_ids) as ticked(id)
   where ticked.id = any(v_invited)
  on conflict (invite_id, pnm_id) do update set term = excluded.term;
  delete from public.council_invite_picks
   where pnm_id = v_pnm_id
     and invite_id = any(v_invited)
     and invite_id = any(coalesce(p_left_ids, '{}'))
     and not invite_id = any(coalesce(p_chapter_ids, '{}'));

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

-- As in 20261223051536, with an invited chapter and who picked it.
create or replace function public.council_master_list_data(
  p_council_id uuid,
  p_term       text,
  p_phones     boolean
)
returns jsonb
language plpgsql
stable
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
    select c.id, c.name, c.branding, false as invited
      from public.council_chapters cc
      join public.chapters c on c.id = cc.chapter_id
     where cc.council_id = p_council_id and cc.status = 'accepted'
    union all
    select id, name, branding, true from public.council_invited_chapters(p_council_id)
  ), people as (
    select p.id, p.first_name, p.last_name, p.preferred_name, p.school_email,
           p.class_year, p.phone, p.phone is not null as has_phone,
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
    union all
    -- Held for a chapter that hasn't joined yet.
    select held.pnm_id, held.invite_id, null, null, 'none', members.name
      from public.council_invite_picks held
      join people on people.id = held.pnm_id
      join members on members.id = held.invite_id
      join public.council_recruitment_seasons sent_for
        on sent_for.council_id = p_council_id and sent_for.term = held.term
       and sent_for.closes_at >= v_season.closes_at
     where held.created_at <= v_season.closes_at
  ), by_person as (
    select pnm_id,
           jsonb_agg(jsonb_build_object(
             'chapter_id', chapter_id, 'form_at', own_form_at,
             'label', source_label, 'joined', bid_state = 'accepted')
             order by chapter_name, chapter_id) as picks
      from picks group by pnm_id
  )
  select
    (select coalesce(jsonb_agg(jsonb_build_object(
              'id', m.id, 'name', m.name, 'branding', m.branding,
              'invited', m.invited,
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
              (to_jsonb(people) - case when p_phones then '' else 'phone' end)
                || jsonb_build_object('picks', coalesce(b.picks, '[]'::jsonb))
              order by people.registered_at desc, people.id), '[]'::jsonb)
       from people left join by_person b on b.pnm_id = people.id)
    into v_chapters, v_people;

  return jsonb_build_object('season', to_jsonb(v_season), 'seasons', v_seasons,
                            'chapters', v_chapters, 'people', v_people);
end;
$$;

-- 4. The chapter answers -------------------------------------------------------

-- Joining gives the chapter everyone the invite held: their interest, a
-- candidate in New and what they sent the council, as if they had picked it
-- today. A no to the council drops them, and so does the council taking its
-- invite back. A chapter's own request ending leaves the invite standing. The
-- people are held before their picks, the order a withdrawal takes them in.
create or replace function public.settle_council_chapter_invite()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_invite_id uuid;
  v_pick record;
  v_sent public.interest_form_submissions;
  v_candidate jsonb;
begin
  select i.id into v_invite_id
    from public.council_chapter_invites i
    join public.chapters c on c.directory_id = i.directory_id
   where i.council_id = new.council_id and c.id = new.chapter_id
   for update of i;
  if v_invite_id is null then
    return null;
  end if;

  if new.status = 'accepted' then
    perform 1 from public.pnms
      where id in (select pnm_id from public.council_invite_picks where invite_id = v_invite_id)
      order by id
      for key share;
    for v_pick in
      select p.pnm_id, p.created_at, r.id as registration_id, person.school_email,
             coalesce(nullif(btrim(person.preferred_name), ''), btrim(person.first_name))
               || ' ' || btrim(person.last_name) as name
        from public.council_invite_picks p
        join public.pnms person on person.id = p.pnm_id
        join public.pnm_council_registrations r
          on r.pnm_id = p.pnm_id and r.council_id = new.council_id and r.term = p.term
         and r.status <> 'withdrawn'
       where p.invite_id = v_invite_id
       order by p.pnm_id
    loop
      insert into public.pnm_interests as i
        (pnm_id, chapter_id, registration_id, source, created_at)
      values (v_pick.pnm_id, new.chapter_id, v_pick.registration_id,
              'council_registration', v_pick.created_at)
      on conflict (pnm_id, chapter_id) do update
        set withdrawn_at = null,
            registration_id = coalesce(i.registration_id, excluded.registration_id);
      v_candidate := public.interest_form_candidate(
        new.chapter_id, v_pick.pnm_id, v_pick.school_email, v_pick.name);
      -- What they told the council, unless they told the chapter itself.
      if not exists (
        select 1 from public.interest_form_submissions
         where chapter_id = new.chapter_id
           and candidate_id = (v_candidate ->> 'candidate_id')::uuid
      ) then
        select * into v_sent
          from public.interest_form_submissions s
         where s.chapter_id = new.council_id
           and s.pnm_id in (select id from public.pnms
                             where id = v_pick.pnm_id or merged_into_id = v_pick.pnm_id)
         order by s.created_at desc
         limit 1;
        if v_sent.id is not null then
          insert into public.interest_form_submissions (
            form_id, chapter_id, pnm_id, candidate_id, email, first_name, last_name,
            preferred_name, class_year, phone, link_candidate_id, consent_version, consent_boxes
          ) values (
            v_sent.form_id, new.chapter_id, v_pick.pnm_id,
            (v_candidate ->> 'candidate_id')::uuid, v_sent.email, v_sent.first_name,
            v_sent.last_name, v_sent.preferred_name, v_sent.class_year, v_sent.phone,
            (v_candidate ->> 'link_candidate_id')::uuid, v_sent.consent_version,
            v_sent.consent_boxes
          );
        end if;
      end if;
    end loop;
  end if;

  delete from public.council_chapter_invites where id = v_invite_id;
  return null;
end;
$$;

revoke all on function public.settle_council_chapter_invite() from public, anon, authenticated;

drop trigger if exists council_chapters_settle_invite on public.council_chapters;
create trigger council_chapters_settle_invite
  after insert or update of status on public.council_chapters
  for each row
  when (new.status = 'accepted'
        or (new.status in ('declined', 'ended') and new.proposed_by_side = 'council'))
  execute function public.settle_council_chapter_invite();

-- 5. The founder's own invite --------------------------------------------------

-- Once a chapter is made from the directory row an invite names, by the
-- address it went to, the invite is a council link that waits on that
-- chapter's answer. Nobody else's: the council only vouched for the address.
-- Set-up asks the founder itself, so the first reminder is a day on.
create or replace function public.accept_council_chapter_invites(
  p_chapter_id uuid,
  p_email      text
)
returns setof public.council_chapters
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_invite record;
  v_result jsonb;
begin
  for v_invite in
    select i.council_id, i.invited_by, coalesce(i.sent_at, i.created_at) as asked_at
      from public.council_chapter_invites i
      join public.chapters c on c.directory_id = i.directory_id and c.id = p_chapter_id
      join public.chapters council on council.id = i.council_id
     where i.email = lower(btrim(p_email))
       and council.council_verified_at is not null
     order by i.created_at
  loop
    v_result := public.set_council_chapter_status(
      v_invite.council_id, p_chapter_id, 'council', 'proposed', v_invite.invited_by, null);
    continue when not (v_result ->> 'ok')::boolean;
    return query
      update public.council_chapters
         set sent_at = v_invite.asked_at, notice_due_at = now() + interval '1 day'
       where id = (v_result -> 'link' ->> 'id')::uuid
      returning *;
  end loop;
end;
$$;

revoke all on function public.accept_council_chapter_invites(uuid, text)
  from public, anon, authenticated;
grant execute on function public.accept_council_chapter_invites(uuid, text) to service_role;

-- A deleted account's address leaves the invites sent to it, as in
-- 20261223011019. The invite and its picks are the council's.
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
  update public.council_chapter_invites
     set email = null, notice_due_at = null
   where email = lower(btrim(old.email));
  update public.discord_connections
     set connected_discord_username = null,
         connected_discord_user_id = null
   where connected_by = new.id
     and (connected_discord_username is not null or connected_discord_user_id is not null);
  return null;
end;
$$;

-- 6. The emails ----------------------------------------------------------------

-- The invites whose email is due, or the one's when `p_invite_id` names it and
-- nobody has tried yet. Each claim pushes the next try back, and an email is
-- tried six times. A council still waiting for approval sends nothing, and
-- neither does an invite to a chapter that is on Frapp by now.
create or replace function public.claim_council_chapter_invites(
  p_limit     integer,
  p_invite_id uuid default null
)
returns setof public.council_chapter_invites
language sql
security definer
set search_path = public, pg_temp
as $$
  with due as (
    select i.id
      from public.council_chapter_invites i
      join public.chapters council on council.id = i.council_id
     where i.email is not null
       and i.notice_due_at is not null
       and i.notice_attempts < 6
       and council.council_verified_at is not null
       and not public.directory_chapter_on_frapp(i.directory_id)
       and case
             when p_invite_id is null then i.notice_due_at <= now()
             else i.id = p_invite_id and i.notice_sent = 0 and i.notice_attempts = 0
           end
     order by i.notice_due_at
     limit greatest(p_limit, 0)
     for update of i skip locked
  )
  update public.council_chapter_invites i
     set notice_attempts = i.notice_attempts + 1,
         sent_at = coalesce(i.sent_at, now()),
         notice_due_at = now() + least(
           interval '30 minutes' * power(2, least(i.notice_attempts, 10)),
           interval '1 day'
         )
    from due
   where i.id = due.id
  returning i.*;
$$;

revoke all on function public.claim_council_chapter_invites(integer, uuid)
  from public, anon, authenticated;
grant execute on function public.claim_council_chapter_invites(integer, uuid) to service_role;

-- 7. What approving sends ------------------------------------------------------

-- As 20261224030340 wrote it, with these invites in the count.
create or replace function public.council_review_facts(p_council_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'council_id', c.id,
    'council_name', c.name,
    'council_type', c.council_type,
    'school_name', s.name,
    'status', r.status,
    'started_at', r.created_at,
    'started_by_name', u.display_name,
    'started_by_email', sm.verified_email,
    'adds_domain', public.school_domain_to_add(s.id, sm.verified_email),
    'started_title', r.started_title,
    'reference', r.reference,
    'proof', r.proof,
    'decided_at', r.decided_at,
    'decided_by_name', d.display_name,
    'chapters_on_frapp', (
      select count(distinct sc.chapter_id)
        from public.school_chapters sc
        join public.chapters ch on ch.id = sc.chapter_id and ch.kind = 'chapter'
       where sc.school_id = c.council_school_id and sc.status = 'active'
    ),
    'invites_waiting', (
      select count(*) from public.council_chapter_invites i
       where i.council_id = c.id and i.email is not null
         and not public.directory_chapter_on_frapp(i.directory_id)
    ) + (
      select count(*)
        from public.council_chapters cc
       where cc.council_id = c.id
         and cc.status = 'proposed' and cc.proposed_by_side = 'council'
    ),
    'other_councils', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', o.name, 'approved', o.council_verified_at is not null
             ) order by o.name), '[]'::jsonb)
        from public.chapters o
       where o.council_school_id = c.council_school_id
         and o.kind = 'council' and o.id <> c.id
    )
  )
  from public.council_reviews r
  join public.chapters c on c.id = r.council_id
  join public.schools s on s.id = c.council_school_id
  left join public.users u on u.id = r.started_by and u.deleted_at is null
  left join public.users d on d.id = r.decided_by and d.deleted_at is null
  left join public.school_members sm
    on sm.user_id = u.id and sm.school_id = c.council_school_id and sm.left_at is null
  where r.council_id = p_council_id;
$$;

revoke all on function public.council_review_facts(uuid) from public, anon, authenticated;
grant execute on function public.council_review_facts(uuid) to service_role;
