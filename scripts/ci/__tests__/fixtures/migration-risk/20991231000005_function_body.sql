-- Fixture (#7639): a function whose body deletes rows when it is CALLED, not
-- when the migration applies, so it removes nothing now.
create or replace function public.purge_expired_invites() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.chapter_invites where expires_at < now();
  update public.chapters set name = name;
end;
$$;
alter table public.chapters alter column name set default 'x';
alter table public.chapters drop constraint if exists chapters_name_check;
