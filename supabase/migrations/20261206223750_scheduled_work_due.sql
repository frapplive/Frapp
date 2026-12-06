-- One read that says which every-minute jobs have anything to do (#6061 step 5).
--
-- Each of the API's every-minute jobs used to read its own table on every
-- tick, on every replica, whether or not anything was due: about eleven calls
-- an idle minute. `ScheduledWorkProbe` now calls this once a tick and each job
-- reads its table only when its name comes back.
--
-- Each predicate is copied from the job's own read or claim, named in the
-- comment above it, so a name comes back exactly when that read would find
-- something. A predicate here that is narrower than its job's read would leave
-- that work waiting, so a change to one of those reads changes its line here
-- too: each of those reads carries a comment pointing here, and
-- scripts/pglite/tiers/scheduled-work-due.mjs runs the four claim functions
-- beside this one on every case.
--
-- Read-only and stable: it claims nothing; the jobs' own claims still decide
-- who does the work.

create or replace function public.scheduled_work_due(
  p_now timestamptz,
  p_link_title_since timestamptz,
  p_link_title_retry_before timestamptz,
  p_google_calendar_states_before timestamptz,
  p_corpus_fingerprint text
)
returns text[]
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select array_remove(array[
    -- SupabaseMemberRepository.findEndedChatTimeouts
    case when exists (
      select 1 from public.members m
       where m.chat_timeout_until is not null
         and m.chat_timeout_until <= p_now
    ) then 'chat_timeouts' end,

    -- SupabaseChatMessageLinkRepository.findTitlePending. The 3 is
    -- MAX_LINK_TITLE_ATTEMPTS, written out so the plan can use the partial
    -- index idx_chat_message_links_title_pending, whose condition holds the
    -- same 3: a parameter there leaves Postgres 17 scanning every link of the
    -- last 30 days.
    case when exists (
      select 1 from public.chat_message_links l
       where l.title is null
         and l.title_attempts < 3
         and l.removed_at is null
         and l.posted_at > p_link_title_since
         and (l.title_checked_at is null
              or l.title_checked_at < p_link_title_retry_before)
    ) then 'link_titles' end,

    -- SupabaseMeetingDateReminderRepository.findDue
    case when exists (
      select 1 from public.meeting_date_reminders r
       where r.remind_at <= p_now
    ) then 'meeting_date_reminders' end,

    -- SupabaseChatMessageReminderRepository.findDue
    case when exists (
      select 1 from public.chat_message_reminders r
       where r.fired_at is null
         and r.remind_at <= p_now
    ) then 'chat_reminders' end,

    -- SupabaseChatScheduledMessageRepository.findDue
    case when exists (
      select 1 from public.chat_scheduled_messages s
       where s.status = 'pending'
         and s.send_at <= p_now
         and (s.lease_until is null or s.lease_until < p_now)
    ) then 'chat_scheduled_messages' end,

    -- claim_google_calendar_syncs, and the sweep's reap of expired sign-ins
    -- (SupabaseGoogleCalendarRepository.deleteExpiredStates)
    case when exists (
      select 1 from public.google_calendar_connections c
       where (c.sync_lease_until is null or c.sync_lease_until <= p_now)
         and ((c.status = 'active' and c.sync_due_at <= p_now)
              or c.status = 'disconnecting')
    ) or exists (
      select 1 from public.google_calendar_oauth_states s
       where s.expires_at < p_google_calendar_states_before
    ) then 'google_calendar' end,

    -- claim_chapter_drive_syncs
    case when exists (
      select 1 from public.chapter_drive_connections c
       where (c.sync_lease_until is null or c.sync_lease_until <= p_now)
         and (c.sync_due_at <= p_now or c.status = 'disconnecting')
    ) then 'google_drive_folders' end,

    -- claim_chapter_drive_links
    case when exists (
      select 1 from public.chapter_drive_links l
       where (l.sync_lease_until is null or l.sync_lease_until <= p_now)
         and l.sync_due_at <= p_now
    ) then 'google_drive_links' end,

    -- SupabaseDiscordImportRepository.claimNextRunnable
    case when exists (
      select 1 from public.discord_imports d
       where d.status in ('ready', 'running', 'purging')
         and (d.lease_expires_at is null or d.lease_expires_at <= p_now)
    ) then 'discord_imports' end,

    -- claim_corpus_sources: pending sources, then ones indexed under another
    -- fingerprint
    case when exists (
      select 1 from public.corpus_sources s
       where s.status = 'pending'
         and s.next_attempt_at <= p_now
    ) or exists (
      select 1 from public.corpus_sources s
       where s.status <> 'pending'
         and (s.index_fingerprint < p_corpus_fingerprint
              or s.index_fingerprint > p_corpus_fingerprint
              or s.index_fingerprint is null)
         and s.next_attempt_at <= p_now
    ) then 'corpus_index' end
  ], null);
$$;

revoke execute on function public.scheduled_work_due(
  timestamptz, timestamptz, timestamptz, timestamptz, text
) from public, anon, authenticated;
