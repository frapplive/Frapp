-- Fixture (#7639): a type change rewrites every value.
alter table public.chapters alter column member_count type smallint using member_count::smallint;
