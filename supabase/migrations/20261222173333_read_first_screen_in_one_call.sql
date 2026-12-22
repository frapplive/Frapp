-- Read what a first screen needs in one call (#8721).
--
-- `GET /v1/bootstrap` asked for these rows in up to 28 calls and three turns.
-- `read_first_screen` answers the parts it is asked for in one, so the API can
-- ask while its session check is still running.
--
-- It fetches rows and decides nothing, as `read_channel_open` does (#8716).
-- Who may see a channel, a file or a notification stays in the API, which
-- discards the answer when the caller is refused. A caller with no membership
-- in the chapter gets null, so nothing is read for them here.
--
-- Promotion: before the API that calls it, and after
-- `20261222165646_read_channel_open_in_one_call.sql`, whose
-- `read_chapter_people` it calls. It adds one function and changes no table,
-- row or existing function. An API without it reads as before. To check:
-- `select 1 from pg_proc where proname = 'read_first_screen';` gives one row.
-- Rollback: drop the function. The API falls back to its separate reads.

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
          jsonb_agg(to_jsonb(c) order by c.created_at, c.id), '[]'::jsonb
        )
        from chat_channels c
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

-- The API's service-role client is the only caller.
revoke all on function
  public.read_first_screen(uuid, uuid, text[], integer, integer)
  from public, anon, authenticated;
grant execute on function
  public.read_first_screen(uuid, uuid, text[], integer, integer)
  to service_role;
