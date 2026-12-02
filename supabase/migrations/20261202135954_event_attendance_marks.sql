-- Take attendance (#6449 item 5; `spec/behavior/events.md` § Take
-- attendance): the organizer marks each person Here, Late or Excused, and a
-- tap on the chosen one clears it.
--
-- WHAT CHANGES
--
--   event_attendance.marked_at   When a person set the row's current mark.
--                                Null on a member's own check-in, on the
--                                absence sweep's rows, and on rows marked
--                                before this column existed.
--
--   set_event_attendance_mark    One mark, set or cleared, in one transaction
--                                with the points and the excuse it implies.
--   mark_event_attendance_here   "Mark all here": the same write for a list
--                                of members, leaving anyone already marked.
--   decide_event_excuse          Unchanged but for stamping `marked_at` on
--                                the attendance row it writes.
--
-- WHY ONE FUNCTION
--
-- A mark moves three things that must never disagree: the attendance row, the
-- event's points in the ledger, and the member's excuse. Done as a read in the
-- API and then a write, two organizers tapping the same person (or an
-- organizer and a member's own check-in) could pay the points twice or leave
-- an approved excuse beside a Here. Here every step runs under the lock on the
-- member's attendance row, so writers for one member and event go one at a
-- time, and each step reads what the one before it committed.
--
-- POINTS
--
-- Here and Late earn the event's points; Excused and no mark earn none (Paul,
-- 2026-12-02). The ledger is append-only (`spec/behavior/points.md`), so the
-- function compares what the member's attendance for this event has earned so
-- far (the sum of its ATTENDANCE rows) with what the new mark should earn:
--
--   earns, and nothing earned yet   one row of p_point_value
--   earns, and already earned       nothing (Here to Late keeps the award, and
--                                   a point value changed since is not
--                                   re-applied, as `events.md` § Edge Cases)
--   earns nothing, something earned one row of the inverse
--
-- So set, clear, set again comes out at one award, and a mark laid over a
-- member's own check-in neither pays twice nor strands its points.
--
-- THE EXCUSE
--
-- Excused on someone whose excuse is waiting approves it, with the organizer
-- as the decider, and the row carries the excuse's reason, as
-- `decide_event_excuse` writes it. Any other outcome (Here, Late, cleared)
-- puts an approved excuse back to PENDING: an approved excuse with no EXCUSED
-- row would be skipped by the absence sweep and yet read as a miss. A waiting
-- excuse is otherwise left where it is, so clearing a mis-tapped Here brings
-- the member's ask back; the API keeps it off the receiver's list while a
-- Here or Late stands.
--
-- CLEARING AFTER THE EVENT
--
-- The absence sweep runs once per event, when check-in closes, and skips
-- anyone who has a row. A mark cleared after that would leave a member the
-- event requires with no row at all: read as absent by the standing, but
-- missing from the attendance report, which lists rows. So the API passes
-- `p_absent_when_cleared` for such a member, and the clear then leaves the row
-- the sweep would have written (ABSENT, marked_by null) instead of deleting
-- it. Not when their excuse is waiting, or goes back to waiting with this
-- clear: the sweep leaves that member unmarked until someone decides, and a
-- decline after the close writes the ABSENT itself (`decide_event_excuse`).
--
-- AN ABSENT ANOTHER PERSON SET
--
-- `decide_event_excuse` never writes over an ABSENT an officer set, because
-- the excuse's receiver may not hold the permission to reverse that decision.
-- The same holds here for an organizer who is the event's creator without
-- `events:update`: the API passes `p_keep_others_absent`, and the write then
-- leaves an ABSENT whose marked_by is someone else. The API reads the row it
-- gets back and answers 409.
--
-- WHEN A MARK WAS SET
--
-- `decide_event_excuse` is redefined below only to stamp `marked_at` on the
-- attendance row it writes, so an approval laid over the sweep's ABSENT shows
-- when it was approved, not when the sweep ran.
--
-- The excuse row is locked before the attendance row, the order
-- `decide_event_excuse` and `withdraw_event_excuse` take them in, so a mark
-- and a decision on the same member wait for each other instead of
-- deadlocking.

alter table public.event_attendance
  add column if not exists marked_at timestamptz;

comment on column public.event_attendance.marked_at is
  'When a person set this row''s current mark (marked_by). Null on a member''s own check-in, the absence sweep''s rows, a roll-call tick (whose row is made by the tick, so created_at is its time) and rows marked before 20261202135954.';

create or replace function public.set_event_attendance_mark(
  p_event_id uuid,
  p_user_id uuid,
  p_chapter_id uuid,
  p_status text,
  p_marked_by uuid,
  p_point_value integer,
  p_event_name text,
  p_check_in_time timestamptz,
  p_only_unmarked boolean,
  p_absent_when_cleared boolean,
  p_keep_others_absent boolean
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_excuse public.event_excuses;
  v_row public.event_attendance;
  v_changed boolean;
  v_approved boolean := false;
  v_earned integer;
begin
  if p_status is not null and p_status not in ('PRESENT', 'LATE', 'EXCUSED') then
    raise exception 'status must be PRESENT, LATE, EXCUSED or null'
      using errcode = '22023';
  end if;

  -- The excuse first (see THE EXCUSE above for the lock order).
  select * into v_excuse
    from public.event_excuses
   where event_id = p_event_id
     and user_id = p_user_id
     and chapter_id = p_chapter_id
     for update;

  if p_status is null then
    -- Clearing removes one of the three marks. An ABSENT row is not one: the
    -- sweep's, or an officer's decision, stays.
    if p_absent_when_cleared
       and (v_excuse.status is null or v_excuse.status = 'DECLINED') then
      -- See CLEARING AFTER THE EVENT above: the row the sweep would have
      -- written, with nothing left of the mark.
      update public.event_attendance
         set status = 'ABSENT',
             check_in_time = null,
             excuse_reason = null,
             marked_by = null,
             marked_at = null,
             checked_in_by = null
       where event_id = p_event_id
         and user_id = p_user_id
         and status in ('PRESENT', 'LATE', 'EXCUSED')
      returning * into v_row;
    else
      delete from public.event_attendance
       where event_id = p_event_id
         and user_id = p_user_id
         and status in ('PRESENT', 'LATE', 'EXCUSED');
    end if;
    v_changed := found;
  else
    -- A new PRESENT row is written as a roll-call tick writes it
    -- (`roll_call_check_in`): the organizer in checked_in_by, and the time
    -- only while check-in is open (the API passes null after it closes), so
    -- the screens that read those two keep reading it as one. A row that
    -- already exists keeps both.
    insert into public.event_attendance (
      event_id, user_id, status, check_in_time, excuse_reason,
      marked_by, marked_at, checked_in_by
    )
    values (
      p_event_id, p_user_id, p_status,
      case when p_status = 'PRESENT' then p_check_in_time end,
      null,
      p_marked_by, now(),
      case when p_status = 'PRESENT' then p_marked_by end
    )
    on conflict (event_id, user_id) do update
      set status = excluded.status,
          excuse_reason = null,
          marked_by = excluded.marked_by,
          marked_at = excluded.marked_at
      where public.event_attendance.status <> excluded.status
        -- "Mark all here" fills in only: over no row, or over the absence
        -- sweep's ABSENT (marked_by null), never over a mark a person set.
        and (
          not p_only_unmarked
          or (public.event_attendance.status = 'ABSENT'
              and public.event_attendance.marked_by is null)
        )
        -- See AN ABSENT ANOTHER PERSON SET above.
        and not (
          p_keep_others_absent
          and public.event_attendance.status = 'ABSENT'
          and public.event_attendance.marked_by is not null
          and public.event_attendance.marked_by <> p_marked_by
        )
    returning * into v_row;
    v_changed := found;
  end if;

  if not v_changed then
    select * into v_row
      from public.event_attendance
     where event_id = p_event_id and user_id = p_user_id;
    return jsonb_build_object(
      'changed', false,
      'attendance', case when v_row.id is null then null else to_jsonb(v_row) end,
      'excuse_approved', false
    );
  end if;

  -- Keep the excuse in step with the mark.
  if p_status = 'EXCUSED' then
    if v_excuse.status = 'PENDING' then
      update public.event_excuses
         set status = 'APPROVED',
             decided_by = p_marked_by,
             decided_at = now()
       where id = v_excuse.id;
      v_approved := true;
    end if;
    if v_excuse.status in ('PENDING', 'APPROVED') then
      update public.event_attendance
         set excuse_reason = v_excuse.reason
       where id = v_row.id
      returning * into v_row;
    end if;
  elsif v_excuse.status = 'APPROVED' then
    update public.event_excuses
       set status = 'PENDING',
           decided_by = null,
           decided_at = null
     where id = v_excuse.id;
  end if;

  -- The points, from what this member's attendance for the event has earned
  -- so far. Read after the write above, so it runs under the row's lock.
  select coalesce(sum(amount), 0)::integer
    into v_earned
    from public.point_transactions
   where chapter_id = p_chapter_id
     and user_id = p_user_id
     and category = 'ATTENDANCE'
     and metadata ->> 'event_id' = p_event_id::text;

  if p_status in ('PRESENT', 'LATE') then
    if v_earned = 0 and p_point_value <> 0 then
      insert into public.point_transactions (
        chapter_id, user_id, amount, category, description, metadata
      )
      values (
        p_chapter_id,
        p_user_id,
        p_point_value,
        'ATTENDANCE',
        'Attendance for event: ' || coalesce(p_event_name, ''),
        jsonb_build_object('event_id', p_event_id, 'mark', true)
      );
    end if;
  elsif v_earned <> 0 then
    insert into public.point_transactions (
      chapter_id, user_id, amount, category, description, metadata
    )
    values (
      p_chapter_id,
      p_user_id,
      -v_earned,
      'ATTENDANCE',
      'Attendance changed for event: ' || coalesce(p_event_name, ''),
      jsonb_build_object('event_id', p_event_id, 'mark', true, 'undo', true)
    );
  end if;

  return jsonb_build_object(
    'changed', true,
    'attendance', case when v_row.id is null then null else to_jsonb(v_row) end,
    'excuse_approved', v_approved
  );
end;
$$;

-- "Mark all here": the write above for each listed member, PRESENT and
-- fill-in only, in one transaction. Members are taken in id order so two
-- organizers pressing it at once lock the rows in the same order. Returns the
-- ids that were marked now; anyone who already had a mark is left out.
create or replace function public.mark_event_attendance_here(
  p_event_id uuid,
  p_user_ids uuid[],
  p_chapter_id uuid,
  p_marked_by uuid,
  p_point_value integer,
  p_event_name text,
  p_check_in_time timestamptz
)
returns uuid[]
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
  v_marked uuid[] := '{}';
begin
  for v_user_id in
    select distinct u from unnest(p_user_ids) as u where u is not null order by u
  loop
    if (public.set_event_attendance_mark(
          p_event_id, v_user_id, p_chapter_id, 'PRESENT', p_marked_by,
          p_point_value, p_event_name, p_check_in_time, true, false, false
        ) ->> 'changed')::boolean then
      v_marked := v_marked || v_user_id;
    end if;
  end loop;
  return v_marked;
end;
$$;

-- `decide_event_excuse` as 20261113040003 wrote it, with one change: the
-- attendance row it writes (EXCUSED on an approval, ABSENT on a decline after
-- the close) carries `marked_at`. Same signature, so its grants stand.
create or replace function public.decide_event_excuse(
  p_excuse_id uuid,
  p_chapter_id uuid,
  p_decision text,
  p_decided_by uuid,
  p_mark_absent boolean
)
returns setof public.event_excuses
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_excuse public.event_excuses;
begin
  if p_decision not in ('APPROVED', 'DECLINED') then
    raise exception 'decision must be APPROVED or DECLINED'
      using errcode = '22023';
  end if;

  -- Compare-and-set on PENDING: a concurrent decision or withdrawal wins and
  -- this one returns no row.
  update public.event_excuses
     set status = p_decision,
         decided_by = p_decided_by,
         decided_at = now()
   where id = p_excuse_id
     and chapter_id = p_chapter_id
     and status = 'PENDING'
  returning * into v_excuse;

  if not found then
    return;
  end if;

  if p_decision = 'APPROVED' then
    -- Over the sweep's ABSENT (marked_by null: a late excuse) or an EXCUSED.
    -- Never over PRESENT or LATE, so a member who came anyway keeps their
    -- check-in, and never over an ABSENT an officer set: that was a decision
    -- about this member the excuse's receiver may not hold the permission to
    -- reverse. The API refuses both before calling (409); this is the guard.
    insert into public.event_attendance (event_id, user_id, status, excuse_reason, marked_by, marked_at)
    values (v_excuse.event_id, v_excuse.user_id, 'EXCUSED', v_excuse.reason, p_decided_by, now())
    on conflict (event_id, user_id) do update
      set status = 'EXCUSED',
          excuse_reason = excluded.excuse_reason,
          marked_by = excluded.marked_by,
          marked_at = excluded.marked_at
      where public.event_attendance.status = 'EXCUSED'
         or (public.event_attendance.status = 'ABSENT'
             and public.event_attendance.marked_by is null);
  elsif p_mark_absent then
    -- The sweep already ran for this event and skipped the member while the
    -- excuse was pending: count them as it would have, recording who decided.
    insert into public.event_attendance (event_id, user_id, status, marked_by, marked_at)
    values (v_excuse.event_id, v_excuse.user_id, 'ABSENT', p_decided_by, now())
    on conflict (event_id, user_id) do nothing;
  end if;

  return next v_excuse;
end;
$$;

-- Both write the point ledger, and who may call them is decided in the API
-- (the event's organizer, the event's invitees), not in table RLS, so EXECUTE
-- is the service role's alone, as `roll_call_check_in`'s is.
revoke execute on function public.set_event_attendance_mark(uuid, uuid, uuid, text, uuid, integer, text, timestamptz, boolean, boolean, boolean) from public;
revoke execute on function public.mark_event_attendance_here(uuid, uuid[], uuid, uuid, integer, text, timestamptz) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.set_event_attendance_mark(uuid, uuid, uuid, text, uuid, integer, text, timestamptz, boolean, boolean, boolean) from anon;
    revoke execute on function public.mark_event_attendance_here(uuid, uuid[], uuid, uuid, integer, text, timestamptz) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.set_event_attendance_mark(uuid, uuid, uuid, text, uuid, integer, text, timestamptz, boolean, boolean, boolean) from authenticated;
    revoke execute on function public.mark_event_attendance_here(uuid, uuid[], uuid, uuid, integer, text, timestamptz) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.set_event_attendance_mark(uuid, uuid, uuid, text, uuid, integer, text, timestamptz, boolean, boolean, boolean) to service_role;
    grant execute on function public.mark_event_attendance_here(uuid, uuid[], uuid, uuid, integer, text, timestamptz) to service_role;
  end if;
end
$$;
