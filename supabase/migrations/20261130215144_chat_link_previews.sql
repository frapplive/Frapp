-- Link preview cards in chat (#4806, step 1 of #6410).
--
-- spec/behavior/chat/README.md § Link previews and embeds owns the rule. A
-- message's first link shows a card under it (the page's title, site name,
-- description and image) on web and phone. The API reads the page, never a
-- member's client, so no member's address reaches the site; and the page's
-- image is copied into the private `chat` bucket and signed like an
-- attachment, so no member's client loads it from the site either.
--
-- 1. `chat_messages.link_preview` (jsonb, null): the card, written only by the
--    API once it has read the page: `url`, `title`, `site_name`,
--    `description`, `has_image`. Null while the page is unread, when it has
--    nothing to show, when the read failed, after the sender removed it, and
--    on a deleted message. A null is the plain link, never a broken card. It
--    is a column of the message, not a join, so the row's own Realtime UPDATE
--    echo carries the card to every open chat, as an edit does.
-- 2. `chat_message_link_preview_url(body)`: the link a message previews, its
--    first http(s) URL outside code, cut by the rules `activity_action_links`
--    uses (a URL ends at whitespace, a bracket or a quote; trailing sentence
--    punctuation is not part of it; a URL with userinfo is never one), plus:
--    no port (never read), no Frapp link (`frapp.live` and its subdomains
--    draw their own way), and nothing longer than 2048 characters.
-- 3. `chat_link_previews`: the API's bookkeeping, one row per message with a
--    link: the URL, `state` (`pending` → `done`, or `gone` once the message
--    or its link went and the stored image is still to delete), the read's
--    attempts and when the last began, and the image's object key. RLS on,
--    no policies: API only, like every chat table.
-- 4. The triggers. Before an update that changes a message's previewed link,
--    or deletes it, the card is cleared in the same write, so an edit never
--    shows the old page's card. After an insert with a link, its row is
--    queued; after an update that changes the link, the row is queued again
--    for the new one, or marked `gone` when there is no link left or the
--    message is deleted. An edit that keeps the link changes nothing, so a
--    preview the sender removed stays removed.
-- 5. `chat_link_preview_finish(...)`: stores a read's card on the message and
--    ends its row, in one transaction, only while the row still waits for
--    that URL with that claim. An edit that changed the link mid-read makes
--    it a no-op, so a stale card is never written. It hands back the image an
--    earlier read stored, when this one replaced it, for the API to delete.
-- 6. `chat_link_preview_remove(...)`: the sender's "Remove preview", which
--    clears the card and marks the row `gone` in one transaction.
--
-- No backfill: messages already sent keep their plain links.

-- 1. ---------------------------------------------------------------------------

alter table public.chat_messages
  add column if not exists link_preview jsonb;

-- 2. ---------------------------------------------------------------------------

create or replace function public.chat_message_link_preview_url(body text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select u.url
  from (
    select
      raw.ord,
      raw.cleaned as url,
      substring(raw.cleaned from '^[a-zA-Z]+://([^/?#]*)') as authority,
      lower(substring(raw.cleaned from '^[a-zA-Z]+://([^/:?#@]+)(?::[0-9]*)?(?:[/?#]|$)'))
        as host
    from (
      select m.ord,
             regexp_replace(m.match[1], '[.,;:!?''"*_~]+$', '') as cleaned
      -- Code is not a link on either client, so a URL inside a fenced block or
      -- an inline code span is blanked before the match.
      from regexp_matches(
        regexp_replace(
          regexp_replace(coalesce(body, ''), '```[\s\S]*?```', ' ', 'g'),
          '`[^`]*`', ' ', 'g'
        ),
        '(https?://[^\s<>()\[\]{}"''`]+)',
        'gi'
      ) with ordinality as m (match, ord)
    ) raw
  ) u
  where u.host is not null
    and position('@' in u.authority) = 0
    -- A port is never read (the fetcher refuses one), so it never takes the
    -- first link's place from a link that can be.
    and position(':' in u.authority) = 0
    and u.host <> 'frapp.live'
    and u.host not like '%.frapp.live'
    and length(u.url) <= 2048
  order by u.ord
  limit 1
$$;

-- 3. ---------------------------------------------------------------------------

create table if not exists public.chat_link_previews (
  message_id uuid primary key
    references public.chat_messages (id) on delete cascade,
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  channel_id uuid not null references public.chat_channels (id) on delete cascade,
  url text not null,
  -- `pending`: waiting for a read. `done`: answered, with a card or without.
  -- `gone`: the message or its link went; the API deletes the stored image,
  -- then the row.
  state text not null default 'pending'
    check (state in ('pending', 'done', 'gone')),
  -- Raised by each read's claim, a compare-and-set as the link title sweep's.
  attempts smallint not null default 0,
  checked_at timestamptz,
  -- The page's image, copied into the `chat` bucket; null when none is held.
  image_path text,
  created_at timestamptz not null default now()
);

alter table public.chat_link_previews enable row level security;

-- The sweep's two reads: rows waiting for a read, newest first, and rows
-- whose image is still to delete.
create index if not exists idx_chat_link_previews_pending
  on public.chat_link_previews (created_at desc)
  where state = 'pending';

create index if not exists idx_chat_link_previews_gone
  on public.chat_link_previews (created_at)
  where state = 'gone';

-- 4. ---------------------------------------------------------------------------

-- Clears the card when the link it was read from changes or the message is
-- deleted. Before the write, so the card goes in the same row version (and
-- the same Realtime echo) as the edit.
create or replace function public.chat_messages_clear_link_preview()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.link_preview is not null
     and (new.is_deleted
          or chat_message_link_preview_url(new.content)
             is distinct from chat_message_link_preview_url(old.content)) then
    new.link_preview := null;
  end if;
  return new;
end
$$;

-- A trigger function needs no grant; it is not an RPC.
revoke all on function public.chat_messages_clear_link_preview()
  from public, anon, authenticated;

drop trigger if exists chat_messages_clear_link_preview on public.chat_messages;
create trigger chat_messages_clear_link_preview
  before update of content, is_deleted on public.chat_messages
  for each row
  when (old.content is distinct from new.content
        or old.is_deleted is distinct from new.is_deleted)
  execute function public.chat_messages_clear_link_preview();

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
          created_at = now();
  exception when others then
    raise warning 'chat_messages_queue_link_preview failed for message %: %',
      new.id, sqlerrm;
  end;
  return null;
end
$$;

revoke all on function public.chat_messages_queue_link_preview()
  from public, anon, authenticated;

drop trigger if exists chat_messages_queue_link_preview on public.chat_messages;
create trigger chat_messages_queue_link_preview
  after insert on public.chat_messages
  for each row
  when (new.content ~* 'https?://')
  execute function public.chat_messages_queue_link_preview();

drop trigger if exists chat_messages_requeue_link_preview on public.chat_messages;
create trigger chat_messages_requeue_link_preview
  after update of content, is_deleted on public.chat_messages
  for each row
  when (old.content is distinct from new.content
        or old.is_deleted is distinct from new.is_deleted)
  execute function public.chat_messages_queue_link_preview();

-- 5. ---------------------------------------------------------------------------

-- Stores a read's answer: `p_preview` is the card, or null for a page with
-- nothing to show (or one whose reads all failed). `stored` says whether it
-- was stored; `replaced_image_path` is the image an earlier read of this
-- message stored and this one replaced, for the API to delete.
create or replace function public.chat_link_preview_finish(
  p_message_id uuid,
  p_url text,
  p_attempts smallint,
  p_preview jsonb,
  p_image_path text
)
returns table (stored boolean, replaced_image_path text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  previous text;
begin
  -- The message first, then its row: the order an edit or a delete takes them
  -- (the row update, then its AFTER trigger), so the two can't deadlock.
  perform 1 from chat_messages where id = p_message_id for update;
  select p.image_path into previous
    from chat_link_previews p
   where p.message_id = p_message_id
     and p.url = p_url
     and p.attempts = p_attempts
     and p.state = 'pending'
   for update;
  if not found then
    return query select false, null::text;
    return;
  end if;
  update chat_link_previews
     set state = 'done',
         image_path = p_image_path
   where message_id = p_message_id;
  update chat_messages
     set link_preview = p_preview
   where id = p_message_id
     and not is_deleted
     and link_preview is distinct from p_preview;
  return query select true,
    case when previous is distinct from p_image_path then previous end;
end
$$;

revoke all on function public.chat_link_preview_finish(uuid, text, smallint, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.chat_link_preview_finish(uuid, text, smallint, jsonb, text)
  to service_role;

-- 6. ---------------------------------------------------------------------------

-- The sender's "Remove preview": clears the card and marks the row `gone`, so
-- the API deletes the stored image and an edit that keeps the link brings no
-- card back. Only within `p_chapter_id`. True when a card was cleared. The
-- API checks that the caller sent the message before calling it.
create or replace function public.chat_link_preview_remove(
  p_chapter_id uuid,
  p_message_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cleared integer;
begin
  -- The message's row is locked first by this update, then the preview row:
  -- the same order as an edit and its trigger.
  update chat_messages m
     set link_preview = null
    from chat_link_previews p
   where m.id = p_message_id
     and p.message_id = m.id
     and p.chapter_id = p_chapter_id
     and m.link_preview is not null;
  get diagnostics cleared = row_count;
  update chat_link_previews
     set state = 'gone'
   where message_id = p_message_id
     and chapter_id = p_chapter_id;
  return cleared > 0;
end
$$;

revoke all on function public.chat_link_preview_remove(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.chat_link_preview_remove(uuid, uuid)
  to service_role;
