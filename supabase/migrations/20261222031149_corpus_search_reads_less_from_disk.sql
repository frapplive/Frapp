-- The corpus search reads far less from disk (#8551).
--
-- `match_corpus_chunks` compares a question with every passage in the chapter.
-- A passage's vector (6 KB) and word list (2 KB) are stored outside its row,
-- mixed together, so a search whose pages were not in memory read all of them:
-- about 360 MB for 22,000 passages, on a database with 1 GB of memory. On
-- staging the first search after a quiet spell hit the 8 s statement timeout
-- and the second took 7 s; once in memory, a search took 0.4 s.
--
-- `corpus_chunk_search` holds only what a search compares, one row per
-- passage, stored in the row: the ids it filters on, the word list, and the
-- first 768 of the vector's 1,536 numbers at half precision (1.5 KB). The
-- embedding model (Gemini) puts what matters most in the first numbers and is
-- made to be cut at 768, so the nearest passages by those hold the nearest by
-- all 1,536. A search now takes the 5 * p_limit nearest by the first 768,
-- reads the full vector of those only, and ranks them by it. A chapter with
-- fewer passages than that is still searched exactly.
--
-- Checked on the vectors of a real chapter (22,033 passages) with 60 made-up
-- questions: the same 40 nearest passages in the same order for every one.
--
-- Locks: sending a chat message deletes that day's passages, so nothing here
-- may hold a lock on `corpus_chunks` for long. The copy only reads it. The
-- foreign key at the end stops writes to it, for the moment it takes to catch
-- up with what changed during the copy, and waits at most `lock_timeout` for
-- that: if it gives up, rerun it.
--
-- Promotion: safe before or after the API, which calls the same functions
-- with the same arguments. The copy reads every passage once, so allow it a
-- minute. Check: an Ask question answers, and in the Supabase SQL editor
--   select (select count(*) from corpus_chunks)
--        = (select count(*) from corpus_chunk_search);   -- true
-- Rollback: a forward migration that re-runs `match_corpus_chunks` from
-- 20261221205724_corpus_search_reads_question_once.sql, then drops the
-- trigger, its function and the table. `corpus_chunks.content_search`, dropped
-- by the next migration, has to be added back first, which rewrites
-- `corpus_chunks` and blocks chat meanwhile.

set local lock_timeout = '3s';
set local statement_timeout = '10min';

create table public.corpus_chunk_search (
  chunk_id uuid primary key,
  chapter_id uuid not null,
  corpus_source_id uuid not null,
  -- `main` keeps a value in the row unless the row would not fit a page. By
  -- default these would be moved out, which is what made a search slow.
  embedding_model text storage main not null,
  author_ids uuid[] storage main,
  anchor_at timestamptz,
  embedding_head extensions.halfvec(768) storage main not null,
  words tsvector storage main not null
);

comment on table public.corpus_chunk_search is
  'What a corpus search compares, one row per corpus_chunks passage, kept small enough to scan: the first 768 numbers of its embedding and its words. Written by a trigger on corpus_chunks, read by match_corpus_chunks. See 20261222031149_corpus_search_reads_less_from_disk.sql.';

alter table public.corpus_chunk_search enable row level security;
revoke all on table public.corpus_chunk_search from public, anon, authenticated;
grant select, insert, update, delete on table public.corpus_chunk_search to service_role;

insert into public.corpus_chunk_search
select c.id, c.chapter_id, c.corpus_source_id, c.embedding_model, c.author_ids, c.anchor_at,
       extensions.subvector(c.embedding, 1, 768)::extensions.halfvec(768), c.content_search
  from public.corpus_chunks c;

create index idx_corpus_chunk_search_chapter on public.corpus_chunk_search (chapter_id);
create index idx_corpus_chunk_search_words on public.corpus_chunk_search using gin (words);
analyze public.corpus_chunk_search;

-- From here to the end nothing writes to `corpus_chunks`. A passage deleted
-- during the copy goes, one written during it is added, and from then on the
-- foreign key and the trigger keep the two in step. It is a trigger, not a
-- line in `write_corpus_chunks`, because a write already waiting for this
-- migration to finish goes on in the function's old body.
alter table public.corpus_chunk_search
  add constraint corpus_chunk_search_chunk_fk
  foreign key (chunk_id) references public.corpus_chunks (id) on delete cascade not valid;

create function public.write_corpus_chunk_search()
returns trigger
language plpgsql
set search_path = public, extensions, pg_temp
as $$
begin
  insert into public.corpus_chunk_search
    (chunk_id, chapter_id, corpus_source_id, embedding_model, author_ids,
     anchor_at, embedding_head, words)
  values
    (new.id, new.chapter_id, new.corpus_source_id, new.embedding_model,
     new.author_ids, new.anchor_at,
     subvector(new.embedding, 1, 768)::halfvec(768),
     setweight(to_tsvector('english'::regconfig, coalesce(new.heading, '')), 'B')
       || to_tsvector('english'::regconfig, new.content))
  on conflict (chunk_id) do update
    set chapter_id = excluded.chapter_id,
        corpus_source_id = excluded.corpus_source_id,
        embedding_model = excluded.embedding_model,
        author_ids = excluded.author_ids,
        anchor_at = excluded.anchor_at,
        embedding_head = excluded.embedding_head,
        words = excluded.words;
  return null;
end;
$$;

revoke all on function public.write_corpus_chunk_search() from public, anon, authenticated;

create trigger trg_corpus_chunks_search
  after insert or update on public.corpus_chunks
  for each row execute function public.write_corpus_chunk_search();

delete from public.corpus_chunk_search k
 where not exists (select 1 from public.corpus_chunks c where c.id = k.chunk_id);

insert into public.corpus_chunk_search
select c.id, c.chapter_id, c.corpus_source_id, c.embedding_model, c.author_ids, c.anchor_at,
       extensions.subvector(c.embedding, 1, 768)::extensions.halfvec(768), c.content_search
  from public.corpus_chunks c
 where not exists (select 1 from public.corpus_chunk_search k where k.chunk_id = c.id);

alter table public.corpus_chunk_search validate constraint corpus_chunk_search_chunk_fk;

-- As 20261221205724_corpus_search_reads_question_once.sql left it, reading
-- `corpus_chunk_search` and ranking the nearest passages in two steps.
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
           subvector(p_embedding::extensions.vector(1536), 1, 768)::halfvec(768) as embedding_head,
           nullif(replace(plainto_tsquery('english'::regconfig, coalesce(p_query, ''))::text, '&', '|'), '')::tsquery as words
  ),
  scoped as not materialized (
    select k.chunk_id as id, k.embedding_head, k.embedding_model, k.words
      from public.corpus_chunk_search k
      join public.corpus_sources s on s.id = k.corpus_source_id
     where k.chapter_id = p_chapter_id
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
       and (p_author_id is null or k.author_ids @> array[p_author_id])
       and (p_since is null or coalesce(k.anchor_at, s.source_at) >= p_since)
       and (p_until is null or coalesce(k.anchor_at, s.source_at) < p_until)
  ),
  -- The nearest by the first 768 numbers, five times as many as are returned,
  -- so that the nearest by all 1,536 are among them.
  near as (
    select sc.id
      from scoped sc
     where sc.embedding_model = p_embedding_model
     order by sc.embedding_head <=> (select a.embedding_head from asked a), sc.id
     limit greatest(least(p_limit, 200), 0) * 5
  ),
  dense as (
    select d.id, d.dist,
           (row_number() over (order by d.dist, d.id))::integer as rn
      from (
        select c.id,
               (c.embedding <=> (select a.embedding from asked a))::double precision as dist
          from near n
          join public.corpus_chunks c on c.id = n.id
         order by dist, c.id
         limit greatest(least(p_limit, 200), 0)
      ) d
  ),
  sparse as (
    select t.id,
           (row_number() over (order by t.score desc, t.id))::integer as rn
      from (
        select sc.id, ts_rank_cd(sc.words, (select a.words from asked a), 32) as score
          from scoped sc
         where sc.words @@ (select a.words from asked a)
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
