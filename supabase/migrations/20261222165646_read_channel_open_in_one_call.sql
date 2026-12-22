-- Read everything a channel opens with in one call (#8716).
--
-- `GET /v1/channels/:id/open` asked for these rows in up to four turns: the
-- channel, then the chapter's people and the newest messages, then what hangs
-- off those messages. `read_channel_open` answers them all, so the API can ask
-- while its session check is still running.
--
-- It fetches rows and decides nothing. Who may see the channel, and whose
-- messages are masked, stay in the API (`canAccessChannel`, `chat-block-mask`),
-- which discards the answer when the caller is refused. A caller with no
-- membership in the chapter gets null, so nothing is read for them here.
--
-- Promotion: before the API that calls it. It adds two functions and changes
-- no table, row or existing function. An API without them reads as before. To
-- check: `select proname from pg_proc where proname in ('read_channel_open',
-- 'read_chapter_people');` gives two rows.
-- Rollback: drop both functions. The API falls back to its separate reads.

-- ---------------------------------------------------------------------------
-- 1. The chapter's members, their names, and what decides their access.
create or replace function public.read_chapter_people(p_chapter_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'chapter', (
      select to_jsonb(c) from chapters c where c.id = p_chapter_id
    ),
    'members', (
      select coalesce(jsonb_agg(to_jsonb(m) order by m.id), '[]'::jsonb)
      from members m
      where m.chapter_id = p_chapter_id
    ),
    'identities', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', u.id,
            'display_name', u.display_name,
            'avatar_url', u.avatar_url
          )
        ),
        '[]'::jsonb
      )
      from users u
      where u.id in (
        select m.user_id from members m where m.chapter_id = p_chapter_id
      )
    ),
    'roles', (
      select coalesce(
        jsonb_agg(to_jsonb(r) order by r.display_order), '[]'::jsonb
      )
      from roles r
      where r.chapter_id = p_chapter_id
    ),
    'tiers', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.position), '[]'::jsonb)
      from role_tiers t
      where t.chapter_id = p_chapter_id
    ),
    'groups', (
      select coalesce(jsonb_agg(to_jsonb(g) order by g.created_at), '[]'::jsonb)
      from chapter_groups g
      where g.chapter_id = p_chapter_id
    ),
    'memberships', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'chapter_id', gm.chapter_id,
            'group_id', gm.group_id,
            'user_id', gm.user_id,
            'kind', gm.kind
          )
          order by gm.group_id, gm.user_id
        ),
        '[]'::jsonb
      )
      from chapter_group_memberships gm
      where gm.chapter_id = p_chapter_id
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. The channel, its newest page, and what hangs off that page.
--
-- `messages` carries the columns `CHAT_MESSAGE_COLUMNS` names, and
-- `chat-message-columns.spec.ts` fails when the two differ. `background_lines`
-- are the messages that announced the photo behind the channel, its own or the
-- chapter's, which is shown only while its line stands.
create or replace function public.read_channel_open(
  p_auth_id uuid,
  p_chapter_id uuid,
  p_channel_id uuid,
  p_limit integer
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

  return read_chapter_people(p_chapter_id) || jsonb_build_object(
    'user_id', v_user_id,
    'channel', v_channel,
    'messages', v_messages,
    'background_lines', v_lines,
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

-- The API's service-role client is the only caller of either.
revoke all on function public.read_chapter_people(uuid)
  from public, anon, authenticated;
grant execute on function public.read_chapter_people(uuid) to service_role;

revoke all on function public.read_channel_open(uuid, uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.read_channel_open(uuid, uuid, uuid, integer)
  to service_role;
