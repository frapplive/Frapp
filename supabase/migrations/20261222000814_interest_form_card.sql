-- Interest form: the optional chat card (#5985, item 3;
-- `spec/behavior/ifc-recruitment.md` § What a submission does, 5).
--
-- * `rush_settings.card_channel_warned_at`: when holders of `rush:manage`
--   were told that the card channel is no longer private enough, so they are
--   told once. The API claims it with a conditional update and clears it when
--   the channel is picked again.
-- * A partial index on the interest-form cards (`kind = 'rush'` with
--   `from_interest_form`) by candidate, for the rewrite below.
-- * `withdraw_interest_form`, redefined: "Delete my information everywhere"
--   renames a form-made candidate "Withdrawn prospect", and now rewrites the
--   name on every interest-form card of the address's candidates too (the
--   payload's `display_name` and the fallback `content`), with the moderation
--   copy of a reported card and the in-app notifications written from the
--   card (`notifications.chat_message_id`, #4418) re-synced. The same in-place rewrite `anonymize_user` does
--   to cards (`spec/behavior/data-retention.md` § Individual account
--   deletion). The rest of the function is unchanged.
-- * A trigger keeps a card on its submission's candidate: when a submission
--   moves to another candidate (`link_interest_form_namesake` folds the form
--   one into a hand-added namesake and deletes it), the cards move with it,
--   dedupe key included, so the rewrite above still finds them and a repeat
--   submission posts no second card.
--
-- Promotion: apply before the API that posts the card. Writes no existing
-- rows. Check: select count(*) from rush_settings
-- where card_channel_warned_at is not null;
-- Rollback: a forward migration that drops the column, the index and the
-- trigger and its function, and restores `withdraw_interest_form` from 20261125005308.

alter table public.rush_settings
  add column if not exists card_channel_warned_at timestamptz;

create index if not exists chat_messages_interest_form_card_idx
  on public.chat_messages ((payload ->> 'candidate_id'))
  where kind = 'rush' and payload ? 'from_interest_form';

create or replace function public.interest_form_cards_follow_candidate()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- The dedupe key (`interest-form:<candidate>`) moves too, so a repeat
  -- submission after the link finds this card rather than posting a second.
  -- Where the channel somehow holds that key already, the key stays: a link
  -- must never fail on a card.
  update public.chat_messages m
     set payload = jsonb_set(m.payload, '{candidate_id}', to_jsonb(new.candidate_id::text)),
         client_message_id = case
           when m.client_message_id = 'interest-form:' || old.candidate_id
            and not exists (
              select 1 from public.chat_messages x
               where x.channel_id = m.channel_id and x.sender_id = m.sender_id
                 and x.client_message_id = 'interest-form:' || new.candidate_id)
           then 'interest-form:' || new.candidate_id
           else m.client_message_id
         end
   where m.kind = 'rush'
     and m.payload ? 'from_interest_form'
     and m.payload ->> 'candidate_id' = old.candidate_id::text;
  return null;
end;
$$;

revoke all on function public.interest_form_cards_follow_candidate() from public, anon, authenticated;

drop trigger if exists interest_form_cards_follow_candidate on public.interest_form_submissions;
create trigger interest_form_cards_follow_candidate
  after update of candidate_id on public.interest_form_submissions
  for each row
  when (old.candidate_id is not null and new.candidate_id is not null
        and old.candidate_id is distinct from new.candidate_id)
  execute function public.interest_form_cards_follow_candidate();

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
  v_renamed text[];
  v_reason text;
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

  if p_scope = 'chapter' then
    v_reason := 'withdrew';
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
  else
    v_reason := 'deleted_info';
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

    -- Their interest-form cards (#5985) say "Withdrawn prospect", whichever
    -- candidate they are on now: a card is the form's, so the name on it is
    -- what the PNM gave. The text is the server's own sentence, written again
    -- (`interestFormCardContent`), and so is each in-app notification the
    -- push worker wrote from it, whose body is that text (#4418). The apps
    -- draw a card's stored "Withdrawn prospect" over the live candidate's
    -- name, which a hand-added namesake keeps.
    v_renamed := (select array_agg(id::text) from unnest(v_candidates) as id);
    with rewritten as (
      update public.chat_messages
         set payload = jsonb_set(payload, '{display_name}', to_jsonb('Withdrawn prospect'::text)),
             content = 'Withdrawn prospect filled in the interest form'
       where kind = 'rush'
         and payload ? 'from_interest_form'
         and payload ->> 'candidate_id' = any(coalesce(v_renamed, '{}'))
      returning id
    )
    update public.notifications n
       set body = 'Withdrawn prospect filled in the interest form'
      from rewritten
     where n.chat_message_id = rewritten.id;
    update public.chat_message_reports r
       set reported_content = m.content
      from public.chat_messages m
     where r.message_id = m.id
       and m.kind = 'rush'
       and m.payload ? 'from_interest_form'
       and m.payload ->> 'candidate_id' = any(coalesce(v_renamed, '{}'));

    delete from public.interest_form_submissions
     where email = v_sub.email and (pnm_id is null or pnm_id = v_sub.pnm_id);
    if v_pnm is not null then
      perform public.delete_pnm(v_pnm);
    end if;
  end if;

  -- Into each chapter's first Closed stage (the default's key is `closed`).
  update public.rush_candidates rc
     set stage = coalesce(
           (select st.key from public.rush_stages st
             where st.chapter_id = rc.chapter_id and st.category = 'closed'
             order by st.position limit 1),
           'closed'),
         closed_reason = v_reason
   where rc.id = any(coalesce(v_candidates, '{}'));

  return jsonb_build_object(
    'ok', true,
    'candidates', coalesce(array_length(v_candidates, 1), 0)
  );
end;
$$;

revoke all on function public.withdraw_interest_form(text, text) from public, anon, authenticated;
grant execute on function public.withdraw_interest_form(text, text) to service_role;
