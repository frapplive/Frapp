-- A merge never makes someone the owner of their own prospect record (#8602).
--
-- `link_interest_form_namesake` gave the hand-added prospect the sign-up's
-- owner and follow-up where it had none. When the hand-added one is linked to
-- a member, and that member owned the sign-up or was following up with it,
-- they ended up working the record about themself. Those are now left empty,
-- whichever of the two they come from; `rushCompareRows` crosses them out.
-- The rest of the function is as `20261223155246_bid_votes.sql` left it.
--
-- Rollback: run that file's `link_interest_form_namesake` again.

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
  v_self uuid;
  v_follow_up record;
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

  -- A bid vote still to settle on either one ends first: their voters answered
  -- about one prospect, not about both.
  if exists (
    select 1 from public.rush_bid_vote_names n
     where n.candidate_id in (v_form.id, v_manual.id)
       and n.status not in ('closed', 'ended')
  ) then
    return jsonb_build_object('ok', false, 'reason', 'vote_running');
  end if;

  -- The member this prospect turned out to be never works their own record:
  -- not as its owner, nor as the one following up, whose day and note go too.
  v_self := coalesce(v_manual.user_id, v_form.user_id);
  select each.* into v_follow_up
    from (values
      (0, v_manual.follow_up_on, v_manual.follow_up_note, v_manual.follow_up_user_id),
      (1, v_form.follow_up_on, v_form.follow_up_note, v_form.follow_up_user_id)
    ) as each (place, due_on, note, user_id)
   where each.due_on is not null
     and (v_self is null or each.user_id is distinct from v_self)
   order by each.place
   limit 1;

  -- One candidate per PNM in a chapter: free the PNM before it moves.
  update public.rush_candidates set pnm_id = null where id = v_form.id;
  update public.rush_candidates
     set pnm_id = v_form.pnm_id,
         withdrew_at = v_form.withdrew_at,
         user_id = v_self,
         owner_id = coalesce(nullif(owner_id, v_self), nullif(v_form.owner_id, v_self)),
         follow_up_on = v_follow_up.due_on,
         follow_up_note = v_follow_up.note,
         follow_up_user_id = v_follow_up.user_id,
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
  -- One name per prospect in a vote. Where both were in the same one, a result
  -- beats none, and of two the hand-added prospect's stays, as with ratings.
  delete from public.rush_bid_vote_names kept
   using public.rush_bid_vote_names moving
   where kept.candidate_id = v_manual.id and moving.candidate_id = v_form.id
     and moving.vote_id = kept.vote_id
     and kept.result is null and moving.result is not null;
  update public.rush_bid_vote_names n set candidate_id = v_manual.id
   where n.candidate_id = v_form.id
     and not exists (select 1 from public.rush_bid_vote_names kept
                      where kept.vote_id = n.vote_id and kept.candidate_id = v_manual.id);
  update public.interest_form_submissions
     set link_candidate_id = null
   where link_candidate_id = v_manual.id;

  delete from public.rush_candidates where id = v_form.id;

  return jsonb_build_object('ok', true, 'candidate_id', v_manual.id);
end;
$$;
