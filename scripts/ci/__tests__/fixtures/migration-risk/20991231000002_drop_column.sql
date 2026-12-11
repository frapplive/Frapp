-- Fixture (#7639): a column only the previous build selects. The new build
-- stopped reading it; the build serving today still does.
alter table public.chapters drop column legacy_slug;
