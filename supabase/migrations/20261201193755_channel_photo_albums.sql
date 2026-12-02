-- Photos: a channel that keeps a photo album (#6438, spec/behavior/photos.md
-- § A channel's album).
--
-- An officer who may manage a channel turns on "Keep a photo album" in its
-- settings. That links one album to the channel and adds the channel's photos
-- to it once; from then on every image posted there joins the album as it is
-- posted. Turning it off stops adding; the album and its photos stay, and
-- turning it on again picks the same album back up.
--
-- Open channels only (#6263's rule): the link is refused for a channel the
-- whole chapter can't read, the trigger adds nothing while the channel isn't
-- open, and `visible_photo_album_photos` already hides a pulled photo once its
-- channel closes. A private channel's album waits on Paul's call in #6439.
--
-- Additive: two nullable/defaulted columns, one index, one trigger, one
-- service-role function. Every album that exists keeps channel_id null and
-- follows_channel false, so nothing changes for them.

-- ---------------------------------------------------------------------------
-- 1. Which channel an album keeps.
-- ---------------------------------------------------------------------------
--
-- `channel_id` is the channel the album was made for, kept while the switch
-- is off so turning it back on reuses the album instead of making a second.
-- `follows_channel` is the switch, read only together with `channel_id`: a
-- deleted channel unlinks (set null) and leaves the flag as it was, which
-- matches nothing, so no check ties the two (one would make deleting a
-- followed channel fail). Its pulled photos leave through the attachment
-- cascade anyway.

alter table public.photo_albums
  add column if not exists channel_id uuid
    references public.chat_channels(id) on delete set null,
  add column if not exists follows_channel boolean not null default false;


-- One album per channel: the trigger's lookup, and what keeps a double click
-- on the switch from making two.
create unique index if not exists photo_albums_channel_key
  on public.photo_albums (channel_id)
  where channel_id is not null;

comment on column public.photo_albums.channel_id is
  'The channel this album keeps (#6438). Stays set while follows_channel is off, so turning it back on reuses the album.';
comment on column public.photo_albums.follows_channel is
  'On: every image posted in channel_id joins this album (trg_chat_attachments_follow_album), while the channel is open to the whole chapter.';

-- ---------------------------------------------------------------------------
-- 2. A photo posted in a kept channel joins its album.
-- ---------------------------------------------------------------------------
--
-- A trigger, not the API's send path, so every way an image reaches a channel
-- (a send, a Discord import) is covered by one rule.
-- The album's cap (ALBUM_PHOTOS_MAX in @repo/validation, 500) holds here too:
-- a full album stops taking new photos rather than failing the send. The
-- photo is credited to its sender.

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
     and c.type = 'PUBLIC'
     and c.who_can_see is null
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

drop trigger if exists trg_chat_attachments_follow_album on public.chat_message_attachments;
create trigger trg_chat_attachments_follow_album
  after insert on public.chat_message_attachments
  for each row
  execute function public.add_posted_photo_to_channel_album();

-- ---------------------------------------------------------------------------
-- 3. Turning the switch on or off.
-- ---------------------------------------------------------------------------
--
-- One call, so linking and the one-time catch-up land together. On: reuse
-- the channel's album or make one titled `p_title`, set it following, and add
-- the channel's standing photos it doesn't hold yet, newest first up to the
-- cap, each dated when it was posted so the album reads in chat's order. On
-- while it is already on changes nothing, so a repeated or stale request
-- never brings back a photo someone removed by hand. Off:
-- clear the switch and leave everything else. Returns the album's id, or null
-- when turning off a channel that never had one.
--
-- The API checks `channels:manage` and that the channel is open before it
-- calls; the open rule is repeated here so a slip there can't link a closed
-- channel (it raises instead).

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
       and c.type = 'PUBLIC'
       and c.who_can_see is null
       and not coalesce(c.is_audit_log, false)
  ) then
    raise exception 'channel % is not open to the whole chapter', p_channel_id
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
