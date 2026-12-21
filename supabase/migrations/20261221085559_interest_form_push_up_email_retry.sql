-- Interest form: a push-up email that didn't go out is tried again (#5985,
-- item 6; `spec/behavior/ifc-recruitment.md` § Before the chapter's council
-- link is accepted). Until now `InterestFormService.pushUpChapter` only
-- logged a failed send, and the PNM never heard their details went to the
-- council.
--
-- * `pnm_interests` gains `push_up_email_due_at` (null: nothing owed) and
--   `push_up_email_attempts`. `push_up_chapter_form_interests` marks each
--   newly listed PNM's interest as owed, counting the API's own send right
--   after it as the first try, and next due 30 minutes on.
-- * `claim_push_up_emails` hands the API's sweep the owed emails that are
--   due, each claimed once under `for update skip locked` (one replica sends
--   each), its count raised and its next try pushed back (30 minutes, then 1,
--   2, 4 and 8 hours). After the sixth try it is no longer claimed: the row
--   keeps `push_up_email_due_at` set with six attempts, the record that it
--   never went. The API clears `push_up_email_due_at` when a send succeeds.
--
-- Promotion: apply before the API that calls `claim_push_up_emails`; an older
-- API never reads the columns and its pushes still mark them (no email is
-- re-sent until the new API runs). Writes no existing rows. Check:
--   select count(*) from pnm_interests where push_up_email_due_at is not null;
-- Rollback: a forward migration that restores the 20261125005308 body of
-- push_up_chapter_form_interests, drops claim_push_up_emails(integer), and
-- drops the two columns and their index.

alter table public.pnm_interests
  add column if not exists push_up_email_due_at timestamptz,
  add column if not exists push_up_email_attempts smallint not null default 0;

create index if not exists idx_pnm_interests_push_up_email_due
  on public.pnm_interests (push_up_email_due_at)
  where push_up_email_due_at is not null;

create or replace function public.push_up_chapter_form_interests(p_chapter_id uuid)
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
         and p.merged_into_id is null
         and p.school_id = v_school.school_id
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
        update public.pnm_interests
           set push_up_email_due_at = now() + interval '30 minutes',
               push_up_email_attempts = 1
         where id = v_interest.id;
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
revoke all on function public.push_up_chapter_form_interests(uuid) from public, anon, authenticated;
grant execute on function public.push_up_chapter_form_interests(uuid) to service_role;

-- The owed push-up emails that are due, claimed: each comes back once per
-- try, with what the email says (the chapter and the council by name).
create or replace function public.claim_push_up_emails(p_limit integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_claimed jsonb;
begin
  with due as (
    select i.id
      from public.pnm_interests i
     where i.push_up_email_due_at is not null
       and i.push_up_email_due_at <= now()
       and i.push_up_email_attempts < 6
       and i.withdrawn_at is null
     order by i.push_up_email_due_at
     limit greatest(p_limit, 0)
     for update of i skip locked
  ), bumped as (
    update public.pnm_interests i
       set push_up_email_attempts = i.push_up_email_attempts + 1,
           push_up_email_due_at = now()
             + interval '30 minutes' * power(2, i.push_up_email_attempts - 1)
      from due
     where i.id = due.id
    returning i.id, i.pnm_id, i.chapter_id, i.registration_id, i.push_up_email_attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'interest_id', b.id,
           'pnm_id', b.pnm_id,
           'chapter_id', b.chapter_id,
           'email', p.school_email,
           'first_name', p.first_name,
           'chapter_name', ch.name,
           'council_name', co.name,
           'attempts', b.push_up_email_attempts
         )), '[]'::jsonb)
    into v_claimed
    from bumped b
    join public.pnms p on p.id = b.pnm_id
    join public.chapters ch on ch.id = b.chapter_id
    left join public.pnm_council_registrations r on r.id = b.registration_id
    left join public.chapters co on co.id = r.council_id;
  return v_claimed;
end;
$$;
revoke all on function public.claim_push_up_emails(integer) from public, anon, authenticated;
grant execute on function public.claim_push_up_emails(integer) to service_role;
