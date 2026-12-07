-- An officer's profile correction checks and writes in one locked step (#4484).
--
-- `PATCH /v1/members/{id}/profile` lets an officer fix another member's
-- display name or graduation year (#4367). Both live on the shared `users`
-- row, so the API refuses a member who also belongs to another chapter
-- (`spec/behavior/members.md` § Profiles, Officer corrections). It checked
-- that with one read and wrote with another, so an invite to a second chapter
-- redeemed between the two let one chapter's officer rename someone another
-- chapter now shows, with no audit line there.
--
-- A single `update … where not exists (select … from members …)` doesn't
-- close it: under READ COMMITTED the statement can't see a membership whose
-- insert commits after its snapshot. The insert's foreign key check takes
-- `FOR KEY SHARE` on the `users` row, which conflicts with `FOR UPDATE`, so
-- this function locks the row first and reads memberships after the lock
-- (plpgsql takes a fresh snapshot per statement). Either the insert committed
-- first and the check sees it, or the insert waits for this transaction and
-- lands after a correction made while the person was in one chapter.
--
-- Returns:
--   'written'        the fields asked for were written (an unchanged value
--                    still counts; the API sends only changed fields);
--   'other_chapter'  the person belongs to a chapter other than p_chapter_id,
--                    nothing written;
--   'not_member'     the person is no longer in p_chapter_id (removed, or
--                    left, while the request ran), nothing written;
--   'missing'        no live users row (absent or tombstoned), nothing written.
--
-- Access is the caller's job, unchanged: the API checks the officer's
-- permission and rank before calling. Executable by service_role only.
--
-- Additive: one function, no table or data change.

create or replace function public.correct_single_chapter_user_profile(
  p_user_id             uuid,
  p_chapter_id          uuid,
  p_set_display_name    boolean,
  p_display_name        text,
  p_set_graduation_year boolean,
  p_graduation_year     integer
)
returns text
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
begin
  perform 1
    from public.users
   where id = p_user_id
     and deleted_at is null
     for update;
  if not found then
    return 'missing';
  end if;

  if exists (
    select 1
      from public.members
     where user_id = p_user_id
       and chapter_id <> p_chapter_id
  ) then
    return 'other_chapter';
  end if;

  if not exists (
    select 1
      from public.members
     where user_id = p_user_id
       and chapter_id = p_chapter_id
  ) then
    return 'not_member';
  end if;

  if coalesce(p_set_display_name, false)
     or coalesce(p_set_graduation_year, false) then
    update public.users
       set display_name = case when p_set_display_name
                               then p_display_name else display_name end,
           graduation_year = case when p_set_graduation_year
                                  then p_graduation_year else graduation_year end
     where id = p_user_id;
  end if;
  return 'written';
end;
$$;

comment on function public.correct_single_chapter_user_profile(uuid, uuid, boolean, text, boolean, integer) is
  'Officer profile correction (#4484): locks the live users row, refuses when the person belongs to a chapter other than p_chapter_id, refuses when they are no longer in it, else writes the fields asked for. Returns written | other_chapter | not_member | missing. Executable by service_role only.';

revoke execute on function public.correct_single_chapter_user_profile(uuid, uuid, boolean, text, boolean, integer) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.correct_single_chapter_user_profile(uuid, uuid, boolean, text, boolean, integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.correct_single_chapter_user_profile(uuid, uuid, boolean, text, boolean, integer) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.correct_single_chapter_user_profile(uuid, uuid, boolean, text, boolean, integer) to service_role;
  end if;
end;
$$;
