-- Remember the video a short link reached (#7098).
--
-- A short link (`vm.tiktok.com/…`, `tiktok.com/t/…`, a `bit.ly` to YouTube)
-- is a video only once a read follows its redirects to one (#6474). If the
-- row's last try was claimed and never finished (its write failed, or the
-- process died after the read), the sweep ends it without a fourth read, and
-- the posted URL alone isn't a video, so the link ended plain though the read
-- had found the video.
--
-- 1. `chat_link_previews.video_url` (text, null): the first address a read of
--    this row's URL reached that is an allowlisted video, written by the API
--    right after the read. The sweep's end without a read uses it for the bare
--    video card. Null until a read finds one.
-- 2. `chat_messages_queue_link_preview()` again, unchanged except that a
--    requeue clears `video_url` with the attempts, so a link edited to another
--    URL never inherits the old one's video.

-- 1. ---------------------------------------------------------------------------

alter table public.chat_link_previews
  add column if not exists video_url text;

-- 2. ---------------------------------------------------------------------------

-- Queues the read. `security definer` for the reason the link index trigger
-- is: an importer or a later caller may not bypass RLS. A failure is
-- swallowed with a warning: a missing preview is a plain link, and a chat
-- message that fails to send over it is far worse. Only a live member's text
-- message is previewed: an imported archive, a system notice, a card kind
-- and a GIF are not.
create or replace function public.chat_messages_queue_link_preview()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  link text;
begin
  begin
    link := case
      when new.is_deleted
        or coalesce(new.kind, 'text') <> 'text'
        or new.sender_id is null
        or coalesce(new.metadata, '{}'::jsonb) ? 'gif'
      then null
      else chat_message_link_preview_url(new.content)
    end;

    if tg_op = 'UPDATE' then
      if link is not distinct from chat_message_link_preview_url(old.content)
         and not new.is_deleted then
        return null;
      end if;
      if link is null then
        update chat_link_previews set state = 'gone'
         where message_id = new.id;
        return null;
      end if;
    elsif link is null then
      return null;
    end if;

    insert into chat_link_previews (message_id, chapter_id, channel_id, url)
    select new.id, c.chapter_id, new.channel_id, link
      from chat_channels c
     where c.id = new.channel_id
    on conflict (message_id) do update
      set url = excluded.url,
          state = 'pending',
          attempts = 0,
          checked_at = null,
          video_url = null,
          created_at = now();
  exception when others then
    raise warning 'chat_messages_queue_link_preview failed for message %: %',
      new.id, sqlerrm;
  end;
  return null;
end
$$;

