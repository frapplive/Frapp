-- Fixture (#7639 review): rewrites a narrow pattern list missed. Each is a statement
-- of its own, so each must be named.
update public.chapters c set name = lower(name);
update only public.chapters set name = lower(name);
update public.chapters set name = (select n.name from public.names n where n.id = chapters.id);
merge into public.chapters c using public.names n on c.id = n.id when matched then delete;
select public.backfill_chapter_names();
insert into t (id, v) values (1, 'x') on conflict (id) do update set v = excluded.v;
