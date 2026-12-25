-- Photos: albums follow a locked channel's access, and open on their cover
-- (spec/behavior/photos.md).
--
-- Access.
--
-- 20261201193846 let a locked channel keep its own album, whose readers are
-- the channel's readers. Everything else still turned locked channels away:
-- "Add photos" listed only channels the whole chapter reads, a locked photo
-- showed in no other album, and a kept album stopped at 500 photos. Now an
-- album takes photos from any channel the member reads, and access follows the
-- channel:
--
--   - a pulled photo shows, in whatever album it sits, only to someone who
--     reads the channel it was posted in (it used to show in that channel's
--     own album alone);
--   - an album made from a locked channel's photos is limited to that channel's
--     readers (`limited_to_channel_id`, set with its first photos), so an
--     upload added to it later stays with the same people. Everyone else never
--     learns it exists, as with an album a channel keeps;
--   - deleting that channel hides the album, as it hides the one it kept:
--     nothing is deleted, and nothing turns chapter-wide (#6508 owns what
--     becomes of either);
--   - an album a channel keeps holds every photo in it: the 500 cap is for
--     albums filled by hand. No album had reached it, so there is nothing here
--     to fill in; one that had is filled by turning its switch off and on.
--
-- As before, the API decides who reads a channel with chat's own predicate and
-- passes the channels the reader may read as `p_readable_channel_ids`; a
-- channel open to the whole chapter shows without it. DMs, group DMs and the
-- audit log never put a photo in an album. Both tables stay RLS on with no
-- policies, and no client role may call a function here.
--
-- Covers. An album opens on its cover, so a cover keeps the point of the photo
-- to hold in view when it is cropped (`cover_focus_x`, `cover_focus_y`), and
-- the album reads say which days its photos are from and who added them.
--
-- Rules that were written out more than once get one home each:
--   - `chat_channel_can_keep_album`: which channels' photos an album may hold;
--   - `shown_photo_albums`: which albums a reader sees;
--   - `photo_album_channel_ids`: which channels decide that, for the API to
--     check;
--   - `add_photo_album_photos`: the cap and the limit, checked and written
--     under one lock on the album, so two adds at once can't pass the cap, and
--     an album can't open up between the check and the write.
--
-- Rollout: safe ahead of the API. An API on the previous revision passes the
-- old arguments, which still resolve; it lists only open channels and writes
-- photo rows itself, so it never makes a limited album. Three nullable columns
-- and one index are added; the two reads that return more columns now are
-- dropped and made again, which Postgres needs for a new return type.
--
-- Rollback: put the previous API back first, then a forward migration. An album
-- with a `limited_to_channel_id` is marked `channel_deleted_at`, which hides
-- it, because the older reads would show its uploads to the whole chapter.
-- Then 20261201193846's and 20261203105420's functions, in that order, and
-- drop what is new here: three columns, an index and four functions.
-- `read_first_screen` can stay: the previous API ignores what it adds.

-- ---------------------------------------------------------------------------
-- 1. The channel an album filled by hand is limited to.
-- ---------------------------------------------------------------------------

alter table public.photo_albums
  add column if not exists limited_to_channel_id uuid
    references public.chat_channels(id) on delete set null;

create index if not exists idx_photo_albums_limited_to_channel
  on public.photo_albums (limited_to_channel_id)
  where limited_to_channel_id is not null;

comment on column public.photo_albums.limited_to_channel_id is
  'The channel whose readers are this album''s readers, for an album filled by hand whose first photos came from a locked channel (add_photo_album_photos sets it, once). Null for an album everyone sees, and for one a channel keeps (channel_id decides that). If the channel opens to the chapter, so does the album; deleting it while locked hides the album (channel_deleted_at).';
comment on column public.photo_albums.channel_deleted_at is
  'Set when the channel this album kept, or was limited to, was deleted while not open to the whole chapter (#6438): the album then shows to nobody, so the cleared link never makes it chapter-wide. Its rows and files are kept until it is decided what becomes of them (#6508).';

-- The point of the cover to hold in view, as percentages from its left and top
-- (CSS object-position's, and expo-image's contentPosition's). It belongs to
-- the chosen cover: a new cover replaces it, and a cover nobody chose has none.
alter table public.photo_albums
  add column if not exists cover_focus_x smallint,
  add column if not exists cover_focus_y smallint;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'photo_albums_cover_focus'
  ) then
    alter table public.photo_albums
      add constraint photo_albums_cover_focus check (
        num_nulls(cover_focus_x, cover_focus_y) in (0, 2)
        and cover_focus_x between 0 and 100
        and cover_focus_y between 0 and 100
      );
  end if;
end $$;

comment on column public.photo_albums.cover_focus_x is
  'With cover_focus_y: the point of the chosen cover to hold in view when it is cropped, in percent from its left and top. Null is the middle.';

-- ---------------------------------------------------------------------------
-- 2. Which channels' photos an album may hold.
-- ---------------------------------------------------------------------------
--
-- False, never null, for a null row, as `chat_channel_open_to_chapter` is.

create or replace function public.chat_channel_can_keep_album(
  p_channel public.chat_channels
)
returns boolean
language sql
immutable
security invoker
set search_path = public, pg_temp
as $$
  select coalesce(
    (p_channel).type in ('PUBLIC', 'ROLE_GATED', 'PRIVATE')
      and not coalesce((p_channel).is_audit_log, false),
    false
  );
$$;

comment on function public.chat_channel_can_keep_album(public.chat_channels) is
  'Whether photo albums may hold this channel''s photos, its own album included: PUBLIC, ROLE_GATED or PRIVATE, never a DM, a group DM or the audit log. Its API twin is canKeepPhotoAlbum in apps/api/src/application/services/photo-album.service.ts.';

-- ---------------------------------------------------------------------------
-- 3. Which albums a reader sees, and the channels that decide it.
-- ---------------------------------------------------------------------------

create or replace function public.shown_photo_albums(
  p_chapter_id uuid,
  p_readable_channel_ids uuid[] default '{}'
)
returns setof public.photo_albums
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select al.*
    from public.photo_albums al
    left join public.chat_channels c
      on c.id = coalesce(al.channel_id, al.limited_to_channel_id)
     and c.chapter_id = p_chapter_id
   where al.chapter_id = p_chapter_id
     and al.channel_deleted_at is null
     and (
       coalesce(al.channel_id, al.limited_to_channel_id) is null
       or c.id = any (coalesce(p_readable_channel_ids, '{}'))
       or public.chat_channel_open_to_chapter(c)
     );
$$;

create or replace function public.photo_album_channel_ids(
  p_chapter_id uuid,
  p_album_id uuid default null
)
returns setof uuid
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select coalesce(al.channel_id, al.limited_to_channel_id)
    from public.photo_albums al
   where al.chapter_id = p_chapter_id
     and (p_album_id is null or al.id = p_album_id)
     and coalesce(al.channel_id, al.limited_to_channel_id) is not null
  union
  select a.channel_id
    from public.photo_album_photos p
    join public.chat_message_attachments a on a.id = p.chat_attachment_id
   where p.chapter_id = p_chapter_id
     and (p_album_id is null or p.album_id = p_album_id);
$$;

comment on function public.photo_album_channel_ids(uuid, uuid) is
  'Every channel that decides what a reader sees of the chapter''s albums, or of one: the one an album keeps or is limited to, and those its photos were posted in. The API passes back the ones the reader may read as p_readable_channel_ids.';

-- ---------------------------------------------------------------------------
-- 4. What a member sees.
-- ---------------------------------------------------------------------------
--
-- As 20261203105420's, except that a pulled photo shows wherever its reader
-- reads the channel it came from. The channel rule is asked once per channel
-- of the chapter (`sources`), not once per photo. `posted_at` is when a pulled
-- photo was posted in chat, or an upload added, for the days an album is from.

drop function if exists public.visible_photo_album_photos(uuid, uuid, uuid[], uuid[]);

create or replace function public.visible_photo_album_photos(
  p_chapter_id uuid,
  p_album_id uuid default null,
  p_hidden_user_ids uuid[] default '{}',
  p_readable_channel_ids uuid[] default '{}'
)
returns table (
  id uuid,
  album_id uuid,
  added_by uuid,
  created_at timestamptz,
  bucket text,
  storage_path text,
  preview_storage_path text,
  width integer,
  height integer,
  thumbhash text,
  chat_attachment_id uuid,
  channel_id uuid,
  message_id uuid,
  sender_id uuid,
  posted_at timestamptz
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with sources as materialized (
    select c.id
      from public.chat_channels c
     where c.chapter_id = p_chapter_id
       and public.chat_channel_can_keep_album(c)
       and (c.id = any (coalesce(p_readable_channel_ids, '{}'))
            or public.chat_channel_open_to_chapter(c))
  ),
  shown as materialized (
    select al.id
      from public.shown_photo_albums(p_chapter_id, p_readable_channel_ids) al
     where p_album_id is null or al.id = p_album_id
  )
  select p.id, p.album_id, p.added_by, p.created_at,
         'photos'::text, p.storage_path, p.preview_storage_path,
         p.width, p.height, p.thumbhash,
         null::uuid, null::uuid, null::uuid, null::uuid, p.created_at
    from public.photo_album_photos p
    join shown s on s.id = p.album_id
   where p.chapter_id = p_chapter_id
     and p.storage_path is not null
     and (p.added_by is null
          or not (p.added_by = any (coalesce(p_hidden_user_ids, '{}'))))
  union all
  select p.id, p.album_id, p.added_by, p.created_at,
         a.bucket, a.storage_path, a.preview_storage_path,
         a.width, a.height, a.thumbhash,
         a.id, a.channel_id, a.message_id, m.sender_id, a.created_at
    from public.photo_album_photos p
    join shown s on s.id = p.album_id
    join public.chat_message_attachments a on a.id = p.chat_attachment_id
    join public.chat_messages m on m.id = a.message_id
   where p.chapter_id = p_chapter_id
     and a.channel_id in (select src.id from sources src)
     and not m.is_deleted
     and (m.sender_id is null
          or not (m.sender_id = any (coalesce(p_hidden_user_ids, '{}'))));
$$;

-- Every album the reader sees, or the one asked for, with how many of its
-- photos they see and its cover: the chosen photo while it shows
-- (`cover_chosen`), else the first one added. `limited_to_id` is the locked
-- channel its readers are, for the lock beside its title; null for an album
-- everyone sees. `contributor_ids` are the few who added the most of what the
-- reader sees, most first, out of `contributor_count`; no one they blocked is
-- among them, though a photo a blocked member pulled from chat still shows.
drop function if exists public.photo_album_summaries(uuid, uuid[], uuid[]);

create or replace function public.photo_album_summaries(
  p_chapter_id uuid,
  p_hidden_user_ids uuid[] default '{}',
  p_readable_channel_ids uuid[] default '{}',
  p_album_id uuid default null
)
returns table (
  id uuid,
  title text,
  created_by uuid,
  created_at timestamptz,
  updated_at timestamptz,
  photo_count integer,
  cover_id uuid,
  cover_bucket text,
  cover_storage_path text,
  cover_preview_storage_path text,
  cover_width integer,
  cover_height integer,
  cover_thumbhash text,
  cover_chosen boolean,
  cover_first boolean,
  cover_focus_x smallint,
  cover_focus_y smallint,
  limited_to_id uuid,
  limited_to_name text,
  first_posted_at timestamptz,
  last_posted_at timestamptz,
  contributor_ids uuid[],
  contributor_count integer
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with albums as materialized (
    select al.*
      from public.shown_photo_albums(p_chapter_id, p_readable_channel_ids) al
     where p_album_id is null or al.id = p_album_id
  ),
  visible as materialized (
    select v.*, al.cover_photo_id, al.channel_id is not null as newest_first
      from public.visible_photo_album_photos(
             p_chapter_id, p_album_id, p_hidden_user_ids,
             p_readable_channel_ids) v
      join albums al on al.id = v.album_id
  ),
  counts as (
    select v.album_id, count(*)::int as photo_count,
           min(v.posted_at) as first_posted_at,
           max(v.posted_at) as last_posted_at
      from visible v
     group by v.album_id
  ),
  adders as (
    select v.album_id, v.added_by,
           row_number() over (
             partition by v.album_id order by count(*) desc, v.added_by
           ) as place
      from visible v
     where v.added_by is not null
       and not (v.added_by = any (coalesce(p_hidden_user_ids, '{}')))
     group by v.album_id, v.added_by
  ),
  contributors as (
    select a.album_id, count(*)::int as contributor_count,
           array_agg(a.added_by order by a.place) filter (where a.place <= 6)
             as contributor_ids
      from adders a
     group by a.album_id
  ),
  covers as (
    select distinct on (v.album_id) v.*
      from visible v
     order by v.album_id, (v.id = v.cover_photo_id) desc nulls last,
              v.created_at, v.id
  ),
  -- The first as the album reads (`photo_album_page`).
  firsts as (
    select distinct on (v.album_id) v.album_id, v.id
      from visible v
     order by v.album_id,
              case when v.newest_first then v.created_at end desc,
              case when v.newest_first then v.id end desc,
              v.created_at, v.id
  )
  select al.id, al.title, al.created_by, al.created_at, al.updated_at,
         coalesce(n.photo_count, 0),
         cv.id, cv.bucket, cv.storage_path, cv.preview_storage_path,
         cv.width, cv.height, cv.thumbhash,
         coalesce(cv.id = al.cover_photo_id, false),
         coalesce(cv.id = f.id, false),
         case when cv.id = al.cover_photo_id then al.cover_focus_x end,
         case when cv.id = al.cover_photo_id then al.cover_focus_y end,
         lim.id, lim.name,
         n.first_posted_at, n.last_posted_at,
         coalesce(w.contributor_ids, '{}'), coalesce(w.contributor_count, 0)
    from albums al
    left join counts n on n.album_id = al.id
    left join covers cv on cv.album_id = al.id
    left join firsts f on f.album_id = al.id
    left join contributors w on w.album_id = al.id
    left join public.chat_channels lim
      on lim.id = coalesce(al.channel_id, al.limited_to_channel_id)
     and not public.chat_channel_open_to_chapter(lim)
   order by al.created_at desc, al.id;
$$;

-- One page of an album's photos. An album a channel keeps reads newest first,
-- as the channel does; one filled by hand, in the order it was filled.
-- `p_after` and `p_after_id` are the last photo of the page before.
create or replace function public.photo_album_page(
  p_chapter_id uuid,
  p_album_id uuid,
  p_hidden_user_ids uuid[] default '{}',
  p_readable_channel_ids uuid[] default '{}',
  p_after timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 500
)
returns table (
  id uuid,
  album_id uuid,
  added_by uuid,
  created_at timestamptz,
  bucket text,
  storage_path text,
  preview_storage_path text,
  width integer,
  height integer,
  thumbhash text,
  chat_attachment_id uuid,
  channel_id uuid,
  message_id uuid,
  sender_id uuid
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select v.id, v.album_id, v.added_by, v.created_at,
         v.bucket, v.storage_path, v.preview_storage_path,
         v.width, v.height, v.thumbhash,
         v.chat_attachment_id, v.channel_id, v.message_id, v.sender_id
    from public.visible_photo_album_photos(
           p_chapter_id, p_album_id, p_hidden_user_ids,
           p_readable_channel_ids) v
    join public.photo_albums al on al.id = v.album_id
   where p_after is null
      or (al.channel_id is not null
          and (v.created_at, v.id) < (p_after, p_after_id))
      or (al.channel_id is null
          and (v.created_at, v.id) > (p_after, p_after_id))
   order by case when al.channel_id is not null then v.created_at end desc,
            case when al.channel_id is not null then v.id end desc,
            v.created_at, v.id
   limit least(greatest(coalesce(p_limit, 500), 1), 500);
$$;

-- ---------------------------------------------------------------------------
-- 5. A channel's photos, to pull by hand.
-- ---------------------------------------------------------------------------
--
-- As 20261203105420's, for any channel whose photos an album may hold. It says
-- nothing about who is asking: the API checks that the member reads the
-- channel before it calls, as it does for the channel's messages.

create or replace function public.channel_photo_attachments(
  p_chapter_id uuid,
  p_channel_id uuid,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 60,
  p_hidden_user_ids uuid[] default '{}'
)
returns table (
  id uuid,
  message_id uuid,
  bucket text,
  storage_path text,
  preview_storage_path text,
  width integer,
  height integer,
  thumbhash text,
  sender_id uuid,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select a.id, a.message_id, a.bucket, a.storage_path, a.preview_storage_path,
         a.width, a.height, a.thumbhash, m.sender_id, a.created_at
    from public.chat_message_attachments a
    join public.chat_messages m on m.id = a.message_id
    join public.chat_channels c on c.id = a.channel_id
   where a.channel_id = p_channel_id
     and c.chapter_id = p_chapter_id
     and public.chat_channel_can_keep_album(c)
     and not m.is_deleted
     and a.content_type like 'image/%'
     and a.external_url is null
     and (p_before is null
          or (a.created_at, a.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
     and (m.sender_id is null
          or not (m.sender_id = any (coalesce(p_hidden_user_ids, '{}'))))
   order by a.created_at desc, a.id desc
   limit least(greatest(coalesce(p_limit, 60), 1), 100);
$$;

-- ---------------------------------------------------------------------------
-- 6. Adding photos by hand.
-- ---------------------------------------------------------------------------
--
-- `p_photos` is an array of `{storage_path, preview_storage_path, width,
-- height, thumbhash}` or `{chat_attachment_id}`, in the order to add them; the
-- API has checked each. `p_locked_channel_id` is the first locked channel they
-- come from: when they are the maker's first photos, the album is limited to
-- its readers in the same write. `p_told_channel_id` is the locked channel
-- whose readers the member was told see the album, null for the whole chapter,
-- and is compared when `p_told` says they were told. Answers:
--   'added';
--   'gone'     no such album, or its channel was deleted;
--   'changed'  who would see the album isn't what the member was told: someone
--              else limited it or added to it first, or its channel opened or
--              closed. Nothing is written, so no photo lands in front of
--              people, or out of sight of people, its member wasn't told of;
--   'full'     more than `p_max`, for an album filled by hand.
-- A photo already filed raises 23505 and writes nothing.

create or replace function public.add_photo_album_photos(
  p_chapter_id uuid,
  p_album_id uuid,
  p_user_id uuid,
  p_photos jsonb,
  p_max integer,
  p_locked_channel_id uuid default null,
  p_told boolean default false,
  p_told_channel_id uuid default null
)
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_album public.photo_albums;
  v_held integer;
  v_limited_to uuid;
begin
  -- Not `for update`: a photo posted in a kept channel takes a key share on
  -- the album, and must not wait on an add.
  select * into v_album
    from public.photo_albums
   where id = p_album_id
     and chapter_id = p_chapter_id
     and channel_deleted_at is null
     for no key update;
  if not found then
    return 'gone';
  end if;

  select count(*) into v_held
    from public.photo_album_photos
   where album_id = p_album_id;

  -- The locked channel whose readers the album has once these are in it: the
  -- one it is tied to already, or the one its maker's first photos come from.
  select c.id into v_limited_to
    from public.chat_channels c
   where c.id = coalesce(
           v_album.channel_id,
           v_album.limited_to_channel_id,
           case when v_held = 0 and v_album.created_by = p_user_id
                then p_locked_channel_id end)
     and c.chapter_id = p_chapter_id
     and public.chat_channel_can_keep_album(c)
     and not public.chat_channel_open_to_chapter(c);

  if p_told and p_told_channel_id is distinct from v_limited_to then
    return 'changed';
  end if;

  if v_album.channel_id is null
     and v_held + jsonb_array_length(p_photos) > p_max then
    return 'full';
  end if;

  if v_limited_to is not null
     and v_album.channel_id is null
     and v_album.limited_to_channel_id is null then
    update public.photo_albums
       set limited_to_channel_id = v_limited_to
     where id = p_album_id;
  end if;

  insert into public.photo_album_photos
    (album_id, chapter_id, added_by, storage_path, preview_storage_path,
     chat_attachment_id, width, height, thumbhash)
  select p_album_id, p_chapter_id, p_user_id,
         x.photo ->> 'storage_path', x.photo ->> 'preview_storage_path',
         (x.photo ->> 'chat_attachment_id')::uuid,
         (x.photo ->> 'width')::integer, (x.photo ->> 'height')::integer,
         x.photo ->> 'thumbhash'
    from jsonb_array_elements(p_photos) with ordinality as x(photo, place)
   order by x.place;

  return 'added';
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. A channel's own album holds every photo in it.
-- ---------------------------------------------------------------------------
--
-- As 20261201193846's, without the cap.

create or replace function public.add_posted_photo_to_channel_album()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.content_type is null
     or new.content_type not like 'image/%'
     or new.external_url is not null then
    return new;
  end if;

  insert into public.photo_album_photos (album_id, chapter_id, added_by, chat_attachment_id)
  select al.id, al.chapter_id, m.sender_id, new.id
    from public.photo_albums al
    join public.chat_channels c on c.id = al.channel_id
    join public.chat_messages m on m.id = new.message_id
   where al.channel_id = new.channel_id
     and al.follows_channel
     and c.chapter_id = al.chapter_id
     and public.chat_channel_can_keep_album(c)
     and not m.is_deleted
  on conflict do nothing;
  return new;
end;
$$;

create or replace function public.set_channel_photo_album(
  p_chapter_id uuid,
  p_channel_id uuid,
  p_follow boolean,
  p_title text,
  p_user_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_album_id uuid;
  v_already boolean;
begin
  if not p_follow then
    update public.photo_albums
       set follows_channel = false
     where chapter_id = p_chapter_id
       and channel_id = p_channel_id
    returning id into v_album_id;
    return v_album_id;
  end if;

  if not exists (
    select 1 from public.chat_channels c
     where c.id = p_channel_id
       and c.chapter_id = p_chapter_id
       and public.chat_channel_can_keep_album(c)
  ) then
    raise exception 'channel % can''t keep a photo album', p_channel_id
      using errcode = '42501';
  end if;

  select id, follows_channel into v_album_id, v_already
    from public.photo_albums
   where chapter_id = p_chapter_id
     and channel_id = p_channel_id
   for update;
  if v_already then
    return v_album_id;
  end if;

  insert into public.photo_albums (chapter_id, title, created_by, channel_id, follows_channel)
  values (p_chapter_id, p_title, p_user_id, p_channel_id, true)
  on conflict (channel_id) where channel_id is not null
  do update set follows_channel = true
   where not public.photo_albums.follows_channel
  returning id into v_album_id;
  -- A racing call turned it on first and did the catch-up.
  if v_album_id is null then
    select id into v_album_id
      from public.photo_albums
     where channel_id = p_channel_id;
    return v_album_id;
  end if;

  insert into public.photo_album_photos
    (album_id, chapter_id, added_by, chat_attachment_id, created_at)
  select v_album_id, p_chapter_id, m.sender_id, a.id, a.created_at
    from public.chat_message_attachments a
    join public.chat_messages m on m.id = a.message_id
   where a.channel_id = p_channel_id
     and not m.is_deleted
     and a.content_type like 'image/%'
     and a.external_url is null
  on conflict do nothing;

  return v_album_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Deleting a locked channel hides the albums limited to it, too.
-- ---------------------------------------------------------------------------

create or replace function public.hide_closed_channel_photo_album()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.chat_channel_open_to_chapter(old) then
    update public.photo_albums
       set channel_deleted_at = now(),
           follows_channel = false
     where channel_id = old.id
        or limited_to_channel_id = old.id;
  end if;
  return old;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. The first screen's channels say which album each keeps.
--
-- As 20261222173333's, plus `photo_album_id` on each of `channels`, for a
-- channel's menu. It comes with the channel because a call of its own would be
-- one more on the way to every first screen. Its grants stay as they are.
-- ---------------------------------------------------------------------------

create or replace function public.read_first_screen(
  p_auth_id uuid,
  p_chapter_id uuid,
  p_parts text[],
  p_files integer,
  p_notices integer
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
  v_rows jsonb;
begin
  select u.id into v_user_id
  from users u
  join members m on m.user_id = u.id and m.chapter_id = p_chapter_id
  where u.supabase_auth_id = p_auth_id
    and u.deleted_at is null;
  if v_user_id is null then
    return null;
  end if;

  v_rows := jsonb_build_object('user_id', v_user_id);

  if 'people' = any (p_parts) then
    v_rows := v_rows || read_chapter_people(p_chapter_id);
  end if;

  if 'account' = any (p_parts) then
    v_rows := v_rows || jsonb_build_object(
      'user', (select to_jsonb(u) from users u where u.id = v_user_id),
      'settings', (
        select to_jsonb(s) from user_settings s where s.user_id = v_user_id
      ),
      'new_frapp_preview', (
        select jsonb_build_object(
          'user_id', p.user_id,
          'switched_on', p.switched_on,
          'added_at', p.added_at,
          'switched_at', p.switched_at,
          'notice_seen_at', p.notice_seen_at,
          'new_look', p.new_look,
          'new_look_at', p.new_look_at,
          'announcement_seen_at', p.announcement_seen_at
        )
        from new_frapp_preview p
        where p.user_id = v_user_id
      ),
      'release_ring', (
        select to_jsonb(r) from release_ring_of(v_user_id) r
      )
    );
  end if;

  if 'chapters' = any (p_parts) then
    v_rows := v_rows || jsonb_build_object(
      'own_memberships', (
        select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb)
        from members m
        where m.user_id = v_user_id
      ),
      'own_chapters', (
        select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb)
        from chapters c
        where c.id in (
          select m.chapter_id from members m where m.user_id = v_user_id
        )
      ),
      'slugs', (
        select coalesce(
          jsonb_agg(
            jsonb_build_object(
              'slug', t.slug,
              'chapter_id', t.chapter_id,
              'retired_at', t.retired_at,
              'created_at', t.created_at
            )
          ),
          '[]'::jsonb
        )
        from tenant_slugs t
        where t.retired_at is null
          and t.chapter_id in (
            select m.chapter_id from members m where m.user_id = v_user_id
          )
      )
    );
  end if;

  if 'chat' = any (p_parts) then
    v_rows := v_rows || jsonb_build_object(
      'channels', (
        select coalesce(
          jsonb_agg(
            to_jsonb(c) || jsonb_build_object('photo_album_id', a.id)
            order by c.created_at, c.id
          ),
          '[]'::jsonb
        )
        from chat_channels c
        left join photo_albums a on a.channel_id = c.id
        where c.chapter_id = p_chapter_id
      ),
      'hidden_channel_ids', (
        select coalesce(jsonb_agg(h.channel_id), '[]'::jsonb)
        from get_hidden_channel_ids(p_chapter_id, v_user_id) h
      ),
      'categories', (
        select coalesce(
          jsonb_agg(
            to_jsonb(g) order by g.display_order, g.created_at, g.id
          ),
          '[]'::jsonb
        )
        from chat_channel_categories g
        where g.chapter_id = p_chapter_id
      ),
      'levels', (
        select coalesce(
          jsonb_agg(
            jsonb_build_object(
              'user_id', l.user_id,
              'chapter_id', l.chapter_id,
              'scope', l.scope,
              'scope_id', l.scope_id,
              'scope_kind', l.scope_kind,
              'level', l.level,
              'muted_until', l.muted_until
            )
          ),
          '[]'::jsonb
        )
        from chat_notification_preferences l
        where l.user_id = v_user_id and l.chapter_id = p_chapter_id
      ),
      'sidebar', (
        select to_jsonb(s)
        from chat_sidebar_preferences s
        where s.chapter_id = p_chapter_id and s.user_id = v_user_id
      ),
      'pins', (
        select coalesce(jsonb_agg(s.channel_id), '[]'::jsonb)
        from chat_sidebar_pins s
        where s.chapter_id = p_chapter_id and s.user_id = v_user_id
      )
    );
  end if;

  if 'unread' = any (p_parts) then
    v_rows := v_rows || jsonb_build_object(
      'unread', (
        select coalesce(
          jsonb_agg(to_jsonb(n) order by n.channel_id), '[]'::jsonb
        )
        from get_channel_unread_counts(p_chapter_id, v_user_id) n
      )
    );
  end if;

  if 'blocks' = any (p_parts) then
    v_rows := v_rows || jsonb_build_object(
      'blocked_user_ids', (
        select coalesce(jsonb_agg(b.blocked_user_id), '[]'::jsonb)
        from chat_member_blocks b
        where b.chapter_id = p_chapter_id and b.blocker_user_id = v_user_id
      )
    );
  end if;

  if 'events' = any (p_parts) then
    v_rows := v_rows || jsonb_build_object(
      'events', (
        select coalesce(
          jsonb_agg(to_jsonb(e) order by e.start_time, e.id), '[]'::jsonb
        )
        from events e
        where e.chapter_id = p_chapter_id
      )
    );
  end if;

  if 'geofences' = any (p_parts) then
    v_rows := v_rows || jsonb_build_object(
      'geofences', (
        select coalesce(
          jsonb_agg(to_jsonb(g) order by g.created_at desc), '[]'::jsonb
        )
        from study_geofences g
        where g.chapter_id = p_chapter_id
      )
    );
  end if;

  if 'files' = any (p_parts) then
    v_rows := v_rows || jsonb_build_object(
      'files', (
        select coalesce(jsonb_agg(to_jsonb(f) order by f.id), '[]'::jsonb)
        from (
          select
            d.id, d.folder, d.who_can_see, d.also_seen_by, d.uploaded_by,
            d.drive_file_id, d.drive_link_status, d.meeting_id, d.event_id
          from chapter_documents d
          where d.chapter_id = p_chapter_id and d.meeting_id is null
          order by d.id
          limit p_files
        ) f
      ),
      'restricted_folders', (
        select coalesce(
          jsonb_agg(
            jsonb_build_object(
              'id', f.id, 'name', f.name, 'who_can_see', f.who_can_see
            )
            order by f.id
          ),
          '[]'::jsonb
        )
        from chapter_document_folders f
        where f.chapter_id = p_chapter_id and f.who_can_see is not null
      )
    );
  end if;

  if 'notices' = any (p_parts) then
    v_rows := v_rows || jsonb_build_object(
      'notices', (
        select coalesce(
          jsonb_agg(to_jsonb(page) order by page.created_at desc, page.id desc),
          '[]'::jsonb
        )
        from (
          select n.*
          from notifications n
          where n.user_id = v_user_id
            and n.chapter_id = p_chapter_id
            and n.data -> 'target' ->> 'screen' is distinct from 'chat'
          order by n.created_at desc, n.id desc
          limit p_notices
        ) page
      ),
      'chat_notices', (
        select coalesce(
          jsonb_agg(to_jsonb(page) order by page.created_at desc, page.id desc),
          '[]'::jsonb
        )
        from (
          select n.*
          from notifications n
          where n.user_id = v_user_id
            and n.chapter_id = p_chapter_id
            and n.data -> 'target' ->> 'screen' = 'chat'
          order by n.created_at desc, n.id desc
          limit p_notices
        ) page
      )
    );
  end if;

  return v_rows;
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Grants: the API's role only.
-- ---------------------------------------------------------------------------

do $$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'public.chat_channel_can_keep_album(public.chat_channels)',
    'public.shown_photo_albums(uuid, uuid[])',
    'public.photo_album_channel_ids(uuid, uuid)',
    'public.visible_photo_album_photos(uuid, uuid, uuid[], uuid[])',
    'public.photo_album_summaries(uuid, uuid[], uuid[], uuid)',
    'public.photo_album_page(uuid, uuid, uuid[], uuid[], timestamptz, uuid, integer)',
    'public.add_photo_album_photos(uuid, uuid, uuid, jsonb, integer, uuid, boolean, uuid)'
  ] loop
    execute format('revoke execute on function %s from public', v_fn);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke execute on function %s from anon', v_fn);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke execute on function %s from authenticated', v_fn);
    end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', v_fn);
    end if;
  end loop;
end $$;
