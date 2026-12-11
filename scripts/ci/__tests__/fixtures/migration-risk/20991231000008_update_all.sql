-- Fixture (#7639): an update with no where rewrites the whole column, one
-- with a where doesn't count.
update public.chapters set slug = lower(slug) where slug <> lower(slug);
update public.chapters set display_name = name;
