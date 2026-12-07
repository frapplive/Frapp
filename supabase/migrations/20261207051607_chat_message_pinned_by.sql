-- Who pinned a message (#6449).
--
-- spec/behavior/chat/README.md § Messages ("Pinned messages") owns the rule. A pin has
-- stored only when (`pinned_at`), so the new look's pinned list could not
-- name the pinner. Additive only:
--
-- `chat_messages.pinned_by` (uuid, nullable, FK to `users (id)`, on delete
-- set null): the member who pinned it. The API sets it with `is_pinned` and
-- `pinned_at`, and clears it on unpin. A pin made before this keeps null, and
-- the screens draw those as they do today. Account deletion tombstones the
-- `users` row in place (`anonymize_user`), so the `set null` covers only a
-- hard delete, which no product path does.
--
-- `chat_messages` has a SELECT policy for members and no write policy (every
-- write is the API, service role), so no client can set a pinner directly.
--
-- One transaction, as every migration file is applied, so the ACCESS
-- EXCLUSIVE lock the ALTER takes on `chat_messages` is held until commit:
-- chat reads and writes wait for the whole file. The column is nullable with
-- no default, so adding it rewrites nothing; the foreign key's validation is
-- one scan that only reads, since every existing row is null. Adding the
-- key also takes a SHARE ROW EXCLUSIVE lock on `users` for that scan, which
-- holds writes to it (a profile save, a sign-up) and not reads. Promote it
-- outside the chapters' busy evening hours, as `20261111170000` was.
alter table public.chat_messages
  drop constraint if exists chat_messages_pinned_by_fk;

alter table public.chat_messages
  add column if not exists pinned_by uuid,
  add constraint chat_messages_pinned_by_fk
    foreign key (pinned_by) references public.users (id)
    on delete set null;

-- `activity_card_reads` (`20261128174419`) serves Activity's poll, sign-up
-- and form cards with the columns a chat message read serves
-- (`CHAT_MESSAGE_COLUMNS` in supabase-chat-message.repository.ts), copied by
-- hand, and `activity-card-reads.integration-spec.ts` holds the two equal.
-- Re-created here with `pinned_by`, and with `link_preview`, which #4806
-- added to the reads and not to this list. Nothing else in it changes; a
-- `create or replace` keeps its grants (the service role only).
create or replace function public.activity_card_reads(
  p_chapter_id uuid,
  p_user_id    uuid,
  p_limit      integer,
  p_polls      boolean,
  p_cards      boolean
)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  -- Not materialized: inlined into each scan below, so each one walks its
  -- kind's partial index newest first and stops at `p_limit`, as the
  -- separate reads did, instead of reading every message in the chapter.
  with chapter_cards as not materialized (
    select m.id, m.channel_id, m.sender_id, m.author_name,
           m.author_avatar_path, m.author_external_id, m.content, m.type,
           m.kind, m.payload, m.client_message_id, m.reply_to_id, m.metadata,
           m.mentions, m.thread_root_id, m.thread_reply_count,
           m.thread_last_reply_at, m.thread_recent_sender_ids,
           m.thread_last_reply, m.forwarded_from, m.link_preview, m.is_pinned,
           m.pinned_at, m.pinned_by, m.flag, m.flagged_by, m.flagged_at,
           m.edited_at, m.is_deleted, m.created_at
      from chat_messages m
      join chat_channels c on c.id = m.channel_id
     where c.chapter_id = p_chapter_id
       and m.is_deleted = false
  ),
  polls as (
    select * from chapter_cards
     where p_polls and kind = 'poll'
     order by created_at desc, id desc
     limit p_limit
  ),
  own_polls as (
    select * from chapter_cards
     where p_polls and kind = 'poll' and sender_id = p_user_id
     order by created_at desc, id desc
     limit p_limit
  ),
  signups as (
    select * from chapter_cards
     where p_cards and kind = 'signup'
     order by created_at desc, id desc
     limit p_limit
  ),
  forms as (
    select * from chapter_cards
     where p_cards and kind = 'form'
     order by created_at desc, id desc
     limit p_limit
  ),
  votes as (
    select a.message_id, a.payload, a.created_at
      from chat_message_actions a
     where a.user_id = p_user_id
       and a.action_type = 'vote'
       and a.message_id in (select id from polls union select id from own_polls)
  ),
  signup_claims as (
    select a.id, a.message_id, a.user_id, a.payload, a.created_at
      from chat_message_actions a
     where a.action_type = 'signup'
       and a.message_id in (
             select id from signups where sender_id is distinct from p_user_id)
  ),
  form_answers as (
    select r.message_id, r.created_at
      from chat_form_responses r
     where r.user_id = p_user_id
       and r.message_id in (select id from forms)
  )
  select jsonb_build_object(
    'polls', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from polls r),
      '[]'::jsonb),
    'own_polls', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from own_polls r),
      '[]'::jsonb),
    'signups', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from signups r),
      '[]'::jsonb),
    'forms', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from forms r),
      '[]'::jsonb),
    'votes', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.message_id) from votes r),
      '[]'::jsonb),
    'signup_claims', coalesce(
      (select jsonb_agg(
                jsonb_build_object(
                  'message_id', r.message_id,
                  'user_id', r.user_id,
                  'payload', r.payload,
                  'created_at', r.created_at)
                order by r.id)
         from signup_claims r),
      '[]'::jsonb),
    'form_answers', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.message_id) from form_answers r),
      '[]'::jsonb)
  );
$$;
