-- console_reader may read the team's Dev Discussion channel and the big-table scan counts, and nothing else new (#7943).
--
-- The daily Beta Watch routine (.claude/skills/beta-watch/SKILL.md) reads the
-- team's own Development channel, and the database's slow statements and
-- big-table scans. It did that through a Supabase connector with full access to
-- both projects. Since 2026-12-14 agents ask through the developer console
-- instead (Paul: the console is the agents' knowledge manager), so the console
-- needs these reads, and `console_reader` reads no text by design (#7764).
--
-- So the role gets two more functions and EXECUTE on them alone, beside the two
-- statistics functions of 20261213234541:
--
-- - `console_reader.dev_channel_messages(since)`: the messages posted or edited
--   after `since` in ONE channel of ONE chapter, both fixed here: the team's
--   own Dev Discussion channel in the team's chapter, on staging (Paul's
--   permission covers that channel alone, #4005, moved to staging in #5193).
--   Only messages whose sender is a member of that chapter, never a deleted
--   one, at most 300, oldest first; the author's first name only (the part of
--   the display name before its first space), never an email or a user id.
--   On a database without that channel (production, a local stack) it returns
--   no rows. No argument can point it at another channel or chapter.
-- - `console_reader.table_scans()`: public tables over 5,000 live rows that
--   were read whole at least once: the table's name, live rows, sequential
--   scans, rows those scans read, and index scans. Numbers and table names only.
--
-- Both are `security definer` with a fixed search_path, EXECUTE taken from
-- PUBLIC and given to console_reader alone, in the `console_reader` schema.
--
-- Locks: two functions and grants. No table is touched.

create or replace function console_reader.dev_channel_messages(since timestamptz)
returns table (
  id uuid,
  created_at timestamptz,
  edited_at timestamptz,
  author text,
  reply_to_id uuid,
  thread_root_id uuid,
  content text,
  attachments bigint
)
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select m.id, m.created_at, m.edited_at,
    split_part(btrim(coalesce(u.display_name, '')), ' ', 1),
    m.reply_to_id, m.thread_root_id,
    left(m.content, 4000),
    (select count(*) from public.chat_message_attachments a where a.message_id = m.id)
  from public.chat_messages m
  join public.users u on u.id = m.sender_id
  where m.channel_id = '19656f4e-b76c-49d8-a3be-c84c41489b0c'
    and m.is_deleted is not true
    and (m.created_at > since or m.edited_at > since)
    and exists (
      select 1 from public.members mb
      where mb.user_id = u.id and mb.chapter_id = 'dea81f09-3755-4870-8a9b-558762105106'
    )
  order by m.created_at
  limit 300
$$;

create or replace function console_reader.table_scans()
returns table (relname text, n_live_tup bigint, seq_scan bigint, seq_tup_read bigint, idx_scan bigint)
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select t.relname::text, t.n_live_tup, t.seq_scan, t.seq_tup_read, t.idx_scan
  from pg_catalog.pg_stat_user_tables t
  where t.schemaname = 'public' and t.n_live_tup > 5000 and t.seq_scan > 0
  order by t.seq_tup_read desc
  limit 10
$$;

revoke all on function console_reader.dev_channel_messages(timestamptz) from public;
revoke all on function console_reader.table_scans() from public;
grant execute on function console_reader.dev_channel_messages(timestamptz) to console_reader;
grant execute on function console_reader.table_scans() to console_reader;
