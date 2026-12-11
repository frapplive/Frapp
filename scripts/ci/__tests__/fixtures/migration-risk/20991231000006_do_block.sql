-- Fixture (#7639): a do block runs at apply time.
do $$
begin
  if exists (select 1 from public.chapters) then
    truncate public.chapter_invites;
  end if;
end
$$;
