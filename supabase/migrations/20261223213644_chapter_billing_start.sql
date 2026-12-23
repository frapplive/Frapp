-- How each chapter started with Frapp, and how long that is free (#8877).
--
-- Every chapter used to start `active` with no end date, by a switch in the
-- API left from the beta. Now each one carries its own terms, written once
-- when it starts:
--   * `founding`: one of the first 25, with its number. Free through
--     2027-08-31, or 30 days when that is later.
--   * `new`: every chapter after them. Free for 30 days.
--   * `on_us`: a council, the App Review demo chapter, the deploy walk's
--     chapter. Never charged, so it has no date.
-- Nothing is refused or charged when a date passes yet; that reads these
-- columns in a later change.
--
-- Promotion: safe before or after the API that reads it. It writes data: every
-- existing row gets its terms (see "Existing chapters"), and Stripe ids left
-- on chapters are cleared (#8519). `alter table` locks `chapters` briefly.
-- Check:
--   select billing_start, founding_number, free_through, count(*)
--     from public.chapters group by 1, 2, 3 order by 2;
-- Rollback: a forward migration that drops trigger `trg_chapters_start_billing`,
-- function `chapters_start_billing()` and the three columns. The cleared
-- Stripe ids come back only from a backup.

alter table public.chapters
  add column if not exists billing_start text,
  add column if not exists founding_number integer,
  add column if not exists free_through date;

comment on column public.chapters.billing_start is
  'The terms the chapter started on: founding (one of the first 25), new, or on_us (never charged). Set by chapters_start_billing on insert.';
comment on column public.chapters.founding_number is
  'Which of the first 25 chapters this is, 1 to 25. Null on every other chapter.';
comment on column public.chapters.free_through is
  'The last day the chapter is free without a card, US Eastern. Null when it is never charged.';

-- Existing chapters ----------------------------------------------------------
--
-- Outside sign-up is not open yet, so a chapter in real use is the only one
-- there is to count. A made-up or abandoned one must not take a founding
-- number, so a chapter needs five members to get one, and the most used comes
-- first. The rest have nothing to pay. Free means everything works, so a
-- status left from before (a checkout never finished, an old test plan) goes
-- to `active`: otherwise the chapter stays locked and is asked for a card.

with ranked as (
  select c.id,
         row_number() over (order by count(m.id) desc, c.created_at, c.id) as n
    from public.chapters c
    join public.members m on m.chapter_id = c.id
   where c.billing_start is null
     and c.kind = 'chapter'
     and not c.synthetic
     and c.id <> 'c0ffee00-0000-4000-8000-000000000001'
   group by c.id
  having count(m.id) >= 5
)
update public.chapters c
   set billing_start = 'founding',
       founding_number = ranked.n,
       free_through = date '2027-08-31',
       subscription_status = 'active',
       past_due_since = null
  from ranked
 where c.id = ranked.id
   and ranked.n <= 25;

update public.chapters
   set billing_start = 'on_us',
       subscription_status = 'active',
       past_due_since = null
 where billing_start is null;

-- No chapter has ever paid: the live Stripe account has no charge and no
-- subscription that is still running. So any id stored here is a test one, or
-- one that ended, and it would draw a Stripe button that can only fail. None
-- can start before this runs: checkout refuses an `active` chapter, and every
-- chapter has started `active` since 2026-11-15.
update public.chapters
   set stripe_customer_id = null,
       subscription_id = null
 where stripe_customer_id is not null
    or subscription_id is not null;

-- The rules ------------------------------------------------------------------

alter table public.chapters
  alter column billing_start set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.chapters'::regclass
       and conname = 'chapters_billing_start_terms'
  ) then
    alter table public.chapters
      add constraint chapters_billing_start_terms check (
        case billing_start
          when 'founding' then founding_number is not null
                               and founding_number between 1 and 25
                               and free_through is not null
          when 'new' then founding_number is null and free_through is not null
          when 'on_us' then founding_number is null and free_through is null
          else false
        end
      );
  end if;
end
$$;

create unique index if not exists chapters_founding_number_unique
  on public.chapters (founding_number)
  where founding_number is not null;

-- A new chapter ----------------------------------------------------------------

create or replace function public.chapters_start_billing()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
begin
  -- Terms named outright (the demo seed) are kept; the check holds them.
  if new.billing_start is not null then
    return new;
  end if;

  new.founding_number := null;
  new.free_through := null;

  if new.kind = 'council' or new.synthetic then
    new.billing_start := 'on_us';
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
    new.free_through := greatest(date '2027-08-31', v_today + 30);
  else
    new.billing_start := 'new';
    new.free_through := v_today + 30;
  end if;
  return new;
end;
$$;

comment on function public.chapters_start_billing() is
  'Gives a new chapter its billing terms: a founding number while any of the 25 is left, 30 days free after that, and nothing to pay for a council or a synthetic chapter (#8877).';

revoke execute on function public.chapters_start_billing() from public;

drop trigger if exists trg_chapters_start_billing on public.chapters;
create trigger trg_chapters_start_billing
  before insert on public.chapters
  for each row execute function public.chapters_start_billing();

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.chapters_start_billing() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.chapters_start_billing() from authenticated;
  end if;
end
$$;
