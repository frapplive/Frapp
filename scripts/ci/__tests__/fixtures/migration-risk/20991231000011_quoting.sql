-- Fixture (#7639 review): quoting that once merged the statements after it.
insert into public.notes (body) values (E'it\'s; fine');
do $d1$ begin drop table public.old_a; end $d1$;
do language plpgsql $$ begin truncate public.old_b; end $$;
