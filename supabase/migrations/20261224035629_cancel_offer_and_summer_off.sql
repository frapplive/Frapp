-- Canceling, the half price month and summer off (#8877).
--
-- `chapters` gets three more copies of what its Stripe subscription says: when
-- a summer off begins, whether the next charge is the half price one, and when
-- the chapter last took that offer. The last one outlives the subscription, so
-- canceling and coming back doesn't earn another.
--
-- `plan_cancellations` holds what an officer said on the cancel screen, taking
-- the offer there (`offer_taken`) instead of canceling included. It names no
-- person. `emailed_at` is the claim on the email to Frapp's team.
--
-- Promotion: before the API that reads it. A patch without the new keys leaves
-- the columns alone, and the API running now ignores the new key in
-- `get_request_context`. `alter table` locks `chapters` briefly.
-- Check: select count(*) from public.plan_cancellations;
-- Rollback: a forward migration that puts back `apply_subscription_webhook`
-- from 20261223231621 and `get_request_context` from 20261224011701, then
-- drops the columns and the table, after the API that uses them is gone.

alter table public.chapters
  add column if not exists summer_off_from timestamptz,
  add column if not exists half_off_next boolean not null default false,
  add column if not exists half_off_at timestamptz;

comment on column public.chapters.summer_off_from is
  'When the summer off a monthly chapter took begins or began. It runs to August 1 of that year.';
comment on column public.chapters.half_off_next is
  'Whether the next charge is the half price one.';
comment on column public.chapters.half_off_at is
  'When the chapter last took the half price month. Kept after the subscription ends.';

create table if not exists public.plan_cancellations (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  reason text
    check (reason in ('too_expensive', 'not_using', 'missing_something', 'switching')),
  comment text check (char_length(comment) <= 500),
  offer_taken text check (offer_taken in ('half_off', 'summer_off')),
  created_at timestamptz not null default now(),
  emailed_at timestamptz
);

create index if not exists plan_cancellations_chapter_id_idx
  on public.plan_cancellations (chapter_id);

comment on table public.plan_cancellations is
  'What an officer said on the cancel screen, one row each time (#8877). API only.';

alter table public.plan_cancellations enable row level security;
revoke all on table public.plan_cancellations from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table public.plan_cancellations from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table public.plan_cancellations from authenticated;
  end if;
end
$$;

create or replace function apply_subscription_webhook(
  p_chapter_id uuid,
  p_event_at timestamptz,
  p_patch jsonb
)
returns table (
  applied chapters,
  previous_subscription_status text
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_chapter chapters;
  v_previous text;
begin
  if p_event_at is null then
    raise exception 'apply_subscription_webhook: p_event_at is required';
  end if;

  -- Null patch is an empty patch: advance the mark, change no other columns.
  p_patch := coalesce(p_patch, '{}'::jsonb);

  select c.subscription_status
    into v_previous
    from chapters c
   where c.id = p_chapter_id
   for update;

  if not found then
    return;
  end if;

  update chapters
     set last_stripe_webhook_at = p_event_at,
         subscription_status = case
           when p_patch ? 'subscription_status'
             then p_patch->>'subscription_status'
           when jsonb_typeof(p_patch->'activate_if') = 'array'
            and subscription_status in (
              select jsonb_array_elements_text(p_patch->'activate_if')
            )
             then 'active'
           else subscription_status
         end,
         past_due_since = case
           when p_patch ? 'past_due_since'
             then case
               when p_patch->>'past_due_since' is null then null
               when subscription_status = 'past_due' then past_due_since
               else (p_patch->>'past_due_since')::timestamptz
             end
           when jsonb_typeof(p_patch->'activate_if') = 'array'
            and subscription_status in (
              select jsonb_array_elements_text(p_patch->'activate_if')
            )
             then null
           else past_due_since
         end,
         subscription_id = case
           when p_patch ? 'subscription_id'
             then p_patch->>'subscription_id'
           else subscription_id
         end,
         stripe_customer_id = case
           when p_patch ? 'stripe_customer_id'
             then p_patch->>'stripe_customer_id'
           else stripe_customer_id
         end,
         billing_interval = case
           when p_patch ? 'billing_interval'
             then p_patch->>'billing_interval'
           else billing_interval
         end,
         current_period_end = case
           when p_patch ? 'current_period_end'
             then (p_patch->>'current_period_end')::timestamptz
           else current_period_end
         end,
         subscription_ends_at = case
           when p_patch ? 'subscription_ends_at'
             then (p_patch->>'subscription_ends_at')::timestamptz
           else subscription_ends_at
         end,
         card_on_file = case
           when p_patch ? 'card_on_file'
             then (p_patch->>'card_on_file')::boolean
           else card_on_file
         end,
         first_charge_pending = case
           when p_patch ? 'first_charge_pending'
             then (p_patch->>'first_charge_pending')::boolean
           else first_charge_pending
         end,
         summer_off_from = case
           when p_patch ? 'summer_off_from'
             then (p_patch->>'summer_off_from')::timestamptz
           else summer_off_from
         end,
         half_off_next = case
           when p_patch ? 'half_off_next'
             then (p_patch->>'half_off_next')::boolean
           else half_off_next
         end,
         half_off_at = case
           when p_patch ? 'half_off_at'
             then (p_patch->>'half_off_at')::timestamptz
           else half_off_at
         end
   where id = p_chapter_id
     and (
       last_stripe_webhook_at is null
       or last_stripe_webhook_at <= p_event_at
     )
  returning * into v_chapter;

  if not found then
    return;
  end if;

  applied := v_chapter;
  previous_subscription_status := v_previous;
  return next;
end;
$$;

create or replace function public.get_request_context(
  p_auth_id    uuid,
  p_chapter_id uuid
)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with app_user as (
    select u.id
    from users u
    where u.supabase_auth_id = p_auth_id
      and u.deleted_at is null
  ),
  membership as (
    select m.*
    from members m
    join app_user u on m.user_id = u.id
    where m.chapter_id = p_chapter_id
  )
  select jsonb_build_object(
    'user', (select jsonb_build_object('id', u.id) from app_user u),
    'chapter', (
      select jsonb_build_object(
        'subscription_status', c.subscription_status,
        'past_due_since', c.past_due_since,
        'billing_start', c.billing_start,
        'first_charge_pending', c.first_charge_pending,
        'summer_off_from', c.summer_off_from,
        'enabled_modules', c.enabled_modules,
        'kind', c.kind
      )
      from chapters c
      where c.id = p_chapter_id
    ),
    'member', (select to_jsonb(m) from membership m),
    'roles', (
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb)
      from roles r
      join membership m on r.id = any (m.role_ids::uuid[])
      where r.chapter_id = p_chapter_id
    )
  );
$$;
