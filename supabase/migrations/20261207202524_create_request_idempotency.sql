-- Create idempotency for POST /v1/tasks, /v1/service-entries and /v1/events
-- (#3984)
--
-- The `/task`, `/hours` and `/event` slash commands each send a client-minted
-- UUIDv4 (`client_message_id`), but until now it reached only the chat card,
-- which `idx_chat_messages_dedupe` dedupes. The row itself had no key, so a
-- request whose answer was lost and was sent again wrote a second task, entry
-- or event. `POST /v1/points/adjust` closed the same hole in 20260905020000;
-- this gives the other three heavy commands the same shape:
--
--   * a NULLABLE text column, so every existing row stays valid and nothing is
--     backfilled;
--   * a PARTIAL unique index on (chapter_id, client_message_id), so the
--     dashboard creates, which send no key, are not constrained at all.
--
-- What keeps a reused or guessed key from answering with someone else's row is
-- the service, not the index: a key matches only a row the same member made
-- (spec/behavior/chat/integrations.md § Slash command dispatch).
--
-- Only the row a request makes carries its key. A task series' later copies
-- (`insert_task_series_copy`), a group's copies, and an event series'
-- occurrences are written with none, so they never collide with it.

alter table public.tasks
  add column if not exists client_message_id text;

create unique index if not exists idx_tasks_create_dedupe
  on public.tasks (chapter_id, client_message_id)
  where client_message_id is not null;

comment on column public.tasks.client_message_id is
  'Client-minted idempotency key of the POST /v1/tasks that made this row; NULL on every other path. Contract: spec/behavior/chat/integrations.md § Slash command dispatch.';

alter table public.service_entries
  add column if not exists client_message_id text;

create unique index if not exists idx_service_entries_create_dedupe
  on public.service_entries (chapter_id, client_message_id)
  where client_message_id is not null;

comment on column public.service_entries.client_message_id is
  'Client-minted idempotency key of the POST /v1/service-entries that made this row; NULL on every other path. Contract: spec/behavior/chat/integrations.md § Slash command dispatch.';

alter table public.events
  add column if not exists client_message_id text;

create unique index if not exists idx_events_create_dedupe
  on public.events (chapter_id, client_message_id)
  where client_message_id is not null;

comment on column public.events.client_message_id is
  'Client-minted idempotency key of the POST /v1/events that made this row (a series head, never its occurrences); NULL on every other path. Contract: spec/behavior/chat/integrations.md § Slash command dispatch.';

-- A repeating task is made by `create_task_series`, which writes the series and
-- its first copy in one transaction. The key goes on that first copy inside the
-- same transaction, so a duplicate key takes the whole series back out rather
-- than leaving one behind.
--
-- Same body as 20261126033214, plus `p_client_message_id`. A trailing argument
-- with a default, so an API revision still running during a deploy (named
-- arguments without it) resolves to the new function.
drop function if exists public.create_task_series(uuid, uuid, text, text, uuid, int, text, text[], time, text, date, timestamptz, timestamptz, date, jsonb, boolean);

create or replace function public.create_task_series(
  p_chapter_id uuid,
  p_created_by uuid,
  p_title text,
  p_description text,
  p_assignee_id uuid,
  p_point_reward int,
  p_proof_kind text,
  p_subtask_titles text[],
  p_due_time time,
  p_recurrence_rule text,
  p_first_due_date date,
  p_first_due_at timestamptz,
  p_latest_due_at timestamptz,
  p_next_due_date date,
  p_attachments jsonb default '[]'::jsonb,
  p_fixed_deadline boolean default false,
  p_client_message_id text default null
)
returns setof public.tasks
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_series public.task_series;
  v_task public.tasks;
begin
  insert into public.task_series (
    chapter_id, created_by, title, description, assignee_id, point_reward,
    proof_kind, subtask_titles, due_time, recurrence_rule, first_due_date,
    next_due_date, latest_due_at, made_count, attachments, fixed_deadline
  )
  values (
    p_chapter_id, p_created_by, p_title, p_description, p_assignee_id,
    p_point_reward, p_proof_kind, coalesce(p_subtask_titles, '{}'), p_due_time,
    p_recurrence_rule, p_first_due_date, p_next_due_date, p_latest_due_at, 1,
    coalesce(p_attachments, '[]'::jsonb), coalesce(p_fixed_deadline, false)
  )
  returning * into v_series;

  select * into v_task
    from public.insert_task_series_copy(
      v_series, p_first_due_date, p_first_due_at
    );

  if v_task.id is not null and p_client_message_id is not null then
    update public.tasks
       set client_message_id = p_client_message_id
     where id = v_task.id
    returning * into v_task;
  end if;

  if v_task.id is not null then
    return next v_task;
  end if;
end;
$$;

-- Written through the API's service role only, as before.
revoke execute on function public.create_task_series(uuid, uuid, text, text, uuid, int, text, text[], time, text, date, timestamptz, timestamptz, date, jsonb, boolean, text) from public;

do $$
declare
  v_fn constant text :=
    'public.create_task_series(uuid, uuid, text, text, uuid, int, text, text[], time, text, date, timestamptz, timestamptz, date, jsonb, boolean, text)';
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute format('revoke execute on function %s from anon', v_fn);
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute format('revoke execute on function %s from authenticated', v_fn);
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute format('grant execute on function %s to service_role', v_fn);
  end if;
end $$;
