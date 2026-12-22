-- The corpus search reads one chapter's passages, once and in order (#8551).
--
-- 20261222031149_corpus_search_reads_less_from_disk.sql made a search small
-- enough to finish when nothing it needs is in memory, but it still fetched
-- `corpus_chunk_search` a page or two at a time: 6,300 reads of 13 KB on
-- staging, and 4.7 s of the 8 s statement timeout. Two causes:
--
-- 1. The two halves of a search each read the table, and the words half went
--    first, through the word index. A question with a few common words matches
--    nearly every passage, so that index led to every page, one by one.
--    `match_corpus_chunks` now works out each passage's distance and word
--    score in one pass, and there is no word index.
-- 2. Chapters shared one table, their passages mixed in the order they were
--    indexed. With five chapters of 22,000 passages, a search in one of them
--    took 9.7 s, over the timeout. `corpus_search_rows` takes that table's
--    place and is split by chapter, so a search reads one part of it from end
--    to end: 1.6 s, the same as with one chapter. (Both measured on a disk
--    held to staging's speed.)
--
-- Same arguments and same rows: 60 questions and 16 combinations of filters
-- and limits came out identical.
--
-- There are 32 parts, and a chapter's id decides which it is in. Two chapters
-- can land in the same one, and then a search in either reads both.
--
-- Locks: sending a chat message deletes that day's passages, so nothing here
-- may hold a lock on `corpus_chunks` for long. The copy only reads. After it,
-- writes to `corpus_chunks` wait for the moment it takes to catch up with what
-- changed meanwhile, and this waits at most `lock_timeout` for writes that are
-- running: if it gives up, rerun it. Searches never wait. One that is running
-- finishes on the old table, which the next migration drops. A new name and
-- two migrations are the reason: a search that waited for a swap under the old
-- name would find the new table, see none of the rows copied after it began,
-- and answer that nothing matched.
--
-- Promotion: safe before or after the API, which calls the same functions
-- with the same arguments. Check: an Ask question answers, and in the Supabase
-- SQL editor
--   select (select count(*) from corpus_chunks)
--        = (select count(*) from corpus_search_rows);   -- true
-- Rollback: a forward migration that drops the trigger, its function and
-- `corpus_search_rows`, then `corpus_chunk_search` and its function if the
-- next migration has not, and re-runs
-- 20261222031149_corpus_search_reads_less_from_disk.sql with its two
-- `c.content_search` written out as the trigger below builds `words`.
-- Everything in the table is worked out from `corpus_chunks`.

set local lock_timeout = '3s';
set local statement_timeout = '10min';

create table public.corpus_search_rows (
  chunk_id uuid not null,
  chapter_id uuid not null,
  corpus_source_id uuid not null,
  -- `main` keeps a value in the row unless the row would not fit a page. By
  -- default these would be moved out, and a search would fetch each one.
  embedding_model text storage main not null,
  author_ids uuid[] storage main,
  anchor_at timestamptz,
  embedding_head extensions.halfvec(768) storage main not null,
  words tsvector storage main not null,
  -- The passage first: an index that led with the chapter would offer a search
  -- a way to its passages one page at a time.
  constraint corpus_search_rows_pk primary key (chunk_id, chapter_id)
) partition by hash (chapter_id);

alter table public.corpus_search_rows enable row level security;
revoke all on table public.corpus_search_rows from public, anon, authenticated;
grant select, insert, update, delete on table public.corpus_search_rows to service_role;

-- Each part is a table of its own to the API gateway, so each is closed too.
create table public.corpus_search_rows_00 partition of public.corpus_search_rows for values with (modulus 32, remainder 0);
create table public.corpus_search_rows_01 partition of public.corpus_search_rows for values with (modulus 32, remainder 1);
create table public.corpus_search_rows_02 partition of public.corpus_search_rows for values with (modulus 32, remainder 2);
create table public.corpus_search_rows_03 partition of public.corpus_search_rows for values with (modulus 32, remainder 3);
create table public.corpus_search_rows_04 partition of public.corpus_search_rows for values with (modulus 32, remainder 4);
create table public.corpus_search_rows_05 partition of public.corpus_search_rows for values with (modulus 32, remainder 5);
create table public.corpus_search_rows_06 partition of public.corpus_search_rows for values with (modulus 32, remainder 6);
create table public.corpus_search_rows_07 partition of public.corpus_search_rows for values with (modulus 32, remainder 7);
create table public.corpus_search_rows_08 partition of public.corpus_search_rows for values with (modulus 32, remainder 8);
create table public.corpus_search_rows_09 partition of public.corpus_search_rows for values with (modulus 32, remainder 9);
create table public.corpus_search_rows_10 partition of public.corpus_search_rows for values with (modulus 32, remainder 10);
create table public.corpus_search_rows_11 partition of public.corpus_search_rows for values with (modulus 32, remainder 11);
create table public.corpus_search_rows_12 partition of public.corpus_search_rows for values with (modulus 32, remainder 12);
create table public.corpus_search_rows_13 partition of public.corpus_search_rows for values with (modulus 32, remainder 13);
create table public.corpus_search_rows_14 partition of public.corpus_search_rows for values with (modulus 32, remainder 14);
create table public.corpus_search_rows_15 partition of public.corpus_search_rows for values with (modulus 32, remainder 15);
create table public.corpus_search_rows_16 partition of public.corpus_search_rows for values with (modulus 32, remainder 16);
create table public.corpus_search_rows_17 partition of public.corpus_search_rows for values with (modulus 32, remainder 17);
create table public.corpus_search_rows_18 partition of public.corpus_search_rows for values with (modulus 32, remainder 18);
create table public.corpus_search_rows_19 partition of public.corpus_search_rows for values with (modulus 32, remainder 19);
create table public.corpus_search_rows_20 partition of public.corpus_search_rows for values with (modulus 32, remainder 20);
create table public.corpus_search_rows_21 partition of public.corpus_search_rows for values with (modulus 32, remainder 21);
create table public.corpus_search_rows_22 partition of public.corpus_search_rows for values with (modulus 32, remainder 22);
create table public.corpus_search_rows_23 partition of public.corpus_search_rows for values with (modulus 32, remainder 23);
create table public.corpus_search_rows_24 partition of public.corpus_search_rows for values with (modulus 32, remainder 24);
create table public.corpus_search_rows_25 partition of public.corpus_search_rows for values with (modulus 32, remainder 25);
create table public.corpus_search_rows_26 partition of public.corpus_search_rows for values with (modulus 32, remainder 26);
create table public.corpus_search_rows_27 partition of public.corpus_search_rows for values with (modulus 32, remainder 27);
create table public.corpus_search_rows_28 partition of public.corpus_search_rows for values with (modulus 32, remainder 28);
create table public.corpus_search_rows_29 partition of public.corpus_search_rows for values with (modulus 32, remainder 29);
create table public.corpus_search_rows_30 partition of public.corpus_search_rows for values with (modulus 32, remainder 30);
create table public.corpus_search_rows_31 partition of public.corpus_search_rows for values with (modulus 32, remainder 31);

alter table public.corpus_search_rows_00 enable row level security;
alter table public.corpus_search_rows_01 enable row level security;
alter table public.corpus_search_rows_02 enable row level security;
alter table public.corpus_search_rows_03 enable row level security;
alter table public.corpus_search_rows_04 enable row level security;
alter table public.corpus_search_rows_05 enable row level security;
alter table public.corpus_search_rows_06 enable row level security;
alter table public.corpus_search_rows_07 enable row level security;
alter table public.corpus_search_rows_08 enable row level security;
alter table public.corpus_search_rows_09 enable row level security;
alter table public.corpus_search_rows_10 enable row level security;
alter table public.corpus_search_rows_11 enable row level security;
alter table public.corpus_search_rows_12 enable row level security;
alter table public.corpus_search_rows_13 enable row level security;
alter table public.corpus_search_rows_14 enable row level security;
alter table public.corpus_search_rows_15 enable row level security;
alter table public.corpus_search_rows_16 enable row level security;
alter table public.corpus_search_rows_17 enable row level security;
alter table public.corpus_search_rows_18 enable row level security;
alter table public.corpus_search_rows_19 enable row level security;
alter table public.corpus_search_rows_20 enable row level security;
alter table public.corpus_search_rows_21 enable row level security;
alter table public.corpus_search_rows_22 enable row level security;
alter table public.corpus_search_rows_23 enable row level security;
alter table public.corpus_search_rows_24 enable row level security;
alter table public.corpus_search_rows_25 enable row level security;
alter table public.corpus_search_rows_26 enable row level security;
alter table public.corpus_search_rows_27 enable row level security;
alter table public.corpus_search_rows_28 enable row level security;
alter table public.corpus_search_rows_29 enable row level security;
alter table public.corpus_search_rows_30 enable row level security;
alter table public.corpus_search_rows_31 enable row level security;

revoke all on table
  public.corpus_search_rows_00, public.corpus_search_rows_01, public.corpus_search_rows_02,
  public.corpus_search_rows_03, public.corpus_search_rows_04, public.corpus_search_rows_05,
  public.corpus_search_rows_06, public.corpus_search_rows_07, public.corpus_search_rows_08,
  public.corpus_search_rows_09, public.corpus_search_rows_10, public.corpus_search_rows_11,
  public.corpus_search_rows_12, public.corpus_search_rows_13, public.corpus_search_rows_14,
  public.corpus_search_rows_15, public.corpus_search_rows_16, public.corpus_search_rows_17,
  public.corpus_search_rows_18, public.corpus_search_rows_19, public.corpus_search_rows_20,
  public.corpus_search_rows_21, public.corpus_search_rows_22, public.corpus_search_rows_23,
  public.corpus_search_rows_24, public.corpus_search_rows_25, public.corpus_search_rows_26,
  public.corpus_search_rows_27, public.corpus_search_rows_28, public.corpus_search_rows_29,
  public.corpus_search_rows_30, public.corpus_search_rows_31
  from public, anon, authenticated;

insert into public.corpus_search_rows
  (chunk_id, chapter_id, corpus_source_id, embedding_model, author_ids,
   anchor_at, embedding_head, words)
select k.chunk_id, k.chapter_id, k.corpus_source_id, k.embedding_model, k.author_ids,
       k.anchor_at, k.embedding_head, k.words
  from public.corpus_chunk_search k;

analyze public.corpus_search_rows;

-- From here to the end nothing writes to `corpus_chunks`, so the old table
-- stands still while the new one catches up. A passage can be written again
-- under the same id, so a row that differs is copied again too. The lock is in
-- a block because `supabase db push` runs a file as one transaction without a
-- `begin`, and a bare `lock table` refuses that.
do $$
begin
  lock table public.corpus_chunks in share row exclusive mode;
end;
$$;

delete from public.corpus_search_rows n
 where not exists (
   select 1
     from public.corpus_chunk_search k
    where k.chunk_id = n.chunk_id
      and k.corpus_source_id = n.corpus_source_id
      and k.embedding_model = n.embedding_model
      and k.author_ids is not distinct from n.author_ids
      and k.anchor_at is not distinct from n.anchor_at
      and k.embedding_head operator(extensions.=) n.embedding_head
      and k.words = n.words);

insert into public.corpus_search_rows
  (chunk_id, chapter_id, corpus_source_id, embedding_model, author_ids,
   anchor_at, embedding_head, words)
select k.chunk_id, k.chapter_id, k.corpus_source_id, k.embedding_model, k.author_ids,
       k.anchor_at, k.embedding_head, k.words
  from public.corpus_chunk_search k
 where not exists (select 1 from public.corpus_search_rows n
                    where n.chunk_id = k.chunk_id and n.chapter_id = k.chapter_id);

comment on table public.corpus_search_rows is
  'What a corpus search compares, one row per corpus_chunks passage, split by chapter and kept small enough to scan: the first 768 numbers of its embedding and its words. Written by a trigger on corpus_chunks, read by match_corpus_chunks. See 20261222131053_corpus_search_reads_in_one_pass.sql.';

comment on table public.corpus_chunks is
  'The AI corpus index: a passage of a source and its 1,536-dimension embedding. A search compares corpus_search_rows, which has a row for each, and reads this for what it finds. Read one chapter at a time through match_corpus_chunks. See 20261112165050_ai_corpus.sql.';

-- The trigger also deletes a passage's row. A foreign key would look for it in
-- all 32 parts, because `corpus_chunks` is keyed by id alone.
create function public.write_corpus_search_row()
returns trigger
language plpgsql
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.corpus_search_rows
     where chunk_id = old.id and chapter_id = old.chapter_id;
    return null;
  end if;
  insert into public.corpus_search_rows
    (chunk_id, chapter_id, corpus_source_id, embedding_model, author_ids,
     anchor_at, embedding_head, words)
  values
    (new.id, new.chapter_id, new.corpus_source_id, new.embedding_model,
     new.author_ids, new.anchor_at,
     subvector(new.embedding, 1, 768)::halfvec(768),
     setweight(to_tsvector('english'::regconfig, coalesce(new.heading, '')), 'B')
       || to_tsvector('english'::regconfig, new.content))
  on conflict (chunk_id, chapter_id) do update
    set corpus_source_id = excluded.corpus_source_id,
        embedding_model = excluded.embedding_model,
        author_ids = excluded.author_ids,
        anchor_at = excluded.anchor_at,
        embedding_head = excluded.embedding_head,
        words = excluded.words;
  return null;
end;
$$;

revoke all on function public.write_corpus_search_row() from public, anon, authenticated;

create or replace trigger trg_corpus_chunks_search
  after insert or update or delete on public.corpus_chunks
  for each row execute function public.write_corpus_search_row();

-- As 20261222031149_corpus_search_reads_less_from_disk.sql left it, with one
-- pass over the chapter's passages in place of two.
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
  -- One pass over the chapter's passages, for both halves. `head_dist` is null
  -- for a passage embedded with another model, `score` for one without any of
  -- the question's words.
  scored as materialized (
    select k.chunk_id as id,
           case when k.embedding_model = p_embedding_model
                then k.embedding_head <=> (select a.embedding_head from asked a)
           end as head_dist,
           case when k.words @@ (select a.words from asked a)
                then ts_rank_cd(k.words, (select a.words from asked a), 32)
           end as score
      from public.corpus_search_rows k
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
      from scored sc
     where sc.head_dist is not null
     order by sc.head_dist, sc.id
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
        select sc.id, sc.score
          from scored sc
         where sc.score is not null
         order by sc.score desc, sc.id
         limit greatest(least(p_limit, 200), 0)
      ) t
  ),
  -- At most p_limit ids from each half. Both halves read only `scored`, so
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
