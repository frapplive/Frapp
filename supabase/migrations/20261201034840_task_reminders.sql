-- Task reminders from chat (#6485, asked by Winston; `spec/behavior/tasks.md`
-- § Reminders from chat, `spec/behavior/chat/README.md` § Mentioning a task).
--
-- WHAT CHANGES
--
-- `task_reminders`, one row per counted reminder: a member mentioned a task in
-- a chat message, and its assignee was pinged (for a task for everyone, each
-- open copy's member, one row each). Who sent it, the message it was
-- in, who was reminded and when. The API writes it, through
-- `record_task_reminder`, only after its own checks (the sender can see the
-- task, it is open, the assignee isn't the sender and can read the channel);
-- the function owns the one rule a check-then-insert would race: at most one
-- counted reminder per task (per group, for a task for everyone) per sender
-- per hour.
--
-- `tasks.reminder_count`, the number of those rows, kept by a trigger so every
-- read of a task carries it without a join. Additive only: one row per
-- (task, message), so a retried send can't count twice, and nothing
-- decrements it. A deleted message or a deleted sender leaves its count.
--
-- RLS on and no policies: the API reads and writes with the service role.
--
-- Locks. The foreign keys add triggers to `tasks`, `chapters`, `users` and
-- `chat_messages`, each taking a SHARE ROW EXCLUSIVE lock until commit; the
-- table is new and empty, so that is milliseconds. The new column has a
-- constant default, so adding it rewrites nothing. Replacing the tasks
-- calendar trigger takes a SHARE ROW EXCLUSIVE lock on `tasks` for the
-- statement, also milliseconds.

create table if not exists public.task_reminders (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  sender_id uuid references public.users(id) on delete set null,
  assignee_id uuid references public.users(id) on delete set null,
  message_id uuid references public.chat_messages(id) on delete set null,
  -- A copy of a task for everyone: the limit is per sender per group.
  group_id uuid references public.task_groups(id) on delete set null,
  created_at timestamptz not null default now(),
  -- A retried send is the same message: it can't count a second time.
  constraint task_reminders_task_message_key unique (task_id, message_id)
);

alter table public.task_reminders enable row level security;

-- The hourly limit's reads: this task's, or this group's, reminders from
-- this sender, newest first.
create index if not exists idx_task_reminders_task_sender
  on public.task_reminders (task_id, sender_id, created_at desc);
create index if not exists idx_task_reminders_group_sender
  on public.task_reminders (group_id, sender_id, created_at desc)
  where group_id is not null;
create index if not exists idx_task_reminders_chapter
  on public.task_reminders (chapter_id);
create index if not exists idx_task_reminders_sender
  on public.task_reminders (sender_id) where sender_id is not null;
create index if not exists idx_task_reminders_assignee
  on public.task_reminders (assignee_id) where assignee_id is not null;
create index if not exists idx_task_reminders_message
  on public.task_reminders (message_id) where message_id is not null;

comment on table public.task_reminders is
  'One counted reminder (#6485): a member mentioned a task in chat and its assignee was pinged. Written only through record_task_reminder, which holds the one-per-task-per-sender-per-hour limit. See 20261201034840_task_reminders.sql.';

alter table public.tasks
  add column if not exists reminder_count integer not null default 0;

comment on column public.tasks.reminder_count is
  'How many counted chat reminders the task has had (#6485): the rows of task_reminders, kept by its insert trigger. Never decremented.';

create or replace function public.task_reminders_count()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  update public.tasks
     set reminder_count = reminder_count + 1
   where id = new.task_id;
  return new;
end;
$$;

-- A trigger function needs no grant; it is not an RPC. Supabase grants
-- `anon` and `authenticated` execute directly, so they are revoked by name
-- (guarded: the roles are absent in bare Postgres).
revoke all on function public.task_reminders_count() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.task_reminders_count() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.task_reminders_count() from authenticated;
  end if;
end
$$;

drop trigger if exists task_reminders_count on public.task_reminders;
create trigger task_reminders_count
  after insert on public.task_reminders
  for each row execute function public.task_reminders_count();

-- A count is not something a calendar shows. `tasks_mark_google_calendar_due`
-- (20261113040008) pulls every active Google Calendar connection in the
-- chapter forward on any change to a task, so without this each counted
-- reminder would resync the chapter's calendars for nothing. The trigger is
-- split: inserts and deletes as before, and an update only when something
-- other than `reminder_count` changed.
drop trigger if exists tasks_mark_google_calendar_due on public.tasks;
create trigger tasks_mark_google_calendar_due
  after insert or delete on public.tasks
  for each row
  execute function public.google_calendar_mark_chapter_due();

drop trigger if exists tasks_mark_google_calendar_due_on_update on public.tasks;
create trigger tasks_mark_google_calendar_due_on_update
  after update on public.tasks
  for each row
  when ((to_jsonb(old) - 'reminder_count') is distinct from (to_jsonb(new) - 'reminder_count'))
  execute function public.google_calendar_mark_chapter_due();

-- Record one reminder, or answer false when it isn't counted: the sender
-- reminded about this task (or, for a copy of a task for everyone, any copy of
-- its group) within the window from another message already, or this message
-- already counted for this task. One message reminds every open copy of a
-- group, so its own rows never hold it back. The advisory lock serializes one
-- sender's sends about one task or group, so two at once can't both pass the
-- window check.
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

-- Service role only. The roles are absent in bare Postgres (PGlite in CI),
-- so each is guarded.
revoke execute on function public.record_task_reminder(uuid, uuid, uuid, uuid, uuid, uuid, integer) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.record_task_reminder(uuid, uuid, uuid, uuid, uuid, uuid, integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.record_task_reminder(uuid, uuid, uuid, uuid, uuid, uuid, integer) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.record_task_reminder(uuid, uuid, uuid, uuid, uuid, uuid, integer) to service_role;
  end if;
end
$$;
