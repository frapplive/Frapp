-- The suggestions board (#8869; `spec/behavior/suggestions.md`). Every chapter
-- reads, upvotes and comments on the same suggestions for Frapp, and Frapp's
-- team answers them.
--
-- * `suggestions`, `suggestion_upvotes`, `suggestion_comments`: the board.
--   Each row keeps the chapter its person posted from, because a name shows
--   only inside that chapter.
-- * `suggestion_blocks`: someone at another chapter whose posts a person hid.
--   A person in their own chapter is hidden by the chat block they already
--   have (`chat_member_blocks`). Either one hides what that person posts from
--   that chapter: `suggestion_poster` says why.
-- * `suggestion_reports`: what was reported, with its words as they were.
--   Reports go to Frapp's team, never to a chapter's officers.
-- * The email telling the team of a new suggestion or a report is owed on the
--   row (`mail_due_at`), so one that didn't go is sent again.
--
-- WHO SEES A NAME is decided here, in `suggestion_person`, and nowhere else:
-- the person's own chapter, the person, and Frapp's team. Anyone else gets no
-- name, no chapter and no user id, so the API can't leak one by forgetting to
-- cut it. `scripts/pglite/tiers/suggestions-board.mjs` proves it.
--
-- Posture: RLS on with no policy and no client grant. The API reaches the
-- tables and the functions through the service role.
--
-- Promotion: apply before the API that reads it. Nothing is backfilled.
-- Check: select count(*) from suggestions;  -- 0
-- Rollback: a forward migration that drops trigger users_drop_suggestion_marks
-- on public.users, then functions users_drop_suggestion_marks(),
-- claim_suggestion_mail(integer, uuid), suggestion_merge(uuid, uuid),
-- suggestion_audience(uuid, boolean, uuid),
-- suggestion_create(uuid, uuid, text, text, integer),
-- suggestion_delete(uuid, uuid),
-- suggestion_matches(uuid, uuid, boolean, text, integer),
-- suggestion_read(uuid, uuid, uuid, boolean),
-- suggestion_list(uuid, uuid, boolean, text, text, integer, integer),
-- suggestion_cards(uuid[], uuid, uuid, boolean, text[]),
-- suggestion_hidden(uuid, boolean),
-- suggestion_poster(uuid, uuid),
-- suggestion_person(uuid, uuid, uuid, uuid, boolean) and
-- suggestion_words(text), then the five tables, reports first, once no
-- deployed API reads them. What people wrote goes with the tables.

create table if not exists public.suggestions (
  id             uuid primary key default gen_random_uuid(),
  chapter_id     uuid not null references public.chapters(id) on delete cascade,
  author_id      uuid not null references public.users(id),
  title          text not null
                 constraint suggestions_title_check
                 check (title = btrim(title) and char_length(title) between 1 and 120),
  details        text
                 constraint suggestions_details_check
                 check (details is null or char_length(details) between 1 and 2000),
  state          text not null default 'open'
                 constraint suggestions_state_check
                 check (state in ('open', 'building', 'built', 'closed', 'merged', 'removed')),
  state_at       timestamptz,
  -- When its people heard it was built, so reopening one never tells them twice.
  built_told_at  timestamptz,
  merged_into_id uuid references public.suggestions(id) on delete cascade,
  edited_at      timestamptz,
  mail_due_at    timestamptz default now(),
  mail_attempts  smallint not null default 0,
  created_at     timestamptz not null default now(),
  search         tsvector not null generated always as (
                   setweight(to_tsvector('english', title), 'A')
                   || setweight(to_tsvector('english', coalesce(details, '')), 'B')
                 ) stored,
  constraint suggestions_merged_check
    check ((state = 'merged') = (merged_into_id is not null) and merged_into_id <> id)
);

create index if not exists idx_suggestions_created on public.suggestions (created_at desc);
create index if not exists idx_suggestions_author on public.suggestions (author_id);
create index if not exists idx_suggestions_chapter on public.suggestions (chapter_id);
create index if not exists idx_suggestions_merged_into
  on public.suggestions (merged_into_id) where merged_into_id is not null;
create index if not exists idx_suggestions_mail_due
  on public.suggestions (mail_due_at) where mail_due_at is not null;

create table if not exists public.suggestion_upvotes (
  suggestion_id uuid not null references public.suggestions(id) on delete cascade,
  user_id       uuid not null references public.users(id),
  chapter_id    uuid not null references public.chapters(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (suggestion_id, user_id)
);

create index if not exists idx_suggestion_upvotes_user on public.suggestion_upvotes (user_id);
create index if not exists idx_suggestion_upvotes_chapter on public.suggestion_upvotes (chapter_id);

create table if not exists public.suggestion_comments (
  id            uuid primary key default gen_random_uuid(),
  suggestion_id uuid not null references public.suggestions(id) on delete cascade,
  chapter_id    uuid not null references public.chapters(id) on delete cascade,
  author_id     uuid not null references public.users(id),
  -- Written as Frapp by someone on its team. Nobody outside the team is told who.
  from_team     boolean not null default false,
  -- A merge turns a suggestion's title and details into one comment, so this
  -- is wider than the 2,000 a person can type.
  body          text not null
                constraint suggestion_comments_body_check
                check (char_length(btrim(body)) between 1 and 2200),
  created_at    timestamptz not null default now(),
  search        tsvector not null generated always as (to_tsvector('english', body)) stored
);

create index if not exists idx_suggestion_comments_suggestion
  on public.suggestion_comments (suggestion_id, created_at);
create index if not exists idx_suggestion_comments_author on public.suggestion_comments (author_id);
create index if not exists idx_suggestion_comments_chapter on public.suggestion_comments (chapter_id);

create table if not exists public.suggestion_blocks (
  id              uuid primary key default gen_random_uuid(),
  blocker_user_id uuid not null references public.users(id),
  blocked_user_id uuid not null references public.users(id),
  -- The chapter they posted from.
  chapter_id      uuid not null references public.chapters(id) on delete cascade,
  created_at      timestamptz not null default now(),
  constraint suggestion_blocks_not_self check (blocker_user_id <> blocked_user_id),
  constraint suggestion_blocks_poster_key unique (blocker_user_id, blocked_user_id, chapter_id)
);

create index if not exists idx_suggestion_blocks_blocked on public.suggestion_blocks (blocked_user_id);
create index if not exists idx_suggestion_blocks_chapter on public.suggestion_blocks (chapter_id);

create table if not exists public.suggestion_reports (
  id               uuid primary key default gen_random_uuid(),
  -- Null once what was reported is deleted; `reported_text` keeps its words.
  suggestion_id    uuid references public.suggestions(id) on delete set null,
  comment_id       uuid references public.suggestion_comments(id) on delete set null,
  -- The id of what was reported, which stays when the two above go.
  about_id         uuid not null,
  chapter_id       uuid not null references public.chapters(id) on delete cascade,
  reporter_user_id uuid not null references public.users(id),
  reported_user_id uuid not null references public.users(id),
  reported_text    text not null,
  reason           text not null
                   constraint suggestion_reports_reason_check
                   check (reason in ('spam', 'harassment', 'hate', 'violence', 'sexual', 'self_harm', 'other')),
  details          text
                   constraint suggestion_reports_details_check
                   check (details is null or char_length(details) <= 1000),
  mail_due_at      timestamptz default now(),
  mail_attempts    smallint not null default 0,
  created_at       timestamptz not null default now()
);

create index if not exists idx_suggestion_reports_suggestion on public.suggestion_reports (suggestion_id);
create index if not exists idx_suggestion_reports_comment on public.suggestion_reports (comment_id);
create index if not exists idx_suggestion_reports_chapter on public.suggestion_reports (chapter_id);
-- One report of the same words by the same person, however often it is sent:
-- each one emails the team. Words edited since can be reported again.
create unique index if not exists suggestion_reports_once
  on public.suggestion_reports (reporter_user_id, about_id, md5(reported_text));
create index if not exists idx_suggestion_reports_reported on public.suggestion_reports (reported_user_id);
create index if not exists idx_suggestion_reports_mail_due
  on public.suggestion_reports (mail_due_at) where mail_due_at is not null;

alter table public.suggestions enable row level security;
alter table public.suggestion_upvotes enable row level security;
alter table public.suggestion_comments enable row level security;
alter table public.suggestion_blocks enable row level security;
alter table public.suggestion_reports enable row level security;
revoke all on table public.suggestions, public.suggestion_upvotes, public.suggestion_comments,
  public.suggestion_blocks, public.suggestion_reports from anon, authenticated;

comment on table public.suggestions is
  'Suggestions for Frapp, read by every chapter (#8869). API only (RLS on, no policy); a name leaves through suggestion_person alone.';
comment on column public.suggestions.chapter_id is
  'The chapter it was posted from: the only one that sees the name.';
comment on table public.suggestion_blocks is
  'Someone at another chapter whose suggestions and comments from there a person hid. The blocker is never told who it is.';
comment on column public.suggestion_reports.reported_text is
  'The reported words as they were, kept if they are edited or deleted.';

-- Who sees a name --------------------------------------------------------------

-- The person behind a row, or null for a viewer who may not know. The one
-- place that decides it.
create or replace function public.suggestion_person(
  p_person_id      uuid,
  p_from_chapter   uuid,
  p_viewer_chapter uuid,
  p_viewer_id      uuid,
  p_team           boolean
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
           'user_id', u.id,
           'name', case when not p_team and c.nicknames_enabled
                        then coalesce(m.nickname, u.display_name) else u.display_name end,
           'avatar_url', u.avatar_url,
           'chapter_name', case when p_team then c.name end)
    from public.users u
    join public.chapters c on c.id = p_from_chapter
    left join public.members m on m.user_id = u.id and m.chapter_id = c.id
   where u.id = p_person_id
     and (p_team or p_from_chapter = p_viewer_chapter or p_person_id = p_viewer_id);
$$;

-- One person posting from one chapter. The board treats the same person at
-- another chapter as somebody else, because their name shows at one and not at
-- the other: a block or a number that followed them across would say who the
-- unnamed one is.
create or replace function public.suggestion_poster(p_person_id uuid, p_from_chapter uuid)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select p_person_id::text || '@' || p_from_chapter::text;
$$;

-- Whose posts a viewer hid. Frapp's team sees everything it has to answer.
create or replace function public.suggestion_hidden(
  p_user_id uuid,
  p_team    boolean
)
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(public.suggestion_poster(blocked_user_id, chapter_id)), '{}')
    from (
      select blocked_user_id, chapter_id from public.suggestion_blocks
       where blocker_user_id = p_user_id
      union
      select blocked_user_id, chapter_id from public.chat_member_blocks
       where blocker_user_id = p_user_id
    ) hid
   where not p_team;
$$;

-- What was typed, as "every word, the last letters optional".
create or replace function public.suggestion_words(p_text text)
returns tsquery
language sql
stable
set search_path = public, pg_temp
as $$
  select to_tsquery('english', coalesce(string_agg(quote_literal(word) || ':*', ' & '), ''))
    from regexp_split_to_table(lower(coalesce(p_text, '')), '[^[:alnum:]]+') word
   where word <> '';
$$;

-- Reads ------------------------------------------------------------------------

-- The rows a list draws, in the order asked for.
create or replace function public.suggestion_cards(
  p_ids        uuid[],
  p_chapter_id uuid,
  p_user_id    uuid,
  p_team       boolean,
  p_hidden     text[]
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id,
           'title', s.title,
           'state', s.state,
           'created_at', s.created_at,
           'mine', s.author_id = p_user_id,
           'author', public.suggestion_person(
                       s.author_id, s.chapter_id, p_chapter_id, p_user_id, p_team),
           'upvotes', up.total,
           'upvoted', up.mine,
           'own_chapter_upvotes', up.own,
           'own_chapter_upvoters', faces.people,
           'upvote_chapters', case when p_team then up.chapters end,
           'comments', said.total,
           'answered', said.answered
         ) order by asked.place), '[]'::jsonb)
    from unnest(p_ids) with ordinality asked (id, place)
    join public.suggestions s on s.id = asked.id
    cross join lateral (
      select count(*)::int as total,
             count(*) filter (where v.chapter_id = p_chapter_id)::int as own,
             count(distinct v.chapter_id)::int as chapters,
             coalesce(bool_or(v.user_id = p_user_id), false) as mine
        from public.suggestion_upvotes v where v.suggestion_id = s.id
    ) up
    cross join lateral (
      select count(*)::int as total, coalesce(bool_or(c.from_team), false) as answered
        from public.suggestion_comments c
       where c.suggestion_id = s.id and (c.from_team
                                      or public.suggestion_poster(c.author_id, c.chapter_id) <> all (p_hidden))
    ) said
    cross join lateral (
      select coalesce(jsonb_agg(public.suggestion_person(
               v.user_id, v.chapter_id, p_chapter_id, p_user_id, p_team)
               order by v.user_id <> p_user_id, v.created_at, v.user_id), '[]'::jsonb) as people
        from (select * from public.suggestion_upvotes own
               where own.suggestion_id = s.id and own.chapter_id = p_chapter_id
               order by own.user_id <> p_user_id, own.created_at, own.user_id
               limit 3) v
    ) faces;
$$;

-- One page of a view. A search looks through every suggestion, whatever the view.
create or replace function public.suggestion_list(
  p_chapter_id uuid,
  p_user_id    uuid,
  p_team       boolean,
  p_view       text,
  p_query      text,
  p_limit      integer,
  p_offset     integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_hidden text[] := public.suggestion_hidden(p_user_id, p_team);
  v_text text := nullif(btrim(coalesce(p_query, '')), '');
  v_words tsquery := public.suggestion_words(p_query);
  v_total integer;
  v_unanswered integer;
  v_matching integer;
  v_ids uuid[];
begin
  select count(*),
         count(*) filter (where s.state in ('open', 'building') and not exists (
           select 1 from public.suggestion_comments c
            where c.suggestion_id = s.id and c.from_team))
    into v_total, v_unanswered
    from public.suggestions s
   where s.state not in ('merged', 'removed')
     and public.suggestion_poster(s.author_id, s.chapter_id) <> all (v_hidden);

  with found as (
    select s.id, s.created_at,
           (select count(*) from public.suggestion_upvotes v where v.suggestion_id = s.id) as upvotes
      from public.suggestions s
     where s.state not in ('merged', 'removed')
       and public.suggestion_poster(s.author_id, s.chapter_id) <> all (v_hidden)
       and case
             when v_text is not null then
               position(lower(v_text) in lower(s.title)) > 0
               or s.search @@ v_words
               or exists (select 1 from public.suggestion_comments c
                           where c.suggestion_id = s.id and c.search @@ v_words
                             and (c.from_team
                                  or public.suggestion_poster(c.author_id, c.chapter_id) <> all (v_hidden)))
             when p_view = 'yours' then
               s.author_id = p_user_id
               or exists (select 1 from public.suggestion_upvotes v
                           where v.suggestion_id = s.id and v.user_id = p_user_id)
             when p_view = 'unanswered' then
               p_team and s.state in ('open', 'building') and not exists (
                 select 1 from public.suggestion_comments c
                  where c.suggestion_id = s.id and c.from_team)
             else s.state in ('open', 'building')
           end
  ), page as (
    select id, upvotes, created_at from found
     order by case when v_text is not null or p_view in ('top', 'unanswered') then upvotes end desc nulls last,
              created_at desc, id
     limit least(greatest(p_limit, 0), 100) offset greatest(p_offset, 0)
  )
  select (select count(*) from found),
         (select array_agg(id order by
                   case when v_text is not null or p_view in ('top', 'unanswered') then upvotes end desc nulls last,
                   created_at desc, id) from page)
    into v_matching, v_ids;

  return jsonb_build_object(
    'items', public.suggestion_cards(coalesce(v_ids, '{}'), p_chapter_id, p_user_id, p_team, v_hidden),
    'matching', v_matching,
    'total', v_total,
    'unanswered', case when p_team then v_unanswered end);
end;
$$;

-- One suggestion with its comments. A merged one reads as what it was merged
-- into. Null when there is nothing to show this viewer.
create or replace function public.suggestion_read(
  p_id         uuid,
  p_chapter_id uuid,
  p_user_id    uuid,
  p_team       boolean
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_hidden text[] := public.suggestion_hidden(p_user_id, p_team);
  v_suggestion public.suggestions;
  v_comments jsonb;
  v_chapters jsonb;
begin
  select target.* into v_suggestion
    from public.suggestions asked
    join public.suggestions target on target.id = coalesce(asked.merged_into_id, asked.id)
   where asked.id = p_id;
  if v_suggestion.id is null or v_suggestion.state in ('merged', 'removed')
     or public.suggestion_poster(v_suggestion.author_id, v_suggestion.chapter_id) = any (v_hidden) then
    return null;
  end if;

  -- `person` tells two unnamed people in one thread apart and says nothing
  -- else: 0 is who suggested it, then each in the order they first spoke.
  with spoke as (
    select author_id, chapter_id,
           row_number() over (order by min(created_at), author_id, chapter_id) as place
      from public.suggestion_comments
     where suggestion_id = v_suggestion.id and not from_team
       and (author_id, chapter_id) <> (v_suggestion.author_id, v_suggestion.chapter_id)
     group by author_id, chapter_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id,
           'body', c.body,
           'created_at', c.created_at,
           'mine', c.author_id = p_user_id and (p_team or not c.from_team),
           'from_team', c.from_team,
           'person', case when c.from_team then null
                          else coalesce(spoke.place, 0) end,
           'author', case when c.from_team and not p_team then null
                          else public.suggestion_person(
                            c.author_id, c.chapter_id, p_chapter_id, p_user_id, p_team) end
         ) order by c.created_at, c.id), '[]'::jsonb)
    into v_comments
    from public.suggestion_comments c
    left join spoke on spoke.author_id = c.author_id and spoke.chapter_id = c.chapter_id
   where c.suggestion_id = v_suggestion.id
     and (c.from_team or public.suggestion_poster(c.author_id, c.chapter_id) <> all (v_hidden));

  if p_team then
    select coalesce(jsonb_agg(jsonb_build_object('name', n.name, 'upvotes', n.upvotes)
             order by n.upvotes desc, n.name), '[]'::jsonb)
      into v_chapters
      from (select ch.name, count(*)::int as upvotes
              from public.suggestion_upvotes v
              join public.chapters ch on ch.id = v.chapter_id
             where v.suggestion_id = v_suggestion.id
             group by ch.id, ch.name) n;
  end if;

  return (public.suggestion_cards(
            array[v_suggestion.id], p_chapter_id, p_user_id, p_team, v_hidden) -> 0)
    || jsonb_build_object(
         'details', v_suggestion.details,
         'edited_at', v_suggestion.edited_at,
         'thread', v_comments,
         'chapters', v_chapters);
end;
$$;

-- What already asks for the same thing, for the form: at least two of the
-- words typed (or the only one), the title counting first.
create or replace function public.suggestion_matches(
  p_chapter_id uuid,
  p_user_id    uuid,
  p_team       boolean,
  p_text       text,
  p_limit      integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_hidden text[] := public.suggestion_hidden(p_user_id, p_team);
  v_words text[];
  v_ids uuid[];
begin
  select array_agg(lexeme) into v_words
    from (select lexeme from unnest(to_tsvector('english', coalesce(p_text, ''))) limit 40) typed;
  if v_words is null then
    return '[]'::jsonb;
  end if;

  select array_agg(id order by in_title desc, hits desc, upvotes desc, id) into v_ids
    from (
      select s.id, hit.hits, hit.in_title,
             (select count(*) from public.suggestion_upvotes v where v.suggestion_id = s.id) as upvotes
        from public.suggestions s
        cross join lateral (
          select count(*) filter (where s.search @@ (quote_literal(word) || ':*')::tsquery) as hits,
                 count(*) filter (where s.search @@ (quote_literal(word) || ':*A')::tsquery) as in_title
            from unnest(v_words) word
        ) hit
       where s.state in ('open', 'building', 'built')
         and public.suggestion_poster(s.author_id, s.chapter_id) <> all (v_hidden)
         and hit.hits >= least(2, cardinality(v_words))
       order by in_title desc, hits desc, upvotes desc, id
       limit least(greatest(p_limit, 0), 10)
    ) best;

  return public.suggestion_cards(coalesce(v_ids, '{}'), p_chapter_id, p_user_id, p_team, v_hidden);
end;
$$;

-- Writes -----------------------------------------------------------------------

-- Posts one with its writer's upvote on. Null when they posted `p_daily_limit`
-- in the last day already.
create or replace function public.suggestion_create(
  p_chapter_id  uuid,
  p_user_id     uuid,
  p_title       text,
  p_details     text,
  p_daily_limit integer
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('suggestion_create:' || p_user_id, 0));
  if (select count(*) from public.suggestions
       where author_id = p_user_id and created_at > now() - interval '24 hours') >= p_daily_limit then
    return null;
  end if;
  insert into public.suggestions (chapter_id, author_id, title, details)
  values (p_chapter_id, p_user_id, p_title, p_details)
  returning id into v_id;
  insert into public.suggestion_upvotes (suggestion_id, user_id, chapter_id)
  values (v_id, p_user_id, p_chapter_id);
  return v_id;
end;
$$;

-- Folds one suggestion into another that asks for the same thing: its upvotes
-- and comments move, and its own words become its writer's comment there. It
-- can't be undone. False when either is gone or already merged.
create or replace function public.suggestion_merge(p_id uuid, p_into_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_double public.suggestions;
begin
  -- Both rows, in one order, so two merges can't wait on each other.
  perform 1 from public.suggestions where id in (p_id, p_into_id) order by id for update;
  select * into v_double from public.suggestions where id = p_id;
  if p_id = p_into_id or v_double.id is null or v_double.state in ('merged', 'removed')
     or not exists (select 1 from public.suggestions
                     where id = p_into_id and state not in ('merged', 'removed')) then
    return false;
  end if;

  insert into public.suggestion_upvotes (suggestion_id, user_id, chapter_id, created_at)
  select p_into_id, user_id, chapter_id, created_at
    from public.suggestion_upvotes where suggestion_id = p_id
  on conflict do nothing;
  delete from public.suggestion_upvotes where suggestion_id = p_id;
  update public.suggestion_comments set suggestion_id = p_into_id where suggestion_id = p_id;
  insert into public.suggestion_comments (suggestion_id, chapter_id, author_id, body, created_at)
  values (p_into_id, v_double.chapter_id, v_double.author_id,
          concat_ws(E'\n\n', v_double.title, v_double.details), v_double.created_at);
  update public.suggestions set merged_into_id = p_into_id where merged_into_id = p_id;
  update public.suggestions
     set state = 'merged', state_at = now(), merged_into_id = p_into_id, mail_due_at = null
   where id = p_id;
  return true;
end;
$$;

-- Deletes a writer's own. What other people had merged into it is theirs, so
-- the first of those takes its place: open where it stood, with everyone's
-- upvotes and comments but the writer's own upvote, and its own words back as
-- its own instead of as a comment. False when it isn't theirs to delete.
create or replace function public.suggestion_delete(p_id uuid, p_author_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_gone public.suggestions;
  v_next public.suggestions;
begin
  perform 1 from public.suggestions
    where id = p_id or merged_into_id = p_id order by id for update;
  select * into v_gone from public.suggestions
   where id = p_id and author_id = p_author_id and state not in ('merged', 'removed');
  if v_gone.id is null then
    return false;
  end if;

  select * into v_next from public.suggestions
   where merged_into_id = p_id and author_id <> p_author_id
   order by created_at, id limit 1;
  if v_next.id is not null then
    update public.suggestions
       set state = v_gone.state, state_at = v_gone.state_at,
           built_told_at = v_gone.built_told_at, merged_into_id = null
     where id = v_next.id;
    update public.suggestions set merged_into_id = v_next.id
     where merged_into_id = p_id and author_id <> p_author_id;
    insert into public.suggestion_upvotes (suggestion_id, user_id, chapter_id, created_at)
    select v_next.id, user_id, chapter_id, created_at
      from public.suggestion_upvotes where suggestion_id = p_id and user_id <> p_author_id;
    -- The comment `suggestion_merge` made of its words, by the time it kept.
    delete from public.suggestion_comments
     where suggestion_id = p_id and author_id = v_next.author_id
       and chapter_id = v_next.chapter_id and created_at = v_next.created_at;
    update public.suggestion_comments set suggestion_id = v_next.id where suggestion_id = p_id;
  end if;

  delete from public.suggestions where id = p_id;
  return true;
end;
$$;

-- Who hears that Frapp answered (its writer) or built it (upvoters too), by
-- the chapter their notice belongs to. Someone who left that chapter since
-- hears nothing, and neither does whoever did it, nor an upvoter who has hidden
-- its writer: they can't open it.
create or replace function public.suggestion_audience(
  p_id        uuid,
  p_upvoters  boolean,
  p_except_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object('chapter_id', chapter_id, 'user_ids', user_ids)), '[]'::jsonb)
    from (
      select m.chapter_id, jsonb_agg(m.user_id order by m.user_id) as user_ids
        from (
          select author_id as user_id, chapter_id from public.suggestions where id = p_id
          union
          select user_id, chapter_id from public.suggestion_upvotes
           where p_upvoters and suggestion_id = p_id
             and user_id <> (select author_id from public.suggestions where id = p_id)
        ) told
        join public.members m on m.user_id = told.user_id and m.chapter_id = told.chapter_id
       where m.user_id <> p_except_id
         and not exists (
           select 1 from public.suggestions s
            where s.id = p_id
              and public.suggestion_poster(s.author_id, s.chapter_id)
                  = any(public.suggestion_hidden(m.user_id, false))
         )
       group by m.chapter_id
    ) by_chapter;
$$;

-- The email it owes Frapp's team -------------------------------------------------

-- Hands out each new suggestion and each report that is due, once a try. With
-- `p_id`, the first try of the one just written.
create or replace function public.claim_suggestion_mail(
  p_limit integer,
  p_id    uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_suggestions jsonb;
  v_reports jsonb;
begin
  with due as (
    select id from public.suggestions
     where mail_due_at <= now() and mail_attempts < 6
       and state not in ('merged', 'removed')
       and (p_id is null or (id = p_id and mail_attempts = 0))
     order by mail_due_at limit greatest(p_limit, 0)
     for update skip locked
  ), bumped as (
    update public.suggestions s
       set mail_attempts = s.mail_attempts + 1,
           mail_due_at = now() + interval '30 minutes' * power(2, s.mail_attempts)
      from due where s.id = due.id
    returning s.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', 'suggestion', 'id', b.id, 'suggestion_id', b.id, 'attempts', b.mail_attempts,
           'title', b.title, 'text', b.details, 'reason', null, 'note', null,
           'by', u.display_name, 'chapter_id', c.id, 'chapter_name', c.name)), '[]'::jsonb)
    into v_suggestions
    from bumped b
    join public.users u on u.id = b.author_id
    join public.chapters c on c.id = b.chapter_id;

  with due as (
    select id from public.suggestion_reports
     where mail_due_at <= now() and mail_attempts < 6
       and (p_id is null or (id = p_id and mail_attempts = 0))
     order by mail_due_at limit greatest(p_limit, 0)
     for update skip locked
  ), bumped as (
    update public.suggestion_reports r
       set mail_attempts = r.mail_attempts + 1,
           mail_due_at = now() + interval '30 minutes' * power(2, r.mail_attempts)
      from due where r.id = due.id
    returning r.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', 'report', 'id', b.id, 'suggestion_id', b.suggestion_id, 'attempts', b.mail_attempts,
           'title', s.title, 'text', b.reported_text, 'reason', b.reason, 'note', b.details,
           'by', u.display_name, 'chapter_id', c.id, 'chapter_name', c.name)), '[]'::jsonb)
    into v_reports
    from bumped b
    join public.users u on u.id = b.reporter_user_id
    join public.chapters c on c.id = b.chapter_id
    left join public.suggestions s on s.id = b.suggestion_id;

  return v_suggestions || v_reports;
end;
$$;

-- Only the API calls these, and some of them only through the others.
revoke all on function
  public.suggestion_person(uuid, uuid, uuid, uuid, boolean),
  public.suggestion_poster(uuid, uuid),
  public.suggestion_hidden(uuid, boolean),
  public.suggestion_words(text),
  public.suggestion_cards(uuid[], uuid, uuid, boolean, text[]),
  public.suggestion_list(uuid, uuid, boolean, text, text, integer, integer),
  public.suggestion_read(uuid, uuid, uuid, boolean),
  public.suggestion_matches(uuid, uuid, boolean, text, integer),
  public.suggestion_create(uuid, uuid, text, text, integer),
  public.suggestion_delete(uuid, uuid),
  public.suggestion_merge(uuid, uuid),
  public.suggestion_audience(uuid, boolean, uuid),
  public.claim_suggestion_mail(integer, uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.suggestion_list(uuid, uuid, boolean, text, text, integer, integer),
  public.suggestion_read(uuid, uuid, uuid, boolean),
  public.suggestion_matches(uuid, uuid, boolean, text, integer),
  public.suggestion_create(uuid, uuid, text, text, integer),
  public.suggestion_delete(uuid, uuid),
  public.suggestion_merge(uuid, uuid),
  public.suggestion_audience(uuid, boolean, uuid),
  public.claim_suggestion_mail(integer, uuid)
  to service_role;

-- A deleted account --------------------------------------------------------------

-- Their upvotes and their own blocks go. What they wrote stays, under
-- "Deleted User", so the blocks on them stay too: dropping those would show it
-- again to whoever hid it.
create or replace function public.users_drop_suggestion_marks()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  delete from public.suggestion_upvotes where user_id = new.id;
  delete from public.suggestion_blocks where blocker_user_id = new.id;
  return null;
end;
$$;

comment on function public.users_drop_suggestion_marks() is
  'Deletes a deleted person''s upvotes, and whom they blocked, on the suggestions board.';

revoke execute on function public.users_drop_suggestion_marks()
  from public, anon, authenticated;

drop trigger if exists users_drop_suggestion_marks on public.users;
create trigger users_drop_suggestion_marks
  after update of deleted_at on public.users
  for each row
  when (new.deleted_at is not null)
  execute function public.users_drop_suggestion_marks();
