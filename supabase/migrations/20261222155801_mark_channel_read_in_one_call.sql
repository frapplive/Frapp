-- Mark a channel read in one call (#8695).
--
-- `POST /v1/channels/:id/read` made up to three calls after its access check,
-- one after another: the counts the stamp replaces (#6081), the read receipt,
-- and the notifications the read clears (#3788). `mark_channel_read` does all
-- three in one. `clear_chat_channel_notifications` holds the one rule for
-- which notification rows a read clears; hiding a DM and reading a message
-- thread call it too.
--
-- Promotion: before the API that calls these. It adds two functions and
-- changes no table, row or existing function, so the API already running is
-- untouched. To check: `select proname from pg_proc where proname in
-- ('mark_channel_read', 'clear_chat_channel_notifications');` gives two rows.
-- Rollback: put back an API from before this first, then drop both functions.

-- ---------------------------------------------------------------------------
-- 1. Which notifications a read clears.
--
-- The member's unread chat rows for the channel, made at or before the
-- instant read through: a row made after it is about a message not yet seen.
-- `read_at is null` keeps an earlier read's time and lets the partial index
-- `idx_notifications_unread` serve the scan.
--
-- A thread reply's push targets its channel and its thread (#3785). A channel
-- read leaves those rows; a thread read (`p_thread_root_id`) clears only them.
create or replace function public.clear_chat_channel_notifications(
  p_chapter_id uuid,
  p_user_id uuid,
  p_channel_id uuid,
  p_read_through timestamptz,
  p_thread_root_id uuid default null
)
returns void
language sql
security invoker
set search_path = public, pg_temp
as $$
  update notifications n
     set read_at = p_read_through
   where n.user_id = p_user_id
     and n.chapter_id = p_chapter_id
     and n.read_at is null
     and n.data -> 'target' ->> 'screen' = 'chat'
     and n.data -> 'target' ->> 'channelId' = p_channel_id::text
     and n.created_at <= p_read_through
     and n.data -> 'target' ->> 'threadRootId'
           is not distinct from p_thread_root_id::text;
$$;

-- ---------------------------------------------------------------------------
-- 2. The read.
--
-- It checks no access: `ChannelAccessService` has already, and a second copy
-- of that rule here would drift from it.
--
-- The receipt is the only part that may fail the call. The counts before it
-- and the clear after it are best effort, each in its own block, so an error
-- in one leaves the receipt standing and comes back as text for the API to
-- log. `others` leaves out a statement timeout (`query_canceled`), which would
-- otherwise take the receipt with it. The counts are read first, because the
-- stamp is what changes them.
create or replace function public.mark_channel_read(
  p_chapter_id uuid,
  p_user_id uuid,
  p_channel_id uuid,
  p_read_at timestamptz,
  p_with_previous boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_receipt channel_read_receipts;
  v_previous jsonb;
  v_previous_error text;
  v_clear_error text;
begin
  if p_with_previous then
    begin
      select to_jsonb(u) into v_previous
        from get_channel_unread_counts(p_chapter_id, p_user_id, p_channel_id) u;
    exception when query_canceled or others then
      v_previous_error := sqlerrm;
    end;
  end if;

  insert into channel_read_receipts (channel_id, user_id, last_read_at)
  values (p_channel_id, p_user_id, p_read_at)
  on conflict (channel_id, user_id) do update
     set last_read_at = excluded.last_read_at
  returning * into v_receipt;

  begin
    perform clear_chat_channel_notifications(
      p_chapter_id, p_user_id, p_channel_id, p_read_at
    );
  exception when query_canceled or others then
    v_clear_error := sqlerrm;
  end;

  return jsonb_build_object(
    'receipt', to_jsonb(v_receipt),
    'previous', v_previous,
    'previous_error', v_previous_error,
    'clear_error', v_clear_error
  );
end;
$$;

-- The API's service-role client is the only caller of either.
revoke all on function public.clear_chat_channel_notifications(
  uuid, uuid, uuid, timestamptz, uuid
) from public, anon, authenticated;
grant execute on function public.clear_chat_channel_notifications(
  uuid, uuid, uuid, timestamptz, uuid
) to service_role;

revoke all on function public.mark_channel_read(
  uuid, uuid, uuid, timestamptz, boolean
) from public, anon, authenticated;
grant execute on function public.mark_channel_read(
  uuid, uuid, uuid, timestamptz, boolean
) to service_role;
