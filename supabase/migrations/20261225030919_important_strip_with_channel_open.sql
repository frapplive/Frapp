-- Open a channel with its "1 important message" strip in the same call (#8804).
--
-- Every first open of a chat sent a second request, `GET
-- /v1/channels/:id/important`, beside the one that opens it. Answering the
-- strip from `GET /v1/channels/:id/open` cost that route a second turn to the
-- database, so `read_channel_open` brings its rows too: the live timeline
-- messages flagged Important since `p_important_since`, at most
-- `p_important_limit` of them, and which of those the caller has seen. It
-- still decides nothing. How far back the strip looks and what it counts stay
-- in the API (`ChatImportantService`).
--
-- The body is `20261222165646`'s, unchanged but for that. A new argument makes
-- a new function, and two would leave the API's named call ambiguous, so the
-- old one is dropped and this one created in this migration's transaction.
--
-- Promotion: before the API that calls it with the new arguments. The API
-- running until then names four, which the defaults fill (no strip rows), and
-- reads the answer's fields by name. To check: `select pronargs from pg_proc
-- where proname = 'read_channel_open';` gives one row, 6.
-- Rollback: drop this function and run section 2 of `20261222165646` again. An
-- API that names six then finds no such function and makes its separate reads.

drop function if exists public.read_channel_open(uuid, uuid, uuid, integer);

create or replace function public.read_channel_open(
  p_auth_id uuid,
  p_chapter_id uuid,
  p_channel_id uuid,
  p_limit integer,
  p_important_since timestamptz default null,
  p_important_limit integer default 0
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
  v_channel jsonb;
  v_messages jsonb;
  v_lines jsonb;
  v_ids uuid[];
  v_line_ids uuid[];
  v_important jsonb;
  v_important_ids uuid[];
begin
  select u.id into v_user_id
  from users u
  join members m on m.user_id = u.id and m.chapter_id = p_chapter_id
  where u.supabase_auth_id = p_auth_id
    and u.deleted_at is null;
  if v_user_id is null then
    return null;
  end if;

  select to_jsonb(c) into v_channel
  from chat_channels c
  where c.id = p_channel_id and c.chapter_id = p_chapter_id;
  if v_channel is null then
    return jsonb_build_object('user_id', v_user_id, 'channel', null);
  end if;

  select coalesce(array_agg(page.id order by page.created_at desc), '{}')
  into v_ids
  from (
    select cm.id, cm.created_at
    from chat_messages cm
    where cm.channel_id = p_channel_id
      and cm.thread_root_id is null
    order by cm.created_at desc
    limit p_limit
  ) page;

  select array_remove(
    array[c.background_message_id, ch.chat_background_message_id], null
  )
  into v_line_ids
  from chat_channels c
  join chapters ch on ch.id = c.chapter_id
  where c.id = p_channel_id;

  select
    coalesce(
      jsonb_agg(to_jsonb(picked) order by array_position(v_ids, picked.id))
        filter (where picked.id = any (v_ids)),
      '[]'::jsonb
    ),
    coalesce(
      jsonb_agg(to_jsonb(picked)) filter (where picked.id = any (v_line_ids)),
      '[]'::jsonb
    )
  into v_messages, v_lines
  from (
    select
      cm.id, cm.channel_id, cm.sender_id, cm.author_name,
      cm.author_avatar_path, cm.author_external_id, cm.content, cm.type,
      cm.kind, cm.payload, cm.client_message_id, cm.reply_to_id, cm.metadata,
      cm.mentions, cm.thread_root_id, cm.thread_reply_count,
      cm.thread_last_reply_at, cm.thread_recent_sender_ids,
      cm.thread_last_reply, cm.forwarded_from, cm.link_preview, cm.is_pinned,
      cm.pinned_at, cm.pinned_by, cm.flag, cm.flagged_by, cm.flagged_at,
      cm.edited_at, cm.is_deleted, cm.created_at
    from chat_messages cm
    where cm.id = any (v_ids || v_line_ids)
  ) picked;

  select
    coalesce(
      jsonb_agg(to_jsonb(page) order by page.flagged_at desc, page.id desc),
      '[]'::jsonb
    ),
    coalesce(array_agg(page.id), '{}')
  into v_important, v_important_ids
  from (
    select
      cm.id, cm.sender_id, cm.author_name, cm.content, cm.flagged_by,
      cm.flagged_at, cm.created_at
    from chat_messages cm
    where cm.channel_id = p_channel_id
      and cm.flag = 'important'
      and not cm.is_deleted
      and cm.thread_root_id is null
      and cm.flagged_at >= p_important_since
    order by cm.flagged_at desc, cm.id desc
    limit p_important_limit
  ) page;

  return read_chapter_people(p_chapter_id) || jsonb_build_object(
    'user_id', v_user_id,
    'channel', v_channel,
    'messages', v_messages,
    'background_lines', v_lines,
    'important', v_important,
    'important_seen', (
      select coalesce(
        jsonb_agg(jsonb_build_object('message_id', s.message_id)), '[]'::jsonb
      )
      from chat_message_important_seen s
      where s.user_id = v_user_id
        and s.chapter_id = p_chapter_id
        and s.message_id = any (v_important_ids)
    ),
    'blocked_user_ids', (
      select coalesce(jsonb_agg(b.blocked_user_id), '[]'::jsonb)
      from chat_member_blocks b
      where b.chapter_id = p_chapter_id and b.blocker_user_id = v_user_id
    ),
    'actions', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', a.id,
            'message_id', a.message_id,
            'user_id', a.user_id,
            'action_type', a.action_type,
            'payload', a.payload,
            'created_at', a.created_at
          )
          order by a.id
        ),
        '[]'::jsonb
      )
      from chat_message_actions a
      where a.message_id = any (v_ids)
    ),
    'attachments', (
      select coalesce(
        jsonb_agg(
          -- Never `external_url`: `stripAttachmentRow` says why.
          (to_jsonb(f) - 'external_url')
            || jsonb_build_object('sender_id', cm.sender_id)
          order by f.created_at
        ),
        '[]'::jsonb
      )
      from chat_message_attachments f
      join chat_messages cm on cm.id = f.message_id
      where f.message_id = any (v_ids)
        and f.channel_id = p_channel_id
        and not cm.is_deleted
    ),
    'link_images', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'message_id', p.message_id,
            'image_path', p.image_path,
            'sender_id', cm.sender_id
          )
        ),
        '[]'::jsonb
      )
      from chat_link_previews p
      join chat_messages cm on cm.id = p.message_id
      where p.message_id = any (v_ids)
        and p.chapter_id = p_chapter_id
        and p.channel_id = p_channel_id
        and p.state = 'done'
        and p.image_path is not null
        and not cm.is_deleted
    )
  );
end;
$$;

-- The API's service-role client is the only caller.
revoke all on function
  public.read_channel_open(uuid, uuid, uuid, integer, timestamptz, integer)
  from public, anon, authenticated;
grant execute on function
  public.read_channel_open(uuid, uuid, uuid, integer, timestamptz, integer)
  to service_role;
