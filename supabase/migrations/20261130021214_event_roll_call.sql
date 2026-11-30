-- Roll call (#6288): an `events:update` holder ticks members off on the
-- event's roster, and each tick counts like a check-in (PRESENT, the event's
-- points), in place of members scanning a code.
--
-- `checked_in_by` is the officer whose tick made the row. Null on every
-- member's own check-in and on every other officer mark, so it is what tells a
-- roll-call tick apart: only such a row can be unticked, and unticking it
-- reverses the points its tick awarded. `marked_by` can't tell it, since a
-- later status correction writes the officer there on a member's own row too.

alter table public.event_attendance
  add column if not exists checked_in_by uuid references public.users(id) on delete set null;

-- The tick: `check_in_event`'s write, with the officer recorded. One row per
-- member and event, guarded by the same unique index, so a tick that races a
-- member's own check-in (or another officer's tick) inserts nothing, awards
-- nothing and returns no row, which the API maps to its 409.
create or replace function public.roll_call_check_in(
  p_event_id uuid,
  p_user_id uuid,
  p_chapter_id uuid,
  p_check_in_time timestamptz,
  p_point_value integer,
  p_event_name text,
  p_checked_in_by uuid
)
returns setof public.event_attendance
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_attendance public.event_attendance;
begin
  insert into public.event_attendance (
    event_id, user_id, status, check_in_time, excuse_reason, marked_by, checked_in_by
  )
  values (
    p_event_id, p_user_id, 'PRESENT', p_check_in_time, null, p_checked_in_by, p_checked_in_by
  )
  on conflict (event_id, user_id) do nothing
  returning * into v_attendance;

  if not found then
    return;
  end if;

  if p_point_value <> 0 then
    insert into public.point_transactions (
      chapter_id, user_id, amount, category, description, metadata
    )
    values (
      p_chapter_id,
      p_user_id,
      p_point_value,
      'ATTENDANCE',
      'Attendance for event: ' || coalesce(p_event_name, ''),
      jsonb_build_object('event_id', p_event_id, 'roll_call', true)
    );
  end if;

  return next v_attendance;
end;
$$;

-- The untick. Removes the member's row only when a roll-call tick made it and
-- it still says PRESENT (a row an officer has since changed to Late, Excused
-- or Absent is a decision, not a mis-tap), and, in the same transaction,
-- writes the inverse of what the member's attendance for this event earned.
-- The ledger is append-only (`spec/behavior/points.md` § Anti-Fraud), so the
-- award stays and a correction offsets it; summing the event's ATTENDANCE
-- rows makes a tick, untick, tick again come out at one award, and follows
-- the amount actually written, not the event's point value today. Returns
-- whether a row was removed.
create or replace function public.undo_roll_call_check_in(
  p_event_id uuid,
  p_user_id uuid,
  p_chapter_id uuid,
  p_event_name text
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_earned integer;
begin
  delete from public.event_attendance
   where event_id = p_event_id
     and user_id = p_user_id
     and checked_in_by is not null
     and status = 'PRESENT';

  if not found then
    return false;
  end if;

  select coalesce(sum(amount), 0)::integer
    into v_earned
    from public.point_transactions
   where chapter_id = p_chapter_id
     and user_id = p_user_id
     and category = 'ATTENDANCE'
     and metadata ->> 'event_id' = p_event_id::text;

  if v_earned <> 0 then
    insert into public.point_transactions (
      chapter_id, user_id, amount, category, description, metadata
    )
    values (
      p_chapter_id,
      p_user_id,
      -v_earned,
      'ATTENDANCE',
      'Roll call undone for event: ' || coalesce(p_event_name, ''),
      jsonb_build_object('event_id', p_event_id, 'roll_call', true, 'undo', true)
    );
  end if;

  return true;
end;
$$;

-- Both write the point ledger, and who may call them is decided in the API
-- (`events:update`, the event's invitees, the check-in window), not in table
-- RLS, so EXECUTE is the service role's alone, as `check_in_event`'s is.
revoke execute on function public.roll_call_check_in(uuid, uuid, uuid, timestamptz, integer, text, uuid) from public;
revoke execute on function public.undo_roll_call_check_in(uuid, uuid, uuid, text) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.roll_call_check_in(uuid, uuid, uuid, timestamptz, integer, text, uuid) from anon;
    revoke execute on function public.undo_roll_call_check_in(uuid, uuid, uuid, text) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.roll_call_check_in(uuid, uuid, uuid, timestamptz, integer, text, uuid) from authenticated;
    revoke execute on function public.undo_roll_call_check_in(uuid, uuid, uuid, text) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.roll_call_check_in(uuid, uuid, uuid, timestamptz, integer, text, uuid) to service_role;
    grant execute on function public.undo_roll_call_check_in(uuid, uuid, uuid, text) to service_role;
  end if;
end
$$;
