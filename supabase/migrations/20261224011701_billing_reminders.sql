-- Billing reminders and chat only (#8877).
--
-- `billing_reminders` holds one row per reminder a chapter's officers were
-- sent, so replicas and repeated ticks send each one once. The API claims the
-- row, sends, and gives it back if no email went out.
--
-- `get_request_context` now also says how the chapter started and whether it
-- was ever charged. The API needs both to tell how long an unpaid chapter
-- keeps everything.
--
-- Promotion: before the API that reads it. The API running now ignores the
-- two new keys. No data is written.
-- Check: select count(*) from public.billing_reminders;
-- Rollback: a forward migration that puts back `get_request_context` from
-- 20261123194106 and drops the table, after the API that uses them is gone.

create table if not exists public.billing_reminders (
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  kind text not null,
  -- The day it became due, on the billing clock.
  due_on date not null,
  claimed_at timestamptz not null default now(),
  primary key (chapter_id, kind, due_on)
);

comment on table public.billing_reminders is
  'Billing reminders already sent, one row each, so none is sent twice (#8877). API only.';

alter table public.billing_reminders enable row level security;
revoke all on table public.billing_reminders from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table public.billing_reminders from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table public.billing_reminders from authenticated;
  end if;
end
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
