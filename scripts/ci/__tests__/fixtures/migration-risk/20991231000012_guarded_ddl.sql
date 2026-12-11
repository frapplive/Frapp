-- Fixture (#7639): the guarded DDL most migrations carry keeps every row.
do $$
begin
  if not exists (select 1 from pg_policies where policyname = 'p') then
    create policy p on public.chapters for select using (true);
  end if;
end
$$;
insert into public.event_types (id, name) values ('x', 'X') on conflict (id) do nothing;
select pg_notify('pgrst', 'reload schema');
alter table public.chapters add column if not exists motto text;
drop policy if exists old_p on public.chapters;
