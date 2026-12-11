-- Fixture (#7639 review): drops between two function bodies. A splitter that
-- read both bodies as one quoted span hid the drops.
create or replace function public.a() returns void language sql as $$ select 1; $$;
alter table public.members drop column legacy_role;
drop table public.old_things;
create or replace function public.b() returns void language sql as $$ select 2; $$;
