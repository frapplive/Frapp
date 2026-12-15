-- Nudge someone about a task (#8003, Paul 2026-12-15: "I would like to be
-- able to nudge people on their tasks if they're not done";
-- `spec/behavior/tasks.md` § Nudges).
--
-- WHAT CHANGES
--
-- A nudge is a reminder with no chat message behind it: whoever gave the task,
-- or an officer (`tasks:manage`), presses Nudge and its assignee gets one push.
-- It is a row of `task_reminders` (20261201185031), so `tasks.reminder_count`
-- counts it with the chat reminders, told apart by the new `kind` column
-- ('chat' for a task mentioned in chat, 'nudge' for a press). `message_id`
-- can't tell them apart: a deleted message sets it null.
--
-- `tasks.last_nudged_at` and `tasks.last_nudged_by`, the latest nudge, kept by
-- the reminders' insert trigger, so every read of a task carries it without a
-- join: the task's History line and whether Nudge is open again.
--
-- `record_task_nudge`, the one rule a check-then-insert would race: a task is
-- nudged at most once a window (a day), by anyone (Paul's pick, 2026-12-15).
-- The API checks who may nudge before it calls it.
--
-- `record_task_reminder` (20261201185031) counts only chat reminders in its
-- hourly window, so a nudge doesn't swallow the same person's reminder from
-- chat for the next hour. Otherwise it is unchanged.
--
-- The tasks calendar trigger (split in 20261201185031) leaves the two new
-- columns out too, so a nudge doesn't resync the chapter's Google Calendars.
--
-- Locks. The new columns have constant defaults (null, 'chat'), so adding them
-- rewrites nothing; the foreign key adds triggers to `users`, a SHARE ROW
-- EXCLUSIVE lock for milliseconds. Replacing the trigger takes the same lock
-- on `tasks` for the statement.

alter table public.task_reminders
  add column if not exists kind text not null default 'chat';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'task_reminders_kind_check'
  ) then
    alter table public.task_reminders
      add constraint task_reminders_kind_check check (kind in ('chat', 'nudge'));
  end if;
end
$$;

comment on column public.task_reminders.kind is
  'chat: the task was mentioned in a chat message (#6485). nudge: whoever gave it or an officer pressed Nudge (#8003), with no message.';

-- The daily limit's read: this task's nudges, newest first.
create index if not exists idx_task_reminders_task_nudges
  on public.task_reminders (task_id, created_at desc)
  where kind = 'nudge';

alter table public.tasks
  add column if not exists last_nudged_at timestamptz,
  add column if not exists last_nudged_by uuid references public.users(id) on delete set null;

create index if not exists idx_tasks_last_nudged_by
  on public.tasks (last_nudged_by) where last_nudged_by is not null;

comment on column public.tasks.last_nudged_at is
  'When the task was last nudged (#8003): kept by task_reminders'' insert trigger. Null for never.';
comment on column public.tasks.last_nudged_by is
  'Who last nudged the task (#8003), with last_nudged_at.';

create or replace function public.task_reminders_count()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.kind = 'nudge' then
    update public.tasks
       set reminder_count = reminder_count + 1,
           last_nudged_at = new.created_at,
           last_nudged_by = new.sender_id
     where id = new.task_id;
  else
    update public.tasks
       set reminder_count = reminder_count + 1
     where id = new.task_id;
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_mark_google_calendar_due_on_update on public.tasks;
create trigger tasks_mark_google_calendar_due_on_update
  after update on public.tasks
  for each row
  when (
    (to_jsonb(old) - 'reminder_count' - 'last_nudged_at' - 'last_nudged_by')
      is distinct from
    (to_jsonb(new) - 'reminder_count' - 'last_nudged_at' - 'last_nudged_by')
  )
  execute function public.google_calendar_mark_chapter_due();

-- Record one nudge, or answer false when the task was nudged within the
-- window already, by anyone. The advisory lock serializes nudges about one
-- task, so two presses at once can't both pass the window check.
create or replace function public.record_task_nudge(
  p_chapter_id uuid,
  p_task_id uuid,
  p_sender_id uuid,
  p_assignee_id uuid,
  p_window_seconds integer
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(
    hashtextextended('task_nudge:' || p_task_id::text, 0)
  );
  if exists (
    select 1
      from public.task_reminders
     where task_id = p_task_id
       and kind = 'nudge'
       and created_at > now() - make_interval(secs => p_window_seconds)
  ) then
    return false;
  end if;
  insert into public.task_reminders
    (chapter_id, task_id, sender_id, assignee_id, kind)
  values
    (p_chapter_id, p_task_id, p_sender_id, p_assignee_id, 'nudge');
  return true;
end;
$$;

-- Service role only. The roles are absent in bare Postgres (PGlite in CI),
-- so each is guarded.
revoke execute on function public.record_task_nudge(uuid, uuid, uuid, uuid, integer) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.record_task_nudge(uuid, uuid, uuid, uuid, integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.record_task_nudge(uuid, uuid, uuid, uuid, integer) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.record_task_nudge(uuid, uuid, uuid, uuid, integer) to service_role;
  end if;
end
$$;

-- The chat reminders' hourly window, as 20261201185031 wrote it, reading only
-- `kind = 'chat'` rows: a nudge holds back nudges (above), not chat
-- reminders. `create or replace` keeps the grants it was given there.
create or replace function public.record_task_reminder(
  p_chapter_id uuid,
  p_task_id uuid,
  p_group_id uuid,
  p_sender_id uuid,
  p_assignee_id uuid,
  p_message_id uuid,
  p_window_seconds integer
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  inserted integer;
begin
  perform pg_advisory_xact_lock(
    hashtextextended(
      'task_reminder:' || coalesce(p_group_id, p_task_id)::text || ':' || p_sender_id::text,
      0
    )
  );
  if exists (
    select 1
      from public.task_reminders
     where sender_id = p_sender_id
       and kind = 'chat'
       and (
         task_id = p_task_id
         or (p_group_id is not null and group_id = p_group_id)
       )
       and message_id is distinct from p_message_id
       and created_at > now() - make_interval(secs => p_window_seconds)
  ) then
    return false;
  end if;
  insert into public.task_reminders
    (chapter_id, task_id, group_id, sender_id, assignee_id, message_id)
  values
    (p_chapter_id, p_task_id, p_group_id, p_sender_id, p_assignee_id, p_message_id)
  on conflict on constraint task_reminders_task_message_key do nothing;
  get diagnostics inserted = row_count;
  return inserted > 0;
end;
$$;
