-- Search finds a person or an event as the name is typed (#9019).
--
-- WHAT WAS WRONG
--
-- `GET /v1/search` matched people and events with `websearch_to_tsquery
-- ('english', …)` alone, which matches whole stemmed words:
--   * "hig" and "highwa" missed an event named "Highway Cleanup".
--   * English stop words were never indexed, so nobody named Will or Don could
--     be found at all, whole name typed or not.
--   * "jose" missed "José".
--
-- WHAT CHANGES
--
-- 1. `search_events` and `search_members`: every word typed must start a word
--    of the name, in any order ("jor smi", "clean high"). Whatever matched
--    before still matches beside it: the same full-text query over the same
--    stored vectors, an event's description included.
-- 2. `search_name_text`: what a name is compared as. Lowercase, accents
--    dropped, punctuation a space, and the letters of every alphabet kept. A
--    name with an apostrophe is there both ways, "obrien" and "o brien", so
--    "obr", "o'br" and "bri" all find O'Brien. It is not
--    `chapter_directory_normalize`, which keeps only Latin and Greek letters
--    and the accents in its table, so "Phạm" or a name in Cyrillic would be
--    lost.
-- 3. `search_name_patterns`: the typed words as LIKE patterns. None for a
--    search with a quoted phrase or a leading `-`: the full-text query alone
--    answers those, or a word meant to be excluded would bring its event back.
--    `or` needs no such care, since a name with every word typed has either.
-- 4. Which rows a cut list keeps. A part of a word matches more, and the API
--    shows the first few, so an event found by its name comes before one found
--    by its description, then what is still ahead, soonest first, then the
--    latest past. People whose name starts with what was typed come first,
--    then A to Z. `p_offset` reads on when the caller may not see the first
--    events.
-- 5. `idx_events_search` and `idx_users_display_name_search` go. Both searches
--    read one chapter's rows through its `chapter_id` index, and nothing else
--    read either one. The stored vectors stay.
--
-- NO INDEX ON THE NAMES
--
-- Each search normalizes every name in one chapter. The times on a large
-- chapter are in the pull request. If a chapter ever holds tens of thousands
-- of events, store `search_name_text(name)` in a generated column.
--
-- Access is unchanged. Each function reads one chapter's rows, and the API
-- drops events the caller may not see.
--
-- Promotion: before the API that calls these. The API it replaces keeps
-- working: it reads the stored vectors, which stay. Writes no data. Check:
--   select count(*) from pg_proc where proname in ('search_events',
--     'search_members', 'search_name_patterns', 'search_name_text');  -- 4
-- Rollback: deploy the older API first, then a later forward migration:
--   drop function public.search_events(uuid, text, integer, integer);
--   drop function public.search_members(uuid, text, integer);
--   drop function public.search_name_patterns(text);
--   drop function public.search_name_text(text);
--   create index idx_events_search on public.events using gin (search_vector);
--   create index idx_users_display_name_search
--     on public.users using gin (display_name_search);

create or replace function public.search_name_text(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select btrim(
    regexp_replace(
      translate(
        replace(replace(replace(replace(
          lower(
            -- Decomposed, an accent is a mark of its own and drops out.
            regexp_replace(
              normalize(
                case
                  when p_text ~ '[''’‘ʻʼ`]' then
                    regexp_replace(p_text, '[''’‘ʻʼ`]', '', 'g')
                    || ' ' || regexp_replace(p_text, '[''’‘ʻʼ`]', ' ', 'g')
                  else p_text
                end,
                nfkd
              ),
              '[\u0300-\u036f]+', '', 'g'
            ) collate pg_c_utf8
          ),
          '&', ' and '), 'ß', 'ss'), 'æ', 'ae'), 'œ', 'oe'),
        -- A stroke is no mark of its own, and neither is a missing dot.
        'øđłı', 'odli'
      ) collate pg_c_utf8,
      -- Under this collation [:alnum:] is every alphabet's letters, whatever
      -- the database's own collation is.
      '[^[:alnum:]]+', ' ', 'g'
    )
  )
$$;

comment on function public.search_name_text(text) is
  'What GET /v1/search compares a person''s or an event''s name as: lowercase, accents dropped, & spelled out, other punctuation a space, the letters of every alphabet kept, and a name with an apostrophe both joined and split ("obrien o brien"). See 20261225015515_search_names_as_typed.sql.';

create or replace function public.search_name_patterns(p_query text)
returns text[]
language sql
immutable
parallel safe
set search_path = public, pg_temp
as $$
  select case
    when p_query !~ '"|(^|[\s()&|!])-\S' then (
      -- Null, not an empty list, for a query that leaves no words: every name
      -- is LIKE ALL of an empty list.
      select array_agg('% ' || w.word || '%')
      from unnest(
        string_to_array(
          -- A typed apostrophe is dropped: the name has its joined form too.
          public.search_name_text(translate(p_query, '''’‘ʻʼ`', '')), ' '
        )
      ) as w(word)
      where w.word <> ''
    )
  end
$$;

comment on function public.search_name_patterns(text) is
  'The words of a search as LIKE ALL patterns over a space-led search_name_text(name), one per word, each matching the start of a word. Null when the search uses a quote or a leading minus, or leaves no words. See 20261225015515_search_names_as_typed.sql.';

create or replace function public.search_events(
  p_chapter_id uuid,
  p_query text,
  p_limit integer default 10,
  p_offset integer default 0
)
returns setof public.events
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with q as materialized (
    select
      websearch_to_tsquery('english', coalesce(p_query, '')) as ts,
      public.search_name_patterns(p_query) as patterns
  )
  select e.*
  from q
  cross join public.events e
  -- `offset 0` keeps this one evaluation per row; the filter and the order
  -- both read it.
  cross join lateral (
    select coalesce(
      ' ' || public.search_name_text(e.name) like all (q.patterns),
      false
    ) as named
    offset 0
  ) n
  where e.chapter_id = p_chapter_id
    and (n.named or e.search_vector @@ q.ts)
  order by
    n.named desc,
    (to_tsvector('english', e.name) @@ q.ts) desc,
    (e.end_time >= now()) desc,
    case when e.end_time >= now() then e.start_time end,
    e.start_time desc,
    e.id
  limit least(greatest(coalesce(p_limit, 10), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

comment on function public.search_events(uuid, text, integer, integer) is
  'Event search for GET /v1/search: one chapter''s events whose name has a word starting with each word typed, or that match the full-text query over name and description. Name matches first, then soonest ahead, then latest past. The API drops events the caller may not see and reads on from p_offset. See 20261225015515_search_names_as_typed.sql.';

create or replace function public.search_members(
  p_chapter_id uuid,
  p_query text,
  p_limit integer default 10
)
returns setof public.members
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with q as materialized (
    select
      websearch_to_tsquery('english', coalesce(p_query, '')) as ts,
      public.search_name_patterns(p_query) as patterns,
      ' ' || public.search_name_text(translate(p_query, '''’‘ʻʼ`', ''))
        || '%' as leading
  )
  select m.*
  from q
  cross join public.members m
  join public.users u on u.id = m.user_id
  cross join lateral (
    select ' ' || public.search_name_text(u.display_name) as name
    offset 0
  ) n
  -- `users` is every chapter's people: this is what keeps the search to one.
  where m.chapter_id = p_chapter_id
    and (
      coalesce(n.name like all (q.patterns), false)
      or u.display_name_search @@ q.ts
    )
  order by (n.name like q.leading) desc, n.name, m.id
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

comment on function public.search_members(uuid, text, integer) is
  'Member search for GET /v1/search: one chapter''s members whose display name has a word starting with each word typed, or that matches the full-text query. Reads the name alone, never an email. See 20261225015515_search_names_as_typed.sql.';

drop index if exists public.idx_events_search;
drop index if exists public.idx_users_display_name_search;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.search_name_text(text)',
    'public.search_name_patterns(text)',
    'public.search_events(uuid, text, integer, integer)',
    'public.search_members(uuid, text, integer)'
  ] loop
    execute format('revoke execute on function %s from public', fn);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke execute on function %s from anon', fn);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke execute on function %s from authenticated', fn);
    end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', fn);
    end if;
  end loop;
end
$$;
