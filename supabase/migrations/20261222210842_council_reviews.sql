-- Councils: the Frapp team checks each one (#8756, epic #5833;
-- `spec/architecture/school-layer.md` § 5.3 "Who checks a council").
--
-- `chapters.council_verified_at` has existed since 20261124203152 and nothing
-- set it, so no council could use its candidate list and nobody was told one
-- was waiting.
--
-- * `council_reviews`: one row per council. `status` is where it stands:
--   `waiting` on the Frapp team, `asked` (the team wants more to go on, and
--   the council answers), or `approved`. The council's own column stays the
--   one every other read uses; this row is how it gets there.
-- * A trigger opens the row with the council, so no council exists without
--   one, whatever creates it.
-- * The email each status owes is owed on the row (`mail_due_at`), not sent
--   and forgotten: `waiting` owes the team its Review email, `asked` and
--   `approved` owe the person who started the council theirs. The API sends
--   at once, and its sweep sends what didn't go. A council still waiting is
--   mailed to the team again every three days until someone answers.
-- * The Review email's link carries a token; the row holds its hash
--   (`link_hash`), the newest email's only.
-- * `open_council_review_link` reads what the link is about, and
--   `decide_council_review` approves or asks for more, in one transaction
--   with the council's own columns. Both refuse someone who is in the council.
--
-- Posture: RLS on with no policy and no client grant; the API reaches the
-- table and the functions through the service role.
--
-- Promotion: apply before the API that calls these. It writes one row per
-- council there already is, due at once: those councils are waiting too, and
-- nobody was told. Check:
--   select status, count(*) from council_reviews group by status;
-- Rollback: a forward migration that drops trigger
-- chapters_open_council_review on public.chapters, then functions
-- open_council_review(), claim_council_review_mail(integer, uuid),
-- open_council_review_link(text, uuid),
-- decide_council_review(text, uuid, text), council_review_insider(uuid, uuid)
-- and council_review_facts(uuid), then the table, once no deployed
-- API reads them. `chapters.council_verified_at` keeps what was decided.

create table if not exists public.council_reviews (
  council_id      uuid primary key references public.chapters(id) on delete cascade,
  status          text not null default 'waiting'
                  constraint council_reviews_status_check
                  check (status in ('waiting', 'asked', 'approved')),
  started_by      uuid references public.users(id) on delete set null,
  started_title   text
                  constraint council_reviews_started_title_len
                  check (started_title is null or char_length(btrim(started_title)) between 1 and 80),
  reference       text
                  constraint council_reviews_reference_len
                  check (reference is null or char_length(btrim(reference)) between 1 and 300),
  proof           text
                  constraint council_reviews_proof_len
                  check (proof is null or char_length(btrim(proof)) between 1 and 300),
  link_hash       text,
  link_expires_at timestamptz,
  decided_by      uuid references public.users(id) on delete set null,
  decided_at      timestamptz,
  mail_due_at     timestamptz,
  mail_attempts   smallint not null default 0,
  created_at      timestamptz not null default now()
);

create unique index if not exists council_reviews_link_hash_key
  on public.council_reviews (link_hash) where link_hash is not null;
create index if not exists idx_council_reviews_mail_due
  on public.council_reviews (mail_due_at) where mail_due_at is not null;
create index if not exists idx_council_reviews_started_by
  on public.council_reviews (started_by) where started_by is not null;
create index if not exists idx_council_reviews_decided_by
  on public.council_reviews (decided_by) where decided_by is not null;

alter table public.council_reviews enable row level security;
revoke all on table public.council_reviews from anon, authenticated;

comment on table public.council_reviews is
  'The Frapp team''s check of each council (#8756): waiting, asked or approved, and the email that status still owes. API only (RLS on, no policy).';
comment on column public.council_reviews.reference is
  'The council''s website or Instagram, as the person who started it gave it.';
comment on column public.council_reviews.proof is
  'What the council sent after the team asked for more: its page on the school''s site or its advisor''s email.';
comment on column public.council_reviews.link_hash is
  'SHA-256 of the newest Review email''s token. An older email''s link stops working.';
comment on column public.council_reviews.mail_due_at is
  'When the email this status owes goes next. Null: nothing owed.';

-- Every council opens its own row ------------------------------------------------

-- Due five minutes on, so the API's own send, which knows the title and the
-- website by then, goes first and the sweep only picks up one that died.
create or replace function public.open_council_review()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.council_reviews (council_id, status, started_by, mail_due_at)
  values (
    new.id,
    case when new.council_verified_at is null then 'waiting' else 'approved' end,
    new.legal_accepted_by,
    case when new.council_verified_at is null then now() + interval '5 minutes' end
  )
  on conflict (council_id) do nothing;
  return null;
end;
$$;

revoke all on function public.open_council_review() from public, anon, authenticated;

drop trigger if exists chapters_open_council_review on public.chapters;
create trigger chapters_open_council_review
  after insert on public.chapters
  for each row when (new.kind = 'council')
  execute function public.open_council_review();

insert into public.council_reviews (council_id, status, started_by, mail_due_at, created_at)
select c.id,
       case when c.council_verified_at is null then 'waiting' else 'approved' end,
       c.legal_accepted_by,
       case when c.council_verified_at is null then now() end,
       c.created_at
  from public.chapters c
 where c.kind = 'council'
on conflict (council_id) do nothing;

-- What a review says ---------------------------------------------------------------

-- One read for the email and the page, so they can't tell the team two
-- different things. `started_by_email` is the school address the person
-- proved, which is also where their emails go; null once they left the
-- school or deleted their account.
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

-- The emails that are due, each claimed for one try ----------------------------------

-- With `p_council_id`, that council's first try, whatever its time: the API's
-- own send right after a step, unless the sweep already has it. Otherwise
-- every one that is due. A claim pushes the
-- next try back (30 minutes, doubling, a day at most), so a replica that
-- dies mid-send leaves the email owed. The person who started the council is
-- tried six times; the team until it goes, since a council nobody heard of
-- waits for ever.
create or replace function public.claim_council_review_mail(
  p_limit integer,
  p_council_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_claimed jsonb;
begin
  with due as (
    select r.council_id
      from public.council_reviews r
     where r.mail_due_at is not null
       and (r.status = 'waiting' or r.mail_attempts < 6)
       and case
             when p_council_id is null then r.mail_due_at <= now()
             else r.council_id = p_council_id and r.mail_attempts = 0
           end
     order by r.mail_due_at
     limit greatest(p_limit, 0)
     for update of r skip locked
  ), bumped as (
    update public.council_reviews r
       set mail_attempts = r.mail_attempts + 1,
           mail_due_at = now() + least(
             interval '30 minutes' * power(2, least(r.mail_attempts, 10)),
             interval '1 day'
           )
      from due
     where r.council_id = due.council_id
    returning r.council_id, r.mail_attempts
  )
  select coalesce(jsonb_agg(
           public.council_review_facts(b.council_id)
             || jsonb_build_object('attempts', b.mail_attempts)
         ), '[]'::jsonb)
    into v_claimed
    from bumped b;
  return v_claimed;
end;
$$;

revoke all on function public.claim_council_review_mail(integer, uuid) from public, anon, authenticated;
grant execute on function public.claim_council_review_mail(integer, uuid) to service_role;

-- The team's page and its answer --------------------------------------------------------

-- Whether someone is in the council, or started it, and so can't vouch for it.
create or replace function public.council_review_insider(
  p_council_id uuid,
  p_actor      uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.council_reviews r
     where r.council_id = p_council_id and r.started_by = p_actor
  ) or exists (
    select 1 from public.members m
     where m.chapter_id = p_council_id and m.user_id = p_actor
  );
$$;

revoke all on function public.council_review_insider(uuid, uuid) from public, anon, authenticated;

-- What a live link is about. Reasons: `not_found` and `own_council`, as below.
create or replace function public.open_council_review_link(
  p_link_hash text,
  p_actor     uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_council uuid;
begin
  select council_id into v_council
    from public.council_reviews
   where link_hash = p_link_hash and link_expires_at > now();
  if v_council is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if public.council_review_insider(v_council, p_actor) then
    return jsonb_build_object('ok', false, 'reason', 'own_council');
  end if;
  return jsonb_build_object('ok', true, 'review', public.council_review_facts(v_council));
end;
$$;

revoke all on function public.open_council_review_link(text, uuid) from public, anon, authenticated;
grant execute on function public.open_council_review_link(text, uuid) to service_role;

-- `approve` or `ask`. Reasons: `not_found` (no such link, or it expired),
-- `own_council` (the person is in the council, so they can't vouch for it),
-- `already_approved`, and `already_asked` (the council hasn't answered yet;
-- approving still works).
create or replace function public.decide_council_review(
  p_link_hash text,
  p_actor     uuid,
  p_decision  text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_review public.council_reviews;
begin
  if p_decision not in ('approve', 'ask') then
    raise exception 'unknown council review decision %', p_decision;
  end if;

  select * into v_review
    from public.council_reviews
   where link_hash = p_link_hash and link_expires_at > now()
   for update;
  if v_review.council_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if public.council_review_insider(v_review.council_id, p_actor) then
    return jsonb_build_object('ok', false, 'reason', 'own_council');
  end if;
  if v_review.status = 'approved' then
    return jsonb_build_object('ok', false, 'reason', 'already_approved');
  end if;

  if p_decision = 'ask' then
    if v_review.status = 'asked' then
      return jsonb_build_object('ok', false, 'reason', 'already_asked');
    end if;
    update public.council_reviews
       set status = 'asked', decided_by = p_actor, decided_at = now(),
           mail_due_at = now(), mail_attempts = 0
     where council_id = v_review.council_id;
  else
    update public.council_reviews
       set status = 'approved', decided_by = p_actor, decided_at = now(),
           mail_due_at = now(), mail_attempts = 0
     where council_id = v_review.council_id;
    update public.chapters
       set council_verified_at = now(), council_verified_by = p_actor
     where id = v_review.council_id and kind = 'council';
  end if;

  return jsonb_build_object('ok', true, 'council_id', v_review.council_id);
end;
$$;

revoke all on function public.decide_council_review(text, uuid, text) from public, anon, authenticated;
grant execute on function public.decide_council_review(text, uuid, text) to service_role;
