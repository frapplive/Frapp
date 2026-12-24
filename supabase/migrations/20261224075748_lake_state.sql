-- What the console's Members page counts, asked by the API once a night (#8969).
--
-- `lake_state` says how each chapter stands tonight, and which accounts were
-- deleted. `chapter_weeks` counts what a chapter's people did, week by week.
-- Each answers one JSON value, because Supabase cuts a list at 1,000 rows and
-- says nothing.
--
-- What holds for both:
--   * No member's id comes out, only counts and dates. The one list of ids is
--     the accounts deleted since records began, which the API then has removed.
--   * `p_team` is the team's own accounts. Whatever counts people, or what
--     they did, leaves them out. An invite counts whoever made it: the team
--     may have sent a chapter its first ones.
--   * A chapter that turned recording off answers that, and whether it holds
--     one of the 25 free places. Turned on again, its size is known, and
--     whatever happened counts from that moment, joins and invites too:
--     `chapters.recorded_since` keeps it. Synthetic chapters and the App
--     Review chapter are left out.
--   * They never read recruiting, school membership, excuses, study hours,
--     dues, message reports, mutes, blocks, custom profile fields, birthdays,
--     or a word of what anyone wrote.
--   * Days and weeks are New York's, which is what `set timezone` is for.
--
-- Promotion: before the API that calls them. `alter table` locks `chapters`
-- briefly, and a chapter that has already turned recording off and on gets its
-- date from the chapter's log. Check: `select lake_state('{}');`.
-- Rollback: once the API no longer calls them, drop both functions, trigger
-- `trg_chapters_recording_back_on`, its function and the column.

alter table public.chapters
  add column if not exists recorded_since timestamptz;

comment on column public.chapters.recorded_since is
  'When the chapter last turned recording (`analytics_opt_out`) back on. Nothing from before is counted or dated. Null when it was never off.';

update public.chapters c
   set recorded_since = back_on.at
  from (
    select l.chapter_id, max(l.created_at) as at
      from public.chapter_audit_log l
     where l.action = 'chapter_config_updated'
       and l.diff -> 'analytics_opt_out' ->> 'to' = 'false'
     group by l.chapter_id
  ) back_on
 where back_on.chapter_id = c.id
   and c.recorded_since is null;

create or replace function public.chapters_recording_back_on()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  new.recorded_since := now();
  return new;
end;
$$;

comment on function public.chapters_recording_back_on() is
  'Dates a chapter''s turning recording back on, so what was done while it was off is never counted (#8969).';

revoke all on function public.chapters_recording_back_on()
  from public, anon, authenticated;

drop trigger if exists trg_chapters_recording_back_on on public.chapters;
create trigger trg_chapters_recording_back_on
  before update of analytics_opt_out on public.chapters
  for each row
  when (old.analytics_opt_out and not new.analytics_opt_out)
  execute function public.chapters_recording_back_on();

create or replace function public.lake_state(p_team uuid[])
returns jsonb
language sql
stable
strict
security invoker
set search_path = public, pg_temp
set timezone = 'America/New_York'
as $$
  select jsonb_build_object(
    'chapters', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'recording_off', c.analytics_opt_out,
          'free_place', c.founding_number is not null
        ) || case when c.analytics_opt_out then '{}' else jsonb_build_object(
          'name', c.name,
          'started_on', c.created_at::date,
          'recorded_since', recorded.since::date,
          'kind', c.kind,
          'plan', c.subscription_status,
          'card_on_file', c.card_on_file,
          'founding_number', c.founding_number,
          'members', people.members,
          'officers', people.officers,
          'never_returned', people.never_returned,
          'can_notify', people.can_notify,
          'last_joined_on', people.last_joined_on,
          'invites_unused', invited.unused,
          'oldest_invite_days', current_date - invited.oldest_on,
          'first_invite_on', invited.first_on,
          'tenth_member_on',
            case when people.tenth_at >= recorded.since then people.tenth_at::date end,
          'five_writing_on', writing.fifth_on,
          -- The first that people could come to. One over before the record
          -- begins is a calendar filled in backwards.
          'first_event_on', (
            select min(e.start_time)::date from events e
             where e.chapter_id = c.id
               and not e.calendar_only
               and e.end_time > recorded.since
               and e.start_time <= now()
          )
        ) end
        order by c.created_at, c.id
      ), '[]')
      from chapters c
      cross join lateral (
        select greatest(c.created_at, c.recorded_since) as since
      ) as recorded
      -- An officer holds the president's role, or one in a tier above the
      -- actives'. Chapters name and order their own tiers, so rank is all a
      -- tier says.
      cross join lateral (
        select coalesce(array_agg(r.id::text), '{}') as ids
          from roles r
          left join role_tiers t on t.id = r.tier_id
         where r.chapter_id = c.id
           and ('*' = any (r.permissions) or t.position < (
             select actives.position
               from roles a
               join role_tiers actives on actives.id = a.tier_id
              where a.chapter_id = c.id and a.system_key = 'MEMBER'))
      ) as office
      cross join lateral (
        select count(*) as members,
               count(*) filter (where m.role_ids && office.ids) as officers,
               -- Joining takes opening Frapp once, so this is who has had a
               -- week and not opened it on a later day. `member_app_seen` has
               -- UTC days and starts on 2026-12-05: of whoever joined before
               -- that, nobody can tell.
               count(*) filter (
                 where m.created_at >= greatest(recorded.since, timestamptz '2026-12-05Z')
                   and m.created_at < now() - interval '7 days'
                   and not exists (
                     select 1 from member_app_seen s
                      where s.user_id = m.user_id
                        and s.last_seen_on > (m.created_at at time zone 'UTC')::date)
               ) as never_returned,
               -- As the Directory's "Notifications on" (`phoneReachOf` in
               -- @repo/validation): a phone left unopened for 30 days longer
               -- than the newest one doesn't count.
               count(*) filter (
                 where exists (
                   select 1 from push_tokens p
                    where p.user_id = m.user_id
                      and p.notifications_enabled
                      and p.last_registered_at > (
                        select max(n.last_registered_at) from push_tokens n
                         where n.user_id = m.user_id) - interval '30 days')
               ) as can_notify,
               (max(m.created_at) filter (
                 where m.created_at >= recorded.since
               ))::date as last_joined_on,
               (array_agg(m.created_at order by m.created_at))[10] as tenth_at
          from members m
         where m.chapter_id = c.id
           and m.user_id <> all (p_team)
      ) as people
      -- An invite stays a row for good. One nobody used still counts once it
      -- has expired, and revoking sets `used_at` too.
      cross join lateral (
        select min(i.created_at)::date as first_on,
               count(*) filter (where one_use.left_over) as unused,
               min(i.created_at) filter (where one_use.left_over)::date as oldest_on
          from invites i
          cross join lateral (
            select not i.reusable and i.used_at is null as left_over
          ) as one_use
         where i.chapter_id = c.id
           and i.created_at >= recorded.since
      ) as invited
      cross join lateral (
        select (array_agg(w.first_at order by w.first_at))[5]::date as fifth_on
          from (
            select min(m.created_at) as first_at
              from chat_messages m
              join chat_channels ch on ch.id = m.channel_id
             where ch.chapter_id = c.id
               and m.created_at >= recorded.since
               and not m.is_deleted
               and m.kind in ('text', 'announcement', 'poll', 'signup', 'form', 'find_time', 'role_picker')
               and not m.metadata ? 'chat_background'
               and m.sender_id <> all (p_team || uuid '00000000-0000-0000-0000-000000000000')
             group by m.sender_id
          ) w
      ) as writing
      where not c.synthetic
        and c.id <> 'c0ffee00-0000-4000-8000-000000000001'
    ),
    'deleted', (
      select coalesce(jsonb_agg(u.id order by u.id), '[]')
        from users u
       -- The day the API's records began: nobody who left before has any.
       where u.deleted_at >= timestamptz '2026-12-24Z'
    )
  )
  -- A lost id would count one of the team as a member, or everybody as nobody.
  where array_position(p_team, null) is null;
$$;

comment on function public.lake_state(uuid[]) is
  'How each chapter stands, in counts and dates, and the id of every account deleted since records began, as one JSON value for the API''s nightly job (#8969). Service role only.';

-- `p_from` is widened to the Monday of its week, so no week is half counted.
-- Every week since then, or since the chapter's record begins, is there, quiet
-- ones too. What was deleted or taken back since no longer counts, and a
-- changed vote counts in the week it was changed.
create or replace function public.chapter_weeks(p_from date, p_team uuid[])
returns jsonb
language sql
stable
strict
security invoker
set search_path = public, pg_temp
set timezone = 'America/New_York'
as $$
  with counted as (
    select id,
           greatest(date_trunc('week', p_from::timestamptz), created_at, recorded_since) as since
      from chapters
     where not analytics_opt_out
       and not synthetic
       and id <> 'c0ffee00-0000-4000-8000-000000000001'
  ), acts as (
    -- The kinds a person posts. The rest are cards the app writes, as is the
    -- line that says who changed a chat's background, and `imported` is old
    -- Discord messages. Direct messages count with all the others and are
    -- never told apart.
    select ch.chapter_id, m.sender_id as person, m.created_at as at, 'message' as kind
      from chat_messages m
      join chat_channels ch on ch.id = m.channel_id
     where m.kind in ('text', 'announcement', 'poll', 'signup', 'form', 'find_time', 'role_picker')
       and not m.metadata ? 'chat_background'
       and not m.is_deleted
    union all
    select ch.chapter_id, a.user_id, a.created_at,
           case when starts_with(a.action_type, 'reaction:') then 'reaction'
                when a.action_type = 'vote' then 'vote'
                when a.action_type in ('signup', 'availability') then 'rsvp'
           end
      from chat_message_actions a
      join chat_messages m on m.id = a.message_id
      join chat_channels ch on ch.id = m.channel_id
     where not m.is_deleted
       -- Taking every pick back leaves the row, with none in it.
       and coalesce(a.payload -> 'option_id', a.payload -> 'slot_ids', a.payload -> 'answers', 'null')
             not in ('[]', '{}')
    union all
    -- Their own check-in: an officer's tick fills `checked_in_by`, and every
    -- other mark leaves the time empty.
    select e.chapter_id, t.user_id, t.check_in_time, 'check_in'
      from event_attendance t
      join events e on e.id = t.event_id
     where t.checked_in_by is null
    union all
    select chapter_id, completed_by, completed_at, 'task' from tasks
    union all
    select chapter_id, posted_by, posted_at, 'minutes' from meetings
    union all
    -- A repeating event is one, however many dates it has.
    select chapter_id, created_by, created_at, 'event_made' from events
     where parent_event_id is null
    union all
    -- Whoever left is gone from here: this is who joined and is still in.
    select chapter_id, user_id, created_at, 'joined' from members
  ), each_person as (
    select a.chapter_id, date_trunc('week', a.at) as week, k.kind, a.person, count(*) as times
      from acts a
      join counted c on c.id = a.chapter_id and a.at >= c.since
      cross join lateral (values
        (a.kind),
        (case when a.kind not in ('event_made', 'joined') then 'any' end)
      ) as k (kind)
     where k.kind is not null
       -- The app posts as the account whose id is all zeros.
       and a.person <> all (p_team || uuid '00000000-0000-0000-0000-000000000000')
     group by a.chapter_id, week, k.kind, a.person
  ), kinds as (
    select chapter_id, week, jsonb_object_agg(kind, counts) as counts
      from (
        -- `still_in` is how many of those people are members tonight.
        select e.chapter_id, e.week, e.kind, jsonb_build_object(
                 'times', sum(e.times), 'people', count(*),
                 'still_in', count(m.user_id), 'most_by_one', max(e.times)
               ) as counts
          from each_person e
          left join members m on m.chapter_id = e.chapter_id and m.user_id = e.person
         group by e.chapter_id, e.week, e.kind
      ) one_kind
     group by chapter_id, week
  )
  select coalesce(jsonb_agg(
           jsonb_build_object(
             'chapter_id', c.id,
             'week', w.week::date,
             'kinds', '{"any": {"times": 0, "people": 0, "still_in": 0, "most_by_one": 0}}'::jsonb
                      || coalesce(k.counts, '{}')
           ) order by c.id, w.week
         ), '[]')
    from counted c
    cross join lateral generate_series(
      date_trunc('week', c.since), now(), interval '7 days'
    ) as w (week)
    left join kinds k on k.chapter_id = c.id and k.week = w.week
  -- As in `lake_state`: a team list with a lost id gets no answer.
  having array_position(p_team, null) is null;
$$;

comment on function public.chapter_weeks(date, uuid[]) is
  'What each chapter''s people did, by New York week and kind: how many times, how many people, how many of them are still members, and the most by one person, as one JSON value for the API''s nightly job (#8969). Names nobody. Service role only.';

-- The API's service-role client is the only caller of either.
revoke all on function public.lake_state(uuid[])
  from public, anon, authenticated;
grant execute on function public.lake_state(uuid[]) to service_role;

revoke all on function public.chapter_weeks(date, uuid[])
  from public, anon, authenticated;
grant execute on function public.chapter_weeks(date, uuid[]) to service_role;
