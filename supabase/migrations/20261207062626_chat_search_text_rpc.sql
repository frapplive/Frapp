-- Chat search with text: one statement, the query in the request body (#3604).
--
-- `GET /v1/search` with text searched messages through PostgREST GETs:
-- `chat_messages?channel_id=in.(…)&content_search=wfts(english).<q>`, split
-- into batches of 100 channel ids because a longer `in` list overflowed the
-- request line (#3265). That left two costs:
--
-- - The query text rode the URL beside about 3.9 KB of channel ids, so a long
--   query still got a 414, which the route answered with a 500.
-- - Each batch repeated the full-text match. `idx_chat_messages_content_search`
--   is a GIN index on `content_search` alone, with no channel column, so a
--   600-channel chapter ran the same posting-list scan six times at once.
--
-- `search_chat_messages_text` is the text twin of
-- `search_chat_messages_filtered` (20261112131300, #3965): the API calls it
-- with `rpc()`, which POSTs its arguments, so neither the query nor the channel
-- list touches the URL, and the match runs once over every channel handed in.
--
-- It answers what the batched GETs answered: live, top-level messages in the
-- handed channels whose `content_search` matches `websearch_to_tsquery('english',
-- p_query)`, narrowed by the same optional sender, date bounds and traits,
-- newest first (`created_at desc, id desc`), cut at `p_limit`. The parse mode
-- and configuration must stay in step with `TEXT_SEARCH` in
-- `supabase-search.repository.ts` and the `to_tsvector('english', …)` that
-- builds `content_search` (20260823122000).
--
-- The conditions are fixed fragments chosen per call, as in the filtered
-- function, and every value is a bound parameter, so nothing the caller sends
-- becomes SQL. The statement is built per call (`execute`) so each shape is
-- planned with its own values: a static statement with `(x is null or …)`
-- catch-alls could settle on a cached generic plan that ignores the GIN or the
-- sender index. An unknown trait is refused rather than widening the answer.
--
-- Access is the caller's job, unchanged: `SearchService` passes only channel
-- ids that passed `canAccessChannel`, and this reads no other channel.
--
-- Additive: one function, no table or data change.

create or replace function public.search_chat_messages_text(
  p_channel_ids uuid[],
  p_query       text,
  p_sender_id   uuid,
  p_after       timestamptz,
  p_before      timestamptz,
  p_has         text[],
  p_limit       integer
)
returns setof public.chat_messages
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_has   text[] := coalesce(p_has, '{}');
  v_limit integer := least(greatest(coalesce(p_limit, 10), 1), 100);
  v_where text := '';
begin
  if exists (
    select 1 from unnest(v_has) h
    where h not in ('file', 'image', 'link', 'poll')
  ) then
    raise exception 'search_chat_messages_text: unknown has value'
      using errcode = '22023';
  end if;
  if coalesce(cardinality(p_channel_ids), 0) = 0
     or coalesce(btrim(p_query), '') = '' then
    return;
  end if;

  -- Only the conditions this call asked for, so each shape gets its own plan
  -- from its own statement. One static statement with `(p_sender_id is null
  -- or …)` catch-alls goes through plpgsql's plan cache, where a generic
  -- plan, built with the query and the sender unknown, may stop driving from
  -- the GIN or the sender index.
  if p_sender_id is not null then
    v_where := v_where || ' and m.sender_id = $3';
  end if;
  if p_after is not null then
    v_where := v_where || ' and m.created_at >= $4';
  end if;
  if p_before is not null then
    v_where := v_where || ' and m.created_at < $5';
  end if;
  if 'poll' = any (v_has) then
    v_where := v_where || ' and m.kind = ''poll''';
  end if;
  if 'link' = any (v_has) then
    v_where := v_where || ' and m.content ilike ''%http%://%''';
  end if;
  -- An image is an attachment whose content type says so; a file is any
  -- attachment, images included. So `image` alone says everything `file`
  -- does, and a legacy row with a null content type is a file, not an image.
  if 'image' = any (v_has) then
    v_where := v_where || ' and m.id in (select a.message_id'
      || ' from public.chat_message_attachments a'
      || ' where a.channel_id = m.channel_id and a.content_type like ''image/%'')';
  elsif 'file' = any (v_has) then
    v_where := v_where || ' and m.id in (select a.message_id'
      || ' from public.chat_message_attachments a where a.channel_id = m.channel_id)';
  end if;

  return query execute
    'select m.* from public.chat_messages m'
    || ' where m.channel_id = any ($1)'
    || '   and m.content_search @@ websearch_to_tsquery(''english'', $2)'
    || '   and m.is_deleted = false'
    || '   and m.thread_root_id is null'
    || v_where
    || ' order by m.created_at desc, m.id desc'
    || ' limit $6'
  using
    p_channel_ids,
    p_query,
    p_sender_id,
    p_after,
    p_before,
    v_limit;
end;
$$;

comment on function public.search_chat_messages_text(uuid[], text, uuid, timestamptz, timestamptz, text[], integer) is
  'Chat search with text (#3604): one full-text match over every channel id it is handed, newest first. Reads only those channels; the caller decides access. Executable by service_role only.';

revoke execute on function public.search_chat_messages_text(uuid[], text, uuid, timestamptz, timestamptz, text[], integer) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.search_chat_messages_text(uuid[], text, uuid, timestamptz, timestamptz, text[], integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.search_chat_messages_text(uuid[], text, uuid, timestamptz, timestamptz, text[], integer) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.search_chat_messages_text(uuid[], text, uuid, timestamptz, timestamptz, text[], integer) to service_role;
  end if;
end;
$$;
