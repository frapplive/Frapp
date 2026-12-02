-- Wake a sleeping API for the morning reminders (#6213, #6123 slice 3).
--
-- Slice 2 (20261127210946) wakes staging's API when work is due at a known
-- minute. Some sweeps have no such minute: they send on an hourly tick while
-- the recipient's own clock reads 09:00 to 11:59, and the instance has to be
-- running at that tick. One woken at 10:20 stops by about 10:35, before the
-- 11:00 tick, so on a quiet morning these never went out:
--   - the daily task reminders (due tomorrow, due today, overdue;
--     `ScheduledJobsService.sweepTaskReminders`);
--   - the recruitment follow-up and stale pushes (`sweepRushFollowUps`,
--     `sweepRushStale`);
--   - Sunday's weekly recap (`ActivityRecapPushService`);
--   - the birthday post (`BirthdayPostSweepService`, from 09:00 local, on its
--     half-hourly tick).
--
-- 1. `push_local_time(at, time_zone, quiet_hours_tz)`: the wall-clock time at
--    `at` in the zone a push to the member uses (`recipientTimeZone`): their
--    `time_zone`, then `quiet_hours_tz`, then New York
--    (`DEFAULT_PUSH_TIME_ZONE`). A fixed UTC offset, or a name the server
--    can't read, is skipped as `isSupportedTimeZone` skips it.
-- 2. `morning_work_pending(user, today)`: true when one of the sweeps above
--    has something to send this member on their date `today`, without the
--    claim that sweep writes once it has sent. Each check mirrors the sweep's
--    own query and claim key.
-- 3. `api_morning_work_due(now)`: true only in the 5 minutes before an hour
--    boundary, and only when some member whose clock reads 09:00 at that
--    boundary has morning work pending. `wake-api-if-due` runs at :55, so the
--    API is up for the :00 tick, and the idle tail (about 15 minutes) holds it
--    up for the birthday sweep's :00 tick too. One wake per zone per morning
--    with work; a morning with nothing pending wakes nothing.
-- 4. `wake_api_if_due()` now asks both checks.
--
-- Invoice reminders are left out: they send nothing while `dues` is in
-- `BETA_OFF_MODULES` (@repo/validation), so an open invoice would wake
-- staging every morning for nothing. Add them here when dues returns.
--
-- Only 09:00 wakes: the sweeps claim what they send, so the 10:00 and 11:00
-- ticks exist for a tick that was missed, which this wake makes rare.
--
-- Production runs at min 1, so there a wake is a request it answers awake.

create or replace function public.push_local_time(
  p_at timestamptz,
  p_time_zone text,
  p_quiet_hours_tz text
)
returns timestamp
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_zone text;
begin
  foreach v_zone in array array[btrim(p_time_zone), btrim(p_quiet_hours_tz)]
  loop
    -- `isUtcOffset` in @repo/validation: "+05:00", "UTC+5", "GMT-3".
    continue when v_zone is null
      or v_zone = ''
      or v_zone ~* '^(utc|gmt)?\s*[+-]\s*\d';
    begin
      return p_at at time zone v_zone;
    exception
      when others then
        null; -- a name the server can't read: try the next one
    end;
  end loop;
  return p_at at time zone 'America/New_York';
end;
$$;

-- 7 and 1: OVERDUE_LOOKBACK_DAYS and DUE_SOON_LEAD_DAYS; 7 again:
-- RUSH_STALE_DAYS_DEFAULT; 9: the window's first hour (the sweeps'
-- *_FROM_HOUR constants). Keep them in step with the API.
create or replace function public.morning_work_pending(
  p_user_id uuid,
  p_today date
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    -- Daily task reminders: a task with no time of day, due tomorrow or today
    -- without its DUE_SOON claim, or overdue within the lookback without its
    -- OVERDUE claim.
    exists (
      select 1
        from public.tasks t
       where t.assignee_id = p_user_id
         and t.due_at is null
         and t.status in ('TODO', 'IN_PROGRESS', 'OVERDUE')
         and t.due_date between p_today - 7 and p_today + 1
         and not exists (
           select 1
             from public.scheduled_notification_dispatches d
            where d.entity_type = 'TASK'
              and d.entity_id = t.id
              and d.due_date = t.due_date
              and d.threshold = case
                when t.due_date >= p_today then 'DUE_SOON'
                else 'OVERDUE'
              end
         )
    )
    -- Recruitment follow-up due today, in a chapter with recruitment on.
    or exists (
      select 1
        from public.rush_candidates r
        join public.chapters c on c.id = r.chapter_id
       where r.follow_up_user_id = p_user_id
         and r.follow_up_on = p_today
         and r.closed_reason is null
         and r.bid_state <> 'accepted'
         and coalesce(c.enabled_modules -> 'rush', 'true'::jsonb) <> 'false'::jsonb
         and not exists (
           select 1
             from public.scheduled_notification_dispatches d
            where d.entity_type = 'RUSH_CANDIDATE'
              and d.entity_id = r.id
              and d.threshold = 'FOLLOW_UP'
              and d.due_date = r.follow_up_on
         )
    )
    -- Recruitment stale alert: an owned open prospect with no contact for the
    -- chapter's stale days (`rushStaleOn`), not yet told for that stretch.
    or exists (
      select 1
        from public.rush_candidates r
        join public.chapters c on c.id = r.chapter_id
        left join public.rush_settings s on s.chapter_id = r.chapter_id
        cross join lateral (
          select coalesce(r.last_contact_on, (r.created_at at time zone 'UTC')::date)
                 + coalesce(s.stale_days, 7) as stale_on
        ) x
       where r.owner_id = p_user_id
         and r.closed_reason is null
         and r.bid_state <> 'accepted'
         and coalesce(c.enabled_modules -> 'rush', 'true'::jsonb) <> 'false'::jsonb
         and x.stale_on <= p_today
         and not exists (
           select 1
             from public.scheduled_notification_dispatches d
            where d.entity_type = 'RUSH_CANDIDATE'
              and d.entity_id = r.id
              and d.threshold = 'STALE'
              and d.due_date = x.stale_on
         )
    )
    -- Birthday post: a birthday shared with the chapter falls today
    -- (`birthdayDateInYear`: 29 February is the 28th in other years), in a
    -- chapter with a birthday channel, not yet posted there.
    or exists (
      select 1
        from public.users u
        join public.members m on m.user_id = u.id
        join public.chapters c on c.id = m.chapter_id
       where u.id = p_user_id
         and u.birthday_visibility = 'chapter'
         and c.birthday_channel_id is not null
         and extract(month from p_today) = u.birthday_month
         and extract(day from p_today) = case
           when u.birthday_month = 2
            and u.birthday_day = 29
            and extract(day from (date_trunc('year', p_today) + interval '2 months - 1 day')) = 28
           then 28
           else u.birthday_day
         end
         and not exists (
           select 1
             from public.birthday_posts b
            where b.chapter_id = m.chapter_id
              and b.user_id = u.id
              and b.local_date = p_today
         )
    )
    -- Sunday's recap: the member's week not yet claimed in a chapter that
    -- gets one (`findForRecapPush`). Keyed by the recapped week's first day,
    -- last Sunday (`recapPushWeek`).
    or (
      extract(dow from p_today) = 0
      and exists (
        select 1
          from public.members m
          join public.chapters c on c.id = m.chapter_id
         where m.user_id = p_user_id
           and c.kind = 'chapter'
           and c.subscription_status is distinct from 'canceled'
           and not exists (
             select 1
               from public.activity_recap_pushes a
              where a.chapter_id = m.chapter_id
                and a.user_id = p_user_id
                and a.week_first_day = p_today - 7
           )
      )
    );
$$;

create or replace function public.api_morning_work_due(p_now timestamptz)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tick timestamptz := date_trunc('hour', p_now) + interval '1 hour';
  v_utc_day date := (v_tick at time zone 'UTC')::date;
begin
  -- Only the run just before an hour boundary (`*/5` runs at :55).
  if v_tick - p_now > interval '5 minutes' then
    return false;
  end if;

  return exists (
    select 1
      from (
        -- Everyone a morning sweep might send to, read coarsely: a member's
        -- own date is within a day of UTC's. Narrowed per member below.
        select t.assignee_id as user_id
          from public.tasks t
         where t.due_at is null
           and t.status in ('TODO', 'IN_PROGRESS', 'OVERDUE')
           and t.due_date between v_utc_day - 8 and v_utc_day + 2
        union
        select r.follow_up_user_id
          from public.rush_candidates r
         where r.follow_up_user_id is not null
           and r.closed_reason is null
           and r.follow_up_on between v_utc_day - 1 and v_utc_day + 1
        union
        select r.owner_id
          from public.rush_candidates r
         where r.owner_id is not null
           and r.closed_reason is null
        union
        select u.id
          from public.users u
         where u.birthday_visibility = 'chapter'
           and u.birthday_month in (
             extract(month from v_utc_day - 1),
             extract(month from v_utc_day + 1)
           )
        union
        -- Sunday somewhere (`recapPushSeason`, widened by a day).
        select m.user_id
          from public.members m
         where extract(dow from v_utc_day) in (6, 0)
      ) c
      left join public.user_settings us on us.user_id = c.user_id
      cross join lateral (
        select public.push_local_time(v_tick, us.time_zone, us.quiet_hours_tz) as local
      ) k
     where extract(hour from k.local) = 9
       and public.morning_work_pending(c.user_id, k.local::date)
  );
end;
$$;

create or replace function public.wake_api_if_due()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.api_work_due(now()) or public.api_morning_work_due(now()) then
    perform public.wake_api();
  end if;
exception
  when others then
    -- Best effort, like wake_api() itself: a failed check costs one tick.
    raise warning 'wake_api_if_due: % (%)', sqlerrm, sqlstate;
end;
$$;

revoke execute on function public.push_local_time(timestamptz, text, text) from public;
revoke execute on function public.morning_work_pending(uuid, date) from public;
revoke execute on function public.api_morning_work_due(timestamptz) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.push_local_time(timestamptz, text, text) from anon;
    revoke execute on function public.morning_work_pending(uuid, date) from anon;
    revoke execute on function public.api_morning_work_due(timestamptz) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.push_local_time(timestamptz, text, text) from authenticated;
    revoke execute on function public.morning_work_pending(uuid, date) from authenticated;
    revoke execute on function public.api_morning_work_due(timestamptz) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.push_local_time(timestamptz, text, text) to service_role;
    grant execute on function public.morning_work_pending(uuid, date) to service_role;
    grant execute on function public.api_morning_work_due(timestamptz) to service_role;
  end if;
end
$$;
