-- Free months for bringing a chapter in (#8877).
--
-- `chapter_referrals` says which chapter brought a new one in. `plan_credits`
-- holds every free month a chapter was given and why. A credit is only the
-- record: the API moves the date of the chapter's Stripe subscription once
-- for each, and Stripe's date is the one that counts.
--
-- What makes a new chapter up and running is not here. The API passes it in,
-- from a private setting.
--
-- Promotion: before the API that reads it. Nothing reads these yet, and no
-- data is written.
-- Check:
--   select count(*) from public.chapter_referrals;
--   select count(*) from public.plan_credits;
-- Rollback: a forward migration that drops both functions and both tables,
-- after the API that uses them is gone. Months already given stay in Stripe.

create table if not exists public.chapter_referrals (
  -- A chapter is brought in once, by one chapter.
  new_chapter_id uuid primary key references public.chapters (id) on delete cascade,
  from_chapter_id uuid not null references public.chapters (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- When both got their months.
  earned_at timestamptz,
  constraint chapter_referrals_two_chapters check (new_chapter_id <> from_chapter_id)
);

create index if not exists idx_chapter_referrals_from
  on public.chapter_referrals (from_chapter_id);
create index if not exists idx_chapter_referrals_waiting
  on public.chapter_referrals (created_at) where earned_at is null;

comment on table public.chapter_referrals is
  'Which chapter brought a new one in, and when both got their free months (#8877). API only.';

create table if not exists public.plan_credits (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  months smallint not null check (months between 1 and 12),
  -- `brought`: it brought the other chapter in. `was_brought`: the other way.
  reason text not null check (reason in ('brought', 'was_brought')),
  other_chapter_id uuid references public.chapters (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Held by the replica that is moving Stripe's date, for a few minutes.
  claimed_at timestamptz,
  applied_at timestamptz,
  -- The last day the plan was active through once it was applied.
  active_through date,
  -- When the officers were told.
  told_at timestamptz,
  constraint plan_credits_once unique (chapter_id, reason, other_chapter_id)
);

create index if not exists idx_plan_credits_other
  on public.plan_credits (other_chapter_id) where other_chapter_id is not null;
create index if not exists idx_plan_credits_open
  on public.plan_credits (created_at) where applied_at is null or told_at is null;

comment on table public.plan_credits is
  'Free months a chapter was given, one row each with its reason (#8877). Stripe holds the date they move. API only.';

alter table public.chapter_referrals enable row level security;
alter table public.plan_credits enable row level security;

-- Records who brought a new chapter in, off the address in the link it came
-- by. False for a link that names no chapter that can earn: a council, a
-- chapter that never pays, or itself.
create or replace function public.record_chapter_referral(
  p_new_chapter uuid,
  p_slug text
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_from uuid;
begin
  select c.id into v_from
    from public.tenant_slugs s
    join public.chapters c on c.id = s.chapter_id
   where s.slug = lower(p_slug)
     and c.id <> p_new_chapter
     and c.kind = 'chapter'
     and c.billing_start in ('founding', 'new');
  if v_from is null or not exists (
    select 1 from public.chapters c
     where c.id = p_new_chapter
       and c.kind = 'chapter'
       and c.billing_start in ('founding', 'new')
  ) then
    return false;
  end if;
  insert into public.chapter_referrals (new_chapter_id, from_chapter_id)
  values (p_new_chapter, v_from)
  on conflict (new_chapter_id) do nothing;
  return true;
end;
$$;

comment on function public.record_chapter_referral(uuid, text) is
  'Records which chapter brought a new one in, by its slug (#8877).';

-- Gives both chapters their months for every new chapter that is up and
-- running by the numbers the API passes. Nobody counts who is also in the
-- chapter that brought it in, or in another one it already earned with. Past
-- the yearly limit the one that brought it in gets none and the new one still
-- gets its own. Returns how many it settled.
create or replace function public.settle_chapter_referrals(
  p_members integer,
  p_weeks integer,
  p_months integer,
  p_yearly integer
)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_row record;
  v_people uuid[];
  v_settled integer := 0;
begin
  -- One caller at a time, so two chapters settled together can't both read
  -- the same room under the yearly limit.
  if not pg_try_advisory_xact_lock(hashtextextended('settle_chapter_referrals', 0)) then
    return 0;
  end if;

  for v_row in
    select r.new_chapter_id, r.from_chapter_id
      from public.chapter_referrals r
     where r.earned_at is null
     order by r.created_at, r.new_chapter_id
  loop
    select coalesce(array_agg(m.user_id), '{}') into v_people
      from public.members m
     where m.chapter_id = v_row.new_chapter_id
       and not exists (
         select 1 from public.members o
          where o.user_id = m.user_id
            and (
              o.chapter_id = v_row.from_chapter_id
              or o.chapter_id in (
                select e.new_chapter_id from public.chapter_referrals e
                 where e.from_chapter_id = v_row.from_chapter_id
                   and e.earned_at is not null
              )
            )
       );
    if cardinality(v_people) < p_members then
      continue;
    end if;
    if (
      select count(distinct date_trunc('week', msg.created_at at time zone 'America/New_York'))
        from public.chat_channels ch
        join public.chat_messages msg on msg.channel_id = ch.id
       where ch.chapter_id = v_row.new_chapter_id
         -- One brought over from Discord was never posted here.
         and msg.external_message_id is null
         and msg.sender_id = any (v_people)
    ) < p_weeks then
      continue;
    end if;

    insert into public.plan_credits (chapter_id, months, reason, other_chapter_id)
    values (v_row.new_chapter_id, p_months, 'was_brought', v_row.from_chapter_id)
    on conflict on constraint plan_credits_once do nothing;

    if (
      select coalesce(sum(c.months), 0) from public.plan_credits c
       where c.chapter_id = v_row.from_chapter_id
         and c.reason = 'brought'
         and c.created_at > now() - interval '1 year'
    ) + p_months <= p_yearly then
      insert into public.plan_credits (chapter_id, months, reason, other_chapter_id)
      values (v_row.from_chapter_id, p_months, 'brought', v_row.new_chapter_id)
      on conflict on constraint plan_credits_once do nothing;
    end if;

    update public.chapter_referrals
       set earned_at = now()
     where new_chapter_id = v_row.new_chapter_id;
    v_settled := v_settled + 1;
  end loop;
  return v_settled;
end;
$$;

comment on function public.settle_chapter_referrals(integer, integer, integer, integer) is
  'Gives both chapters their free months once a new chapter is up and running (#8877).';

revoke all on table public.chapter_referrals from public;
revoke all on table public.plan_credits from public;
revoke execute on function public.record_chapter_referral(uuid, text) from public;
revoke execute on function public.settle_chapter_referrals(integer, integer, integer, integer) from public;
grant execute on function public.record_chapter_referral(uuid, text) to service_role;
grant execute on function public.settle_chapter_referrals(integer, integer, integer, integer) to service_role;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table public.chapter_referrals from anon;
    revoke all on table public.plan_credits from anon;
    revoke execute on function public.record_chapter_referral(uuid, text) from anon;
    revoke execute on function public.settle_chapter_referrals(integer, integer, integer, integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table public.chapter_referrals from authenticated;
    revoke all on table public.plan_credits from authenticated;
    revoke execute on function public.record_chapter_referral(uuid, text) from authenticated;
    revoke execute on function public.settle_chapter_referrals(integer, integer, integer, integer) from authenticated;
  end if;
end
$$;
