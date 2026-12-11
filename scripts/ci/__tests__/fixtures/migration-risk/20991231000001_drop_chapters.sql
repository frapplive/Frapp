-- Fixture (#7639): breaks every API build, since /health/ready reads chapters.
drop table public.chapters cascade;
