-- The corpus search reads the question once, not once per passage (#8551).
--
-- `match_corpus_chunks` is Ask's search over a chapter's documents, minutes
-- and chat. On a chapter of 22,000 passages it took 6.7 s on staging, and
-- anything beside it (a cold cache, a second search) passed the 8 s statement
-- timeout, which failed the member's question (Sentry FRAPP-API-2N).
--
-- Two causes, both in how the statement was written:
--
-- * The question's vector arrives as text and was cast to `vector` inside the
--   scan, so its 1,536 numbers were parsed again for every passage. That was
--   most of the time. The question's words were parsed per passage too.
-- * The two result lists (40 rows each) were joined by comparing every
--   passage in the chapter with every row of both.
--
-- Now the question is parsed once (`asked`), and only the passages found are
-- fetched, by id. Same arguments, checks, rows, ranks and grants. Measured
-- locally on 22,000 made-up passages: 3.4 s before, 0.8 s after.
--
-- Promotion: replaces one function; writes no data, touches no table, and is
-- safe before or after the API, which calls it unchanged. Check: an Ask
-- question answers, and in the Supabase SQL editor
--   select prosrc like '%asked as materialized%' from pg_proc
--    where proname = 'match_corpus_chunks';   -- true, one row
-- Rollback: a forward migration that re-runs the `create or replace function
-- public.match_corpus_chunks` statement from
-- 20261113204057_ask_agent_corpus_filters.sql.

create or replace function public.match_corpus_chunks(
  p_chapter_id uuid,
  p_user_id uuid,
  p_query text,
  p_embedding text,
  p_embedding_model text,
  p_limit integer default 40,
  p_source_types text[] default null,
  p_channel_ids uuid[] default null,
  p_author_id uuid default null,
  p_since timestamptz default null,
  p_until timestamptz default null
)
returns table (
  chunk_id uuid,
  corpus_source_id uuid,
  source_type text,
  source_id uuid,
  title text,
  heading text,
  content text,
  page_start integer,
  page_end integer,
  source_at timestamptz,
  decays boolean,
  dense_rank integer,
  sparse_rank integer,
  distance double precision,
  author_ids uuid[],
  anchor_id uuid,
  anchor_at timestamptz,
  message_count integer,
  left_out_count integer,
  channel_id uuid
)
language sql
stable
security invoker
set search_path = public, extensions, pg_temp
as $$
  with allowed as (
    select 1
      from public.members m
     where m.chapter_id = p_chapter_id
       and m.user_id = p_user_id
       and (auth.uid() is null
            or exists (select 1 from public.users u
                        where u.id = p_user_id
                          and u.supabase_auth_id = auth.uid()))
  ),
  -- The question as the two halves compare it, worked out once. Written into
  -- them directly, `p_embedding::vector` is parsed from its 1,536 decimals
  -- again for every passage: Postgres plans this body without the arguments'
  -- values, so the cast is not a constant it can fold.
  asked as materialized (
    select p_embedding::extensions.vector(1536) as embedding,
           nullif(replace(plainto_tsquery('english'::regconfig, coalesce(p_query, ''))::text, '&', '|'), '')::tsquery as words
  ),
  scoped as not materialized (
    select c.id, c.embedding, c.embedding_model, c.content_search
      from public.corpus_chunks c
      join public.corpus_sources s on s.id = c.corpus_source_id
     where c.chapter_id = p_chapter_id
       and s.chapter_id = p_chapter_id
       and s.status = 'indexed'
       and s.indexed_revision = s.revision
       and exists (select 1 from allowed)
       and (p_source_types is null or s.source_type = any (p_source_types))
       and (p_channel_ids is null
            or s.source_type <> 'chat_message'
            or exists (select 1
                         from public.corpus_chat_windows w
                        where w.id = s.source_id
                          and w.chapter_id = p_chapter_id
                          and w.channel_id = any (p_channel_ids)))
       and (p_author_id is null or c.author_ids @> array[p_author_id])
       and (p_since is null or coalesce(c.anchor_at, s.source_at) >= p_since)
       and (p_until is null or coalesce(c.anchor_at, s.source_at) < p_until)
  ),
  dense as (
    select d.id, d.dist,
           (row_number() over (order by d.dist, d.id))::integer as rn
      from (
        select sc.id,
               (sc.embedding <=> (select a.embedding from asked a))::double precision as dist
          from scoped sc
         where sc.embedding_model = p_embedding_model
         order by dist, sc.id
         limit greatest(least(p_limit, 200), 0)
      ) d
  ),
  sparse as (
    select t.id,
           (row_number() over (order by t.score desc, t.id))::integer as rn
      from (
        select sc.id, ts_rank_cd(sc.content_search, (select a.words from asked a), 32) as score
          from scoped sc
         where sc.content_search @@ (select a.words from asked a)
         order by score desc, sc.id
         limit greatest(least(p_limit, 200), 0)
      ) t
  ),
  -- At most p_limit ids from each half. Both halves read only `scoped`, so
  -- the rows fetched by id below have passed every check in it.
  found as materialized (
    select coalesce(d.id, sp.id) as id, d.rn as dense_rank, d.dist,
           sp.rn as sparse_rank
      from dense d
      full join sparse sp on sp.id = d.id
  )
  select c.id, c.corpus_source_id, s.source_type, s.source_id,
         coalesce(s.title, ''), c.heading, c.content, c.page_start,
         c.page_end, s.source_at, s.decays, f.dense_rank, f.sparse_rank,
         f.dist, c.author_ids, c.anchor_id, c.anchor_at, c.message_count,
         s.left_out_count, cw.channel_id
    from found f
    join public.corpus_chunks c on c.id = f.id
    join public.corpus_sources s on s.id = c.corpus_source_id
    left join public.corpus_chat_windows cw
      on s.source_type = 'chat_message'
     and cw.id = s.source_id
     and cw.chapter_id = p_chapter_id;
$$;
