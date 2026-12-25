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
--    of the name, in any order ("jor smi", "clean high"). Both sides go
--    through `chapter_directory_normalize`, the rule the chapter directory's
--    search already matches word starts by, so accents, apostrophes and
--    hyphens don't matter. Whatever matched before still matches beside it:
--    the same full-text query over the same stored vectors, an event's
--    description included.
-- 2. `search_name_patterns`: the typed words as LIKE patterns. None for a
--    search that uses an operator (a quoted phrase, `or`, a leading `-`): the
--    full-text query alone answers that, or a word meant to be excluded would
--    bring its event back.
-- 3. Which rows a cut list keeps. A part of a word matches more, and the API
--    shows the first few, so an event found by its name comes before one found
--    by its description, then what is still ahead, soonest first, then the
--    latest past. People whose name starts with what was typed come first,
--    then A to Z.
-- 4. `idx_events_search` and `idx_users_display_name_search` go. Both searches
--    read one chapter's rows through its `chapter_id` index, and nothing else
--    read either one. The stored vectors stay.
--
-- NO INDEX ON THE NAMES
--
-- Each search normalizes every name in one chapter, about 12 microseconds a
-- row. The times on a large chapter are in the pull request. If a chapter ever
-- holds tens of thousands of events, store the normalized name in a generated
-- column as `chapter_directory.search_text` does.
--
-- Access is unchanged. Each function reads one chapter's rows, and the API
-- drops events the caller may not see.
--
-- Promotion: before the API that calls these. The API it replaces keeps
-- working: it reads the stored vectors, which stay. Writes no data. Check:
--   select count(*) from pg_proc where proname in
--     ('search_events', 'search_members', 'search_name_patterns');  -- 3
-- Rollback: deploy the older API first, then a later forward migration:
--   drop function public.search_events(uuid, text, integer);
--   drop function public.search_members(uuid, text, integer);
--   drop function public.search_name_patterns(text);
--   create index idx_events_search on public.events using gin (search_vector);
--   create index idx_users_display_name_search
--     on public.users using gin (display_name_search);

create or replace function public.search_name_patterns(p_query text)
returns text[]
language sql
immutable
parallel safe
set search_path = public, pg_temp
as $$
  select case
    -- A dash with a space after it is punctuation ("Rush - Round 1").
    when p_query !~* '"|(^|[\s()&|!])(-\S|or(\s|$))' then (
      -- Null, not an empty list, for a query with no letters or digits: every
      -- name is LIKE ALL of an empty list.
      select array_agg('% ' || w.word || '%')
      from unnest(
        string_to_array(public.chapter_directory_normalize(p_query), ' ')
      ) as w(word)
      where w.word <> ''
    )
  end
$$;

comment on function public.search_name_patterns(text) is
  'The words of a search as LIKE ALL patterns over a space-led chapter_directory_normalize(name), one per word, each matching the start of a word. Null when the search uses a quote, `or` or a leading minus, or has no letters or digits. See 20261225015515_search_names_as_typed.sql.';

create or replace function public.search_events(
  p_chapter_id uuid,
  p_query text,
  p_limit integer default 10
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
      ' ' || public.chapter_directory_normalize(e.name) like all (q.patterns),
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
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

comment on function public.search_events(uuid, text, integer) is
  'Event search for GET /v1/search: one chapter''s events whose name has a word starting with each word typed, or that match the full-text query over name and description. Name matches first, then soonest ahead, then latest past. The API drops events the caller may not see. See 20261225015515_search_names_as_typed.sql.';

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
      ' ' || public.chapter_directory_normalize(p_query) || '%' as leading
  )
  select m.*
  from q
  cross join public.members m
  join public.users u on u.id = m.user_id
  cross join lateral (
    select ' ' || public.chapter_directory_normalize(u.display_name) as name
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

comment on function public.chapter_directory_normalize(text) is
  'The normalization the chapter directory''s search, and GET /v1/search''s people and events, apply to names and queries alike: lowercase, accents folded, apostrophes dropped, & spelled out, other punctuation a space. See 20261107043000_chapter_directory_search.sql.';

drop index if exists public.idx_events_search;
drop index if exists public.idx_users_display_name_search;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.search_name_patterns(text)',
    'public.search_events(uuid, text, integer)',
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
