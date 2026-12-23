-- Recruitment: bids are marked by hand, and joining marks itself (#8823;
-- `spec/behavior/ifc-recruitment.md` § Bids).
--
-- A chapter gives its bids outside Frapp and marks each one here, so
-- `rush_candidates.bid_state` has four values in use: `none`, `extended` (bid
-- given), `accepted` (joined) and `declined` (said no).
--
-- WHAT CHANGES
--
-- 1. `invites.rush_candidate_id`: the prospect an invite was sent from. When
--    it is redeemed, the API marks that prospect joined. Nullable, and set
--    null when the prospect is deleted, so the invite still works.
--
-- 2. `create_emailed_invites` writes it from each invite's JSON. JSON without
--    the key still inserts, with null.
--
-- 3. Seats not used yet: an invite saved for someone who accepted a bid
--    (`rush_candidates.bid_invite_id`) gets that prospect's id, so redeeming
--    it still marks them.
--
-- 4. Two old states: `rescinded` becomes `none` (taken back is not given) and
--    `expired` becomes `extended` (a bid was given), each with the
--    `bid_status` shipped phones read. `bid_expires_at` goes null on every
--    `extended` row: until the new API is live, the old one's hourly
--    `expire_rush_bids` would turn a bid past its day back to `expired`.
--
-- 5. `link_interest_form_namesake` moves the invites sent from the prospect it
--    folds in, so one still out marks the prospect that remains.
--
-- 6. `rush_candidates.withdrew_at`: when they last asked the chapter to stop.
--    `closed_reason` says it only while they are closed, and `pnm_interests`
--    only for someone at a school, so neither outlasts a member's Reopen.
--    Triggers set it with either, and clear it when they sign up again.
--
-- Every other value stays as it was: who, when, notes, reasons, emails and
-- hashes. The check on `bid_state` still allows the two old values, and
-- `expire_rush_bids`, `rush_bid_confirmations` and the columns nothing reads
-- any more stay; dropping them is its own decision.
--
-- The counts of what is about to change are printed first, for the deploy log.
--
-- Promotion: apply before the API that sends `rush_candidate_id`; the API
-- before it keeps working. It writes data (3, 4 and 6). A bid the old API takes
-- back between this and the new API's start stays `rescinded`; check for one
-- once the API is live, and run the first update below again if there is any:
--   select bid_state, count(*) from rush_candidates group by 1;
--   (only none, extended, accepted and declined)
-- Rollback: a forward migration that restores `create_emailed_invites` from
-- 20261210215141_invites_role_id.sql and `link_interest_form_namesake` from
-- 20261221091358, then drops the triggers and functions of 6,
-- `rush_candidates.withdrew_at` and `invites.rush_candidate_id`.
-- Which rows were `rescinded` or `expired`, and the days their bids ran out,
-- come only from a backup (docs/ops/db-rollback-playbook.md).

do $$
declare
  v_states text;
  v_dated bigint;
  v_emails bigint;
  v_seats bigint;
begin
  select coalesce(string_agg(s.bid_state || ' ' || s.n, ', ' order by s.bid_state), 'none')
    into v_states
    from (select bid_state, count(*) as n from public.rush_candidates group by bid_state) s;
  select count(*) into v_dated
    from public.rush_candidates
   where bid_state in ('extended', 'expired') and bid_expires_at is not null;
  select count(*) into v_emails
    from public.rush_bid_confirmations
   where email is not null;
  select count(*) into v_seats
    from public.rush_candidates c
    join public.invites i on i.id = c.bid_invite_id
   where i.used_at is null;
  raise notice 'prospects by bid state: %', v_states;
  raise notice 'bids given with an expiry day to clear: %', v_dated;
  raise notice 'bid confirmations holding an email (left as they are): %', v_emails;
  raise notice 'unused seats to link to their prospect: %', v_seats;
end $$;

-- 1. The prospect an invite was sent from ----------------------------------------

alter table public.invites
  add column if not exists rush_candidate_id uuid
    references public.rush_candidates (id) on delete set null;

comment on column public.invites.rush_candidate_id is
  'The prospect this invite was sent from (#8823): redeeming it marks them joined. Null for every other invite, and once the prospect is deleted.';

create index if not exists invites_rush_candidate_idx
  on public.invites (rush_candidate_id)
  where rush_candidate_id is not null;

-- 2. Emailed invites carry it ----------------------------------------------------

create or replace function public.create_emailed_invites(
  p_chapter_id uuid,
  p_created_by uuid,
  p_invites jsonb,
  p_since timestamptz,
  p_chapter_limit integer,
  p_inviter_limit integer
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_needed integer := jsonb_array_length(p_invites);
  v_chapter timestamptz[];
  v_inviter timestamptz[];
  v_rows jsonb;
begin
  -- Chapter, then sender, in every call: two calls never wait on each other
  -- in opposite orders.
  perform pg_advisory_xact_lock(
    hashtextextended('invite_email_chapter:' || p_chapter_id::text, 0)
  );
  perform pg_advisory_xact_lock(
    hashtextextended('invite_email_sender:' || p_created_by::text, 0)
  );

  select coalesce(array_agg(i.created_at order by i.created_at), '{}')
    into v_chapter
    from public.invites i
   where i.chapter_id = p_chapter_id
     and i.email is not null
     and i.email_failed_at is null
     and i.created_at > p_since;

  select coalesce(array_agg(i.created_at order by i.created_at), '{}')
    into v_inviter
    from public.invites i
   where i.created_by = p_created_by
     and i.email is not null
     and i.email_failed_at is null
     and i.created_at > p_since;

  if cardinality(v_chapter) + v_needed > p_chapter_limit
     or cardinality(v_inviter) + v_needed > p_inviter_limit then
    return jsonb_build_object(
      'outcome', 'over',
      'chapter', to_jsonb(v_chapter),
      'inviter', to_jsonb(v_inviter)
    );
  end if;

  with inserted as (
    insert into public.invites
      (token, chapter_id, role, role_id, expires_at, created_by, email, rush_candidate_id)
    select a.token, p_chapter_id, a.role, a.role_id, a.expires_at, p_created_by, a.email,
           a.rush_candidate_id
      from jsonb_to_recordset(p_invites)
             as a(token text, role text, role_id uuid, expires_at timestamptz, email text,
                  rush_candidate_id uuid)
    returning *
  )
  select coalesce(jsonb_agg(to_jsonb(inserted)), '[]'::jsonb)
    into v_rows
    from inserted;

  return jsonb_build_object('outcome', 'ok', 'invites', v_rows);
end;
$$;

comment on function public.create_emailed_invites(uuid, uuid, jsonb, timestamptz, integer, integer) is
  'Inserts a batch of emailed invites for one chapter and sender when it fits under both daily ceilings, counted under advisory locks; otherwise inserts nothing and answers the counted times (POST /v1/invites/email). Writes role_id since 20261210215141_invites_role_id.sql and rush_candidate_id since 20261223054924_rush_marks_by_hand.sql. See 20261117172019_daily_limits_counted_under_lock.sql.';

-- 3. Seats not used yet ----------------------------------------------------------

update public.invites i
   set rush_candidate_id = c.id
  from public.rush_candidates c
 where c.bid_invite_id = i.id
   and c.chapter_id = i.chapter_id
   and i.used_at is null
   and i.rush_candidate_id is null;

-- 4. The two old states ----------------------------------------------------------

update public.rush_candidates
   set bid_state = 'none', bid_status = 'none'
 where bid_state = 'rescinded';

update public.rush_candidates
   set bid_state = 'extended', bid_status = 'extended'
 where bid_state = 'expired';

update public.rush_candidates
   set bid_expires_at = null
 where bid_state = 'extended' and bid_expires_at is not null;

-- 5. Folding two prospects keeps the invites sent from either --------------------

alter table public.rush_candidates
  add column if not exists withdrew_at timestamptz;

comment on column public.rush_candidates.withdrew_at is
  'When this prospect last withdrew from the chapter or had their information deleted (#8823). It outlasts a member reopening them, and goes when they sign up again. Nobody is sent an invite from a prospect who has one.';

create or replace function public.link_interest_form_namesake(
  p_chapter_id uuid,
  p_candidate_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_form record;
  v_manual record;
  v_link_id uuid;
begin
  select * into v_form
    from public.rush_candidates
   where id = p_candidate_id and chapter_id = p_chapter_id and origin = 'pnm'
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  select s.link_candidate_id into v_link_id
    from public.interest_form_submissions s
   where s.chapter_id = p_chapter_id and s.candidate_id = p_candidate_id
     and s.link_candidate_id is not null
   order by s.created_at desc
   limit 1;
  if v_link_id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_namesake');
  end if;

  -- Still unlinked: no PNM, and no submission points at it. A link at a
  -- chapter with no school carries no PNM, so the submissions are its mark.
  -- The submissions are checked after the lock, in a statement of its own,
  -- so a link that waited on another sees the submissions it moved.
  select * into v_manual
    from public.rush_candidates rc
   where rc.id = v_link_id and rc.chapter_id = p_chapter_id
     and rc.origin = 'manual' and rc.pnm_id is null
   for update;
  if found and exists (
    select 1 from public.interest_form_submissions s where s.candidate_id = v_manual.id
  ) then
    v_manual := null;
  end if;
  if v_manual.id is null then
    -- Gone, or linked to someone else since: the offer is stale.
    update public.interest_form_submissions
       set link_candidate_id = null
     where chapter_id = p_chapter_id and candidate_id = p_candidate_id;
    return jsonb_build_object('ok', false, 'reason', 'no_namesake');
  end if;

  -- A bid given or a join is undone first, so neither is lost by a link.
  if v_form.bid_state in ('extended', 'accepted') then
    return jsonb_build_object('ok', false, 'reason', 'has_bid');
  end if;

  -- One candidate per PNM in a chapter: free the PNM before it moves.
  update public.rush_candidates set pnm_id = null where id = v_form.id;
  update public.rush_candidates
     set pnm_id = v_form.pnm_id,
         withdrew_at = v_form.withdrew_at,
         user_id = coalesce(user_id, v_form.user_id),
         owner_id = coalesce(owner_id, v_form.owner_id),
         follow_up_on = coalesce(follow_up_on, v_form.follow_up_on),
         follow_up_note = case when follow_up_on is null
           then v_form.follow_up_note else follow_up_note end,
         follow_up_user_id = case when follow_up_on is null
           then v_form.follow_up_user_id else follow_up_user_id end,
         last_contact_on = greatest(last_contact_on, v_form.last_contact_on),
         last_contact_by = case
           when v_form.last_contact_on is not null
            and (last_contact_on is null or v_form.last_contact_on > last_contact_on)
           then v_form.last_contact_by else last_contact_by end
   where id = v_manual.id;
  -- Still where every hand add starts: the form prospect's progress counts.
  update public.rush_candidates rc
     set stage = v_form.stage, closed_reason = v_form.closed_reason
   where rc.id = v_manual.id
     and exists (select 1 from public.rush_stages s
                  where s.chapter_id = p_chapter_id and s.key = rc.stage
                    and s.category = 'new');

  insert into public.rush_candidate_tags (candidate_id, tag_id, chapter_id, created_at)
  select v_manual.id, t.tag_id, t.chapter_id, t.created_at
    from public.rush_candidate_tags t where t.candidate_id = v_form.id
  on conflict do nothing;
  insert into public.rush_candidate_ratings (candidate_id, chapter_id, rater_id, rating, created_at, updated_at)
  select v_manual.id, r.chapter_id, r.rater_id, r.rating, r.created_at, r.updated_at
    from public.rush_candidate_ratings r where r.candidate_id = v_form.id
  on conflict do nothing;
  insert into public.rush_candidate_votes (candidate_id, chapter_id, voter_id, created_at)
  select v_manual.id, v.chapter_id, v.voter_id, v.created_at
    from public.rush_candidate_votes v where v.candidate_id = v_form.id
  on conflict do nothing;
  update public.rush_candidate_notes set candidate_id = v_manual.id
   where candidate_id = v_form.id;
  update public.rush_candidate_contacts set candidate_id = v_manual.id
   where candidate_id = v_form.id;
  update public.interest_form_submissions
     set candidate_id = v_manual.id, link_candidate_id = null
   where candidate_id = v_form.id;
  update public.invites set rush_candidate_id = v_manual.id
   where rush_candidate_id = v_form.id;
  update public.interest_form_submissions
     set link_candidate_id = null
   where link_candidate_id = v_manual.id;

  delete from public.rush_candidates where id = v_form.id;

  return jsonb_build_object('ok', true, 'candidate_id', v_manual.id);
end;
$$;

-- 6. Who asked the chapter to stop -----------------------------------------------

create or replace function public.rush_candidate_withdrew()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.withdrew_at := now();
  return new;
end;
$$;

drop trigger if exists rush_candidate_withdrew on public.rush_candidates;
create trigger rush_candidate_withdrew
  before update of closed_reason on public.rush_candidates
  for each row
  when (new.closed_reason in ('withdrew', 'deleted_info')
        and new.closed_reason is distinct from old.closed_reason)
  execute function public.rush_candidate_withdrew();

-- One the chapter had closed for its own reason keeps that reason when they
-- withdraw, so only their interest says so. Signing up again, on the chapter's
-- form or their council's, puts the interest back.
create or replace function public.pnm_interest_withdrew()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.rush_candidates
     set withdrew_at = new.withdrawn_at
   where pnm_id = new.pnm_id and chapter_id = new.chapter_id;
  return null;
end;
$$;

drop trigger if exists pnm_interest_withdrew on public.pnm_interests;
create trigger pnm_interest_withdrew
  after update of withdrawn_at on public.pnm_interests
  for each row
  when (new.withdrawn_at is distinct from old.withdrawn_at)
  execute function public.pnm_interest_withdrew();

-- At a chapter with no school there is no interest, only the form's submission.
create or replace function public.interest_form_signed_up_again()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.rush_candidates
     set withdrew_at = null
   where id = new.candidate_id and withdrew_at is not null;
  return null;
end;
$$;

drop trigger if exists interest_form_signed_up_again on public.interest_form_submissions;
create trigger interest_form_signed_up_again
  after insert on public.interest_form_submissions
  for each row
  when (new.candidate_id is not null)
  execute function public.interest_form_signed_up_again();

revoke all on function public.rush_candidate_withdrew() from public, anon, authenticated;
revoke all on function public.pnm_interest_withdrew() from public, anon, authenticated;
revoke all on function public.interest_form_signed_up_again() from public, anon, authenticated;

update public.rush_candidates rc
   set withdrew_at = coalesce(
         (select max(i.withdrawn_at) from public.pnm_interests i
           where i.pnm_id = rc.pnm_id and i.chapter_id = rc.chapter_id),
         now())
 where rc.withdrew_at is null
   and (rc.closed_reason in ('withdrew', 'deleted_info')
        or exists (select 1 from public.pnm_interests i
                    where i.pnm_id = rc.pnm_id and i.chapter_id = rc.chapter_id
                      and i.withdrawn_at is not null));
