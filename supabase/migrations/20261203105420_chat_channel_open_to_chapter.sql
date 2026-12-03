-- Photos: one SQL helper for "a channel open to the whole chapter" (#6465).
--
-- The rule (a PUBLIC channel with no who-can-see list, and not the audit
-- log) was written out in four album functions:
--
--   - `visible_photo_album_photos` and `photo_album_summaries`
--     (20261201193846): which linked albums show without the API passing the
--     channel as readable, and which pulled photos show in any album;
--   - `channel_photo_attachments` (20261129223009): which channels list
--     photos to pull by hand;
--   - `hide_closed_channel_photo_album` (20261201193846): which deleted
--     channel's album is hidden rather than left chapter-wide.
--
-- A copy missed when the rule changes would make these disagree, for example
-- an album that shows while the photos it pulled are hidden. This adds
-- `chat_channel_open_to_chapter(chat_channels)`, the one SQL statement of the
-- rule, and redefines the four functions to call it. Its API twin is
-- `isOpenToWholeChapter` (apps/api/src/domain/utils/channel-access.ts).
--
-- Behaviour is unchanged: each body below is its previous definition with
-- the inline test replaced by the helper, same signature, same grants
-- (`create or replace` keeps them). The pulled-photo test in
-- `visible_photo_album_photos`, previously
--   not audit_log and ((PUBLIC and no list) or (own channel and readable)),
-- is written as
--   open or (not audit_log and own channel and readable),
-- which is the same set. scripts/pglite/tiers/photo-albums*.mjs pin it.
--
-- The helper pins its search_path, as every public function here must
-- (scripts/pglite/tiers/security-definer-search-path.mjs), so Postgres can't
-- inline it and each call costs a function call. The pulled-photo test
-- therefore asks it once per channel of the chapter (`open_channels`), not
-- once per photo; the other sites ask it once per album or per request.
--
-- `add_posted_photo_to_channel_album` and `set_channel_photo_album`, which
-- #6465 also named, stopped testing this rule in 20261201193846: they take
-- any PUBLIC, ROLE_GATED or PRIVATE channel that isn't the audit log, so they
-- are left as they are.

-- ---------------------------------------------------------------------------
-- 1. The rule.
-- ---------------------------------------------------------------------------
--
-- False, never null, for a null row (a left join that found no channel), so
-- a caller can negate it safely.

create or replace function public.chat_channel_open_to_chapter(
  p_channel public.chat_channels
)
returns boolean
language sql
immutable
security invoker
set search_path = public, pg_temp
as $$
  select coalesce(
    (p_channel).type = 'PUBLIC'
      and (p_channel).who_can_see is null
      and not coalesce((p_channel).is_audit_log, false),
    false
  );
$$;

comment on function public.chat_channel_open_to_chapter(public.chat_channels) is
  'Whether every member of the chapter reads this channel: PUBLIC, no who-can-see list (ROLE_GATED is exactly "has a list"), not the audit log. The one SQL statement of the rule the photo album functions share (#6465); its API twin is isOpenToWholeChapter in apps/api/src/domain/utils/channel-access.ts. See 20261203105420_chat_channel_open_to_chapter.sql.';

do $$
declare
  v_fn text := 'public.chat_channel_open_to_chapter(public.chat_channels)';
begin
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
end $$;

-- ---------------------------------------------------------------------------
-- 2. What a member sees (as 20261201193846's).
-- ---------------------------------------------------------------------------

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
  sender_id uuid
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with open_channels as materialized (
    select c.id
      from public.chat_channels c
     where c.chapter_id = p_chapter_id
       and public.chat_channel_open_to_chapter(c)
  ),
  shown as (
    select al.id, al.channel_id
      from public.photo_albums al
      left join public.chat_channels lc on lc.id = al.channel_id
     where al.chapter_id = p_chapter_id
       and (p_album_id is null or al.id = p_album_id)
       and al.channel_deleted_at is null
       and (
         al.channel_id is null
         or al.channel_id = any (coalesce(p_readable_channel_ids, '{}'))
         or (lc.chapter_id = p_chapter_id
             and public.chat_channel_open_to_chapter(lc))
       )
  )
  select p.id, p.album_id, p.added_by, p.created_at,
         'photos'::text, p.storage_path, p.preview_storage_path,
         p.width, p.height, p.thumbhash,
         null::uuid, null::uuid, null::uuid, null::uuid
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
         a.id, a.channel_id, a.message_id, m.sender_id
    from public.photo_album_photos p
    join shown s on s.id = p.album_id
    join public.chat_message_attachments a on a.id = p.chat_attachment_id
    join public.chat_messages m on m.id = a.message_id
    join public.chat_channels c on c.id = a.channel_id
   where p.chapter_id = p_chapter_id
     and c.chapter_id = p_chapter_id
     and (
       a.channel_id in (select o.id from open_channels o)
       or (not coalesce(c.is_audit_log, false)
           and a.channel_id = s.channel_id
           and a.channel_id = any (coalesce(p_readable_channel_ids, '{}')))
     )
     and not m.is_deleted
     and (m.sender_id is null
          or not (m.sender_id = any (coalesce(p_hidden_user_ids, '{}'))));
$$;

create or replace function public.photo_album_summaries(
  p_chapter_id uuid,
  p_hidden_user_ids uuid[] default '{}',
  p_readable_channel_ids uuid[] default '{}'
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
  cover_thumbhash text
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with visible as materialized (
    select v.*, al.cover_photo_id
      from public.visible_photo_album_photos(
             p_chapter_id, null, p_hidden_user_ids, p_readable_channel_ids) v
      join public.photo_albums al on al.id = v.album_id
  ),
  counts as (
    select album_id, count(*)::int as photo_count
      from visible
     group by album_id
  ),
  covers as (
    select distinct on (album_id) *
      from visible
     order by album_id, (id = cover_photo_id) desc, created_at, id
  )
  select al.id, al.title, al.created_by, al.created_at, al.updated_at,
         coalesce(n.photo_count, 0),
         cv.id, cv.bucket, cv.storage_path, cv.preview_storage_path,
         cv.width, cv.height, cv.thumbhash
    from public.photo_albums al
    left join public.chat_channels lc on lc.id = al.channel_id
    left join counts n on n.album_id = al.id
    left join covers cv on cv.album_id = al.id
   where al.chapter_id = p_chapter_id
     and al.channel_deleted_at is null
     and (
       al.channel_id is null
       or al.channel_id = any (coalesce(p_readable_channel_ids, '{}'))
       or (lc.chapter_id = p_chapter_id
           and public.chat_channel_open_to_chapter(lc))
     )
   order by al.created_at desc, al.id;
$$;

-- ---------------------------------------------------------------------------
-- 3. Which channels list photos to pull by hand (as 20261129223009's).
-- ---------------------------------------------------------------------------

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
     and public.chat_channel_open_to_chapter(c)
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
-- 4. A channel that isn't open hides its album when it goes
--    (as 20261201193846's).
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
     where channel_id = old.id;
  end if;
  return old;
end;
$$;
