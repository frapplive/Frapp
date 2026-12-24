-- A council's own terms (#8877).
--
-- A council was `on_us`, so it was never charged. It starts as `council` now,
-- with no date while the Frapp team is still checking it, so the wait uses
-- none of its free days up. Approving it gives it 30 days, like a chapter.
-- The first council, the IFC at rpi.edu, is free through 2027-08-31, the
-- founding chapters' own last day (Paul, 2026-12-23).
--
-- What it pays follows `recruitment_model` and is the API's to know. Its
-- treasurer, seeded with no permissions, can now read and pay for its plan.
--
-- Promotion: safe before the API that reads it: an older API opens a
-- subscription only for `founding` and `new`. It writes data: every council's
-- terms, a date for each approved one, and two permissions on its seeded
-- Treasurer or VP Finance role. `alter table` locks `chapters`
-- briefly.
-- Check:
--   select billing_start, council_verified_at is not null as approved,
--          current_period_end, count(*)
--     from public.chapters where kind = 'council' group by 1, 2, 3;
-- Rollback: a forward migration that sets councils back to `on_us` with no
-- date, puts back `chapters_start_billing()` and the check from
-- 20261223213644, and drops trigger `trg_chapters_start_council_billing` and
-- function `council_active_until(uuid, text)`.

alter table public.chapters drop constraint if exists chapters_billing_start_terms;
alter table public.chapters
  add constraint chapters_billing_start_terms check (
    case billing_start
      when 'founding' then founding_number is not null
                           and founding_number between 1 and 25
      when 'new' then founding_number is null
      when 'council' then founding_number is null and kind = 'council'
      when 'on_us' then founding_number is null
      else false
    end
  );

comment on column public.chapters.billing_start is
  'The terms the chapter started on: founding (one of the first 25), new, council (dated once it is approved), or on_us (never charged). Set by chapters_start_billing on insert.';

create or replace function public.council_active_until(p_school uuid, p_type text)
returns timestamptz
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  -- Midnight in New York, after the last day.
  select (greatest(
            t.today + 30,
            case when p_type = 'ifc' and exists (
              select 1 from public.school_email_domains d
               where d.school_id = p_school
                 and d.status = 'verified'
                 and d.domain = 'rpi.edu'
            ) then date '2027-08-31' end
          ) + 1)::timestamp at time zone 'America/New_York'
    from (select (now() at time zone 'America/New_York')::date as today) t;
$$;

comment on function public.council_active_until(uuid, text) is
  'The date a council approved now is active until, by its school and type: 30 days, or through 2027-08-31 for the first council (#8877).';

create or replace function public.chapters_start_billing()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
  v_last_day date;
begin
  -- Terms named outright (the demo seed) are kept; the check holds them.
  if new.billing_start is not null then
    return new;
  end if;

  new.founding_number := null;
  new.current_period_end := null;

  if new.synthetic then
    new.billing_start := 'on_us';
    return new;
  end if;

  if new.kind = 'council' then
    new.billing_start := 'council';
    if new.council_verified_at is not null then
      new.current_period_end := public.council_active_until(
        new.council_school_id, new.council_type);
    end if;
    return new;
  end if;

  if v_today <= date '2027-08-31' then
    -- One start at a time, so two chapters never read the same free number.
    -- A start that fails gives its number back with its row.
    perform pg_advisory_xact_lock(hashtextextended('chapters_founding_number', 0));
    select min(n) into new.founding_number
      from generate_series(1, 25) as n
     where not exists (
       select 1 from public.chapters c where c.founding_number = n
     );
  end if;

  if new.founding_number is not null then
    new.billing_start := 'founding';
    v_last_day := greatest(date '2027-08-31', v_today + 30);
  else
    new.billing_start := 'new';
    v_last_day := v_today + 30;
  end if;
  -- Midnight in New York, after the last day.
  new.current_period_end := (v_last_day + 1)::timestamp at time zone 'America/New_York';
  return new;
end;
$$;

comment on function public.chapters_start_billing() is
  'Gives a new chapter its billing terms: a founding number while any of the 25 is left, 30 days free after that, a council''s own once it is approved, and nothing to pay for a synthetic chapter (#8877).';

create or replace function public.chapters_start_council_billing()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  new.current_period_end := public.council_active_until(
    new.council_school_id, new.council_type);
  return new;
end;
$$;

comment on function public.chapters_start_council_billing() is
  'Starts a council''s free days when it is approved. Once only: Stripe holds the date after that (#8877).';

drop trigger if exists trg_chapters_start_council_billing on public.chapters;
create trigger trg_chapters_start_council_billing
  before update of council_verified_at on public.chapters
  for each row
  when (
    old.council_verified_at is null
    and new.council_verified_at is not null
    and new.billing_start = 'council'
    and new.current_period_end is null
    and new.subscription_id is null
  )
  execute function public.chapters_start_council_billing();

-- Councils that exist already. One that is approved gets its days from today.
update public.chapters
   set billing_start = 'council',
       current_period_end = case
         when council_verified_at is not null
           then public.council_active_until(council_school_id, council_type)
       end
 where kind = 'council'
   and billing_start = 'on_us'
   and not synthetic;

update public.roles r
   set permissions = array(
         select distinct p
           from unnest(r.permissions || array['billing:view', 'billing:manage']) as p
       )
  from public.chapters c
 where c.id = r.chapter_id
   and c.kind = 'council'
   and r.system_key is null
   and r.name in ('Treasurer', 'VP Finance')
   and not r.permissions @> array['billing:view', 'billing:manage'];

revoke execute on function public.council_active_until(uuid, text) from public;
revoke execute on function public.chapters_start_council_billing() from public;
grant execute on function public.council_active_until(uuid, text) to service_role;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.council_active_until(uuid, text) from anon;
    revoke execute on function public.chapters_start_council_billing() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.council_active_until(uuid, text) from authenticated;
    revoke execute on function public.chapters_start_council_billing() from authenticated;
  end if;
end
$$;
