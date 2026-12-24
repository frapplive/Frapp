-- Nobody misses a council invite or a request to join (#8916,
-- `spec/architecture/school-layer.md` § 2.4 "Telling the other side").
--
-- 1. `council_chapters` gains what the link still owes: `notice_due_at` (null
--    owes nothing), `notice_sent` (how many times the other side was told
--    while it waited), `notice_attempts` (tries at the notice that is due) and
--    `notice_in_app` (that one is in their notifications already, so a retry
--    sends the emails alone). `sent_at` is the day the other side sees: when
--    it was asked, or when a held invite went out.
-- 2. A trigger opens it: a proposal owes the other side a notice, an answer
--    owes one to whoever asked, and any other step owes nothing.
-- 3. `claim_council_link_notices` hands each due notice out once. An
--    unapproved council's invites wait until it is approved.
--
-- Promotion: before the API that reads it; the live API ignores the columns.
-- Writes data: a proposal already waiting becomes due at once, since nobody
-- was ever told about it. Check:
--   select status, count(*) from council_chapters
--    where notice_due_at is not null group by status;
-- Rollback: a forward migration that drops trigger council_chapters_owe_notice
-- and functions owe_council_link_notice() and
-- claim_council_link_notices(integer, uuid), then the five columns, once no
-- deployed API reads them.

alter table public.council_chapters
  add column if not exists notice_due_at   timestamptz,
  add column if not exists notice_sent     smallint not null default 0,
  add column if not exists notice_attempts smallint not null default 0,
  add column if not exists notice_in_app   boolean not null default false,
  add column if not exists sent_at         timestamptz not null default now();

update public.council_chapters set sent_at = created_at;

comment on column public.council_chapters.notice_due_at is
  'When the notice this link owes goes next (#8916). Null: nothing owed.';
comment on column public.council_chapters.notice_sent is
  'How many times the side that has to answer was told while it waited.';
comment on column public.council_chapters.notice_attempts is
  'Tries at the notice that is due. Zero again once it goes.';
comment on column public.council_chapters.notice_in_app is
  'Whether the notice that is due already reached their notifications.';
comment on column public.council_chapters.sent_at is
  'When the other side was asked: a held invite''s is when it went out.';

create index if not exists idx_council_chapters_notice_due
  on public.council_chapters (notice_due_at) where notice_due_at is not null;

-- Due five minutes on: the API sends right after the step, and the sweep only
-- picks up one that died.
create or replace function public.owe_council_link_notice()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return new;
  end if;
  new.notice_sent := 0;
  new.notice_attempts := 0;
  new.notice_in_app := false;
  if new.status = 'proposed'
     or (tg_op = 'UPDATE' and old.status = 'proposed'
         and new.status in ('accepted', 'declined')) then
    new.notice_due_at := now() + interval '5 minutes';
  else
    new.notice_due_at := null;
  end if;
  return new;
end;
$$;

revoke all on function public.owe_council_link_notice() from public, anon, authenticated;

drop trigger if exists council_chapters_owe_notice on public.council_chapters;
create trigger council_chapters_owe_notice
  before insert or update of status on public.council_chapters
  for each row execute function public.owe_council_link_notice();

update public.council_chapters
   set notice_due_at = now()
 where status = 'proposed' and notice_due_at is null and notice_sent = 0;

-- The notices that are due, or the one link's when `p_link_id` names it and
-- nobody has tried yet. Each claim pushes the next try back (30 minutes,
-- doubling, a day at most), so one an API died sending goes again. An answer
-- is tried six times; a proposal until it goes, since the other side has to
-- hear of it.
create or replace function public.claim_council_link_notices(
  p_limit integer,
  p_link_id uuid default null
)
returns setof public.council_chapters
language sql
security definer
set search_path = public, pg_temp
as $$
  with due as (
    select l.id, l.council_id
      from public.council_chapters l
      join public.chapters council on council.id = l.council_id
     where l.notice_due_at is not null
       and (l.status = 'proposed' or l.notice_attempts < 6)
       and not (l.status = 'proposed'
                and l.proposed_by_side = 'council'
                and council.council_verified_at is null)
       and case
             when p_link_id is null then l.notice_due_at <= now()
             else l.id = p_link_id and l.notice_sent = 0 and l.notice_attempts = 0
           end
     order by l.notice_due_at
     limit greatest(p_limit, 0)
     for update of l skip locked
  )
  update public.council_chapters l
     set notice_attempts = l.notice_attempts + 1,
         sent_at = case
           when l.status = 'proposed' and l.proposed_by_side = 'council' and l.notice_sent = 0
           then greatest(l.sent_at, council.council_verified_at)
           else l.sent_at
         end,
         notice_due_at = now() + least(
           interval '30 minutes' * power(2, least(l.notice_attempts, 10)),
           interval '1 day'
         )
    from due
    join public.chapters council on council.id = due.council_id
   where l.id = due.id
  returning l.*;
$$;

revoke all on function public.claim_council_link_notices(integer, uuid) from public, anon, authenticated;
grant execute on function public.claim_council_link_notices(integer, uuid) to service_role;
