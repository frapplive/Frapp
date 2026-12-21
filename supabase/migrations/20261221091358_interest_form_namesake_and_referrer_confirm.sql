-- Interest form: the chapter confirms a namesake link or a referrer match
-- (#5985, item 2; `spec/behavior/ifc-recruitment.md` § What a submission
-- does, 3, and § Fields, "Who referred you?"; `rush:add` in § Permission map).
--
-- * `link_interest_form_namesake` folds the form-created candidate into the
--   hand-added one of the same name the submission offered: the hand-added
--   row gains the PNM (`pnm_id`), every submission, tag, note, rating, vote
--   and logged contact moves to it (a tag, rating or vote it already has
--   wins), and the form-created row is deleted. The hand-added row keeps its
--   own owner, follow-up and stage, taking the form one's where it has none
--   (a stage only while its own is a New one), and the later last contact.
--   A form row whose bid is live (extended or accepted) is refused
--   (`has_bid`): it is rescinded first, which `rush:manage` does, never lost
--   by a link. Every
--   other offer of that hand-added row is cleared, since it is linked now.
--   "Linked" is a PNM on the row or a submission pointing at it: at a
--   chapter with no school a link carries no PNM.
--   One transaction, both rows locked.
-- * `interest_form_submissions` gains `referrer_confirmed_at` and
--   `referrer_confirmed_by`: the member who confirmed that the "Who referred
--   you?" text names `referrer_user_id`. Dismissing a match clears
--   `referrer_user_id` and keeps the text.
--
-- Promotion: apply before the API that calls the function. Writes no
-- existing rows. Check: select count(*) from interest_form_submissions
-- where referrer_confirmed_at is not null;
-- Rollback: a forward migration that drops link_interest_form_namesake(uuid,
-- uuid) and the two columns.

alter table public.interest_form_submissions
  add column if not exists referrer_confirmed_at timestamptz,
  add column if not exists referrer_confirmed_by uuid references public.users(id) on delete set null;

create index if not exists idx_interest_form_submissions_referrer_confirmed_by
  on public.interest_form_submissions (referrer_confirmed_by)
  where referrer_confirmed_by is not null;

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

  -- A live bid is the chapter's word to the PNM: rescinded, declined or run
  -- out first. A closed one (no state returns to 'none') doesn't block.
  if v_form.bid_state in ('extended', 'accepted') then
    return jsonb_build_object('ok', false, 'reason', 'has_bid');
  end if;

  -- One candidate per PNM in a chapter: free the PNM before it moves.
  update public.rush_candidates set pnm_id = null where id = v_form.id;
  update public.rush_candidates
     set pnm_id = v_form.pnm_id,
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
  update public.interest_form_submissions
     set link_candidate_id = null
   where link_candidate_id = v_manual.id;

  delete from public.rush_candidates where id = v_form.id;

  return jsonb_build_object('ok', true, 'candidate_id', v_manual.id);
end;
$$;
revoke all on function public.link_interest_form_namesake(uuid, uuid) from public, anon, authenticated;
grant execute on function public.link_interest_form_namesake(uuid, uuid) to service_role;
