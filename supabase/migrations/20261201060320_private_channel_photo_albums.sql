-- Photos: a private channel's album (#6438, decided in #6439 option A;
-- spec/behavior/photos.md § A channel's album).
--
-- 20261201042353 let an open channel keep a photo album. This lets any
-- channel a member reads keep one (open, limited to some roles, or private;
-- never a DM, a group DM or the audit log), and makes the album's readers
-- exactly the channel's readers:
--
--   - an album linked to a channel (`channel_id` set) shows only to someone
--     who reads that channel. The API decides who that is with chat's own
--     predicate (`canAccessChannel`, through ChannelAccessService) and passes
--     the linked channels the reader may read as `p_readable_channel_ids`; a
--     channel open to the whole chapter shows without it, so a caller that
--     passes nothing (an API on the previous revision) sees exactly what it
--     saw before and never a members-only album. Membership is read on every
--     request, so someone taken out of the channel loses the album at once;
--   - a photo pulled from a channel that isn't open shows only in the album
--     linked to that channel, to its readers. Only the trigger and the
--     catch-up put one there: a pull by hand still takes open channels only;
--   - deleting a channel that isn't open hides its album from everyone
--     (`channel_deleted_at`) rather than letting the cleared link make it
--     chapter-wide. Nothing is deleted: what becomes of it waits on Paul.
--     An open channel's album stays, unlinked and listed, as before.
--
-- Both tables stay RLS on with no policies and no client grants: a member's
-- own token reads no album, photo or function here
-- (scripts/pglite/tiers/photo-albums-private-channel.mjs proves it).
--
-- Additive: one nullable column, the two read functions gain a defaulted
-- parameter (dropped and recreated, since Postgres can't add a parameter in
-- place; a call by name with the old arguments still resolves), the trigger
-- and `set_channel_photo_album` widen which channels they take, and one
-- trigger is added on `chat_channels`. No row changes.

alter table public.photo_albums
  add column if not exists channel_deleted_at timestamptz;

comment on column public.photo_albums.channel_deleted_at is
  'Set when the channel this album kept was deleted while not open to the whole chapter (#6438): the album then shows to nobody, so the cleared channel_id never makes it chapter-wide. Its rows and files are kept until Paul decides what becomes of them.';

-- ---------------------------------------------------------------------------
-- 1. What a member sees.
-- ---------------------------------------------------------------------------
--
-- As 20261129223009's, plus `p_readable_channel_ids`: the linked channels the
-- API found the reader may read. An album shows when it keeps no channel,
-- keeps one open to the whole chapter, or keeps one in that list, and never
-- once a channel that wasn't open was deleted under it (section 3). A pulled
-- photo shows, in an album that shows, while its message stands and its
-- channel is open to the whole chapter, or is the album's own channel and in
-- that list.

drop function if exists public.photo_album_summaries(uuid, uuid[]);
drop function if exists public.visible_photo_album_photos(uuid, uuid, uuid[]);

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
  with shown as (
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
             and lc.type = 'PUBLIC'
             and lc.who_can_see is null
             and not coalesce(lc.is_audit_log, false))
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
     and not coalesce(c.is_audit_log, false)
     and (
       (c.type = 'PUBLIC' and c.who_can_see is null)
       or (a.channel_id = s.channel_id
           and a.channel_id = any (coalesce(p_readable_channel_ids, '{}')))
     )
     and not m.is_deleted
     and (m.sender_id is null
          or not (m.sender_id = any (coalesce(p_hidden_user_ids, '{}'))));
$$;

-- Every album the reader sees, with how many of its photos they see and its
-- cover: the chosen photo while it shows, else the first one added. An album
-- the reader may not see is left out entirely, title and all.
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
           and lc.type = 'PUBLIC'
           and lc.who_can_see is null
           and not coalesce(lc.is_audit_log, false))
     )
   order by al.created_at desc, al.id;
$$;

do $$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'public.visible_photo_album_photos(uuid, uuid, uuid[], uuid[])',
    'public.photo_album_summaries(uuid, uuid[], uuid[])'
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

-- ---------------------------------------------------------------------------
-- 2. Which channels can keep an album.
-- ---------------------------------------------------------------------------
--
-- Any channel a member reads by its lists or its members: PUBLIC, ROLE_GATED
-- or PRIVATE. Never a DM or group DM (they belong to their members, and no
-- officer manages one) or the audit log. The trigger adds to an album whose
-- channel is one of these; `set_channel_photo_album` links only one of these.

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
     and c.type in ('PUBLIC', 'ROLE_GATED', 'PRIVATE')
     and not coalesce(c.is_audit_log, false)
     and not m.is_deleted
     and (select count(*) from public.photo_album_photos p where p.album_id = al.id) < 500
  on conflict do nothing;
  return new;
end;
$$;

revoke all on function public.add_posted_photo_to_channel_album() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.add_posted_photo_to_channel_album() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.add_posted_photo_to_channel_album() from authenticated;
  end if;
end $$;

-- As 20261201042353's, with the channel check widened as above. The API
-- checks `channels:manage`, that the officer reads the channel, and that it
-- can keep an album before it calls; the rule is repeated here so a slip
-- there can't link a DM or the audit log (it raises instead).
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
  v_held integer;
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
       and c.type in ('PUBLIC', 'ROLE_GATED', 'PRIVATE')
       and not coalesce(c.is_audit_log, false)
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

  select count(*) into v_held
    from public.photo_album_photos
   where album_id = v_album_id;

  insert into public.photo_album_photos
    (album_id, chapter_id, added_by, chat_attachment_id, created_at)
  select v_album_id, p_chapter_id, s.sender_id, s.id, s.created_at
    from (
      select a.id, m.sender_id, a.created_at
        from public.chat_message_attachments a
        join public.chat_messages m on m.id = a.message_id
       where a.channel_id = p_channel_id
         and not m.is_deleted
         and a.content_type like 'image/%'
         and a.external_url is null
         and not exists (
           select 1 from public.photo_album_photos p
            where p.album_id = v_album_id and p.chat_attachment_id = a.id
         )
       order by a.created_at desc, a.id desc
       limit greatest(500 - v_held, 0)
    ) s
   order by s.created_at, s.id
  on conflict do nothing;

  return v_album_id;
end;
$$;

do $$
declare
  v_fn text := 'public.set_channel_photo_album(uuid, uuid, boolean, text, uuid)';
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
-- 3. A channel that isn't open hides its album when it goes.
-- ---------------------------------------------------------------------------
--
-- `photo_albums.channel_id` is `on delete set null`, and an album with no
-- channel is chapter-wide. For a channel the whole chapter couldn't read that
-- would hand its album, and whatever was uploaded into it, to everyone. So
-- before such a channel goes, its album is switched off and marked
-- `channel_deleted_at`, which every read hides from everyone. Nothing is
-- deleted: the rows stay, so their uploaded files stay referenced (no other
-- album can claim one, `photo_album_photos_storage_path_key`), and what
-- becomes of the album is Paul's call (#6508). The channel's own chat photos leave
-- with their messages through the cascade, as before. An open channel's
-- album is left to the foreign key and stays, unlinked and listed, as
-- 20261201042353 decided.

create or replace function public.hide_closed_channel_photo_album()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not (old.type = 'PUBLIC'
          and old.who_can_see is null
          and not coalesce(old.is_audit_log, false)) then
    update public.photo_albums
       set channel_deleted_at = now(),
           follows_channel = false
     where channel_id = old.id;
  end if;
  return old;
end;
$$;

revoke all on function public.hide_closed_channel_photo_album() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.hide_closed_channel_photo_album() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.hide_closed_channel_photo_album() from authenticated;
  end if;
end $$;

drop trigger if exists trg_chat_channels_hide_closed_album on public.chat_channels;
create trigger trg_chat_channels_hide_closed_album
  before delete on public.chat_channels
  for each row
  execute function public.hide_closed_channel_photo_album();

comment on column public.photo_albums.channel_id is
  'The channel this album keeps (#6438). Its readers are exactly the channel''s readers (#6439 A): visible_photo_album_photos and photo_album_summaries show it only for a channel open to the whole chapter or one the API passes as readable. Stays set while follows_channel is off. Deleting a channel that isn''t open hides the album from everyone (channel_deleted_at, trg_chat_channels_hide_closed_album).';
comment on column public.photo_albums.follows_channel is
  'On: every image posted in channel_id joins this album (trg_chat_attachments_follow_album), for a PUBLIC, ROLE_GATED or PRIVATE channel that isn''t the audit log.';
