-- Ask History: a member's chats with Frapp, kept so they can come back to
-- them on any device (#7363, #7364; Paul's picks on #4704, 2026-11-22;
-- spec/behavior/ai.md § One conversation and § Stored AI text).
--
-- 1. `ai_ask_conversations`: one row per chat. Its name is ciphertext
--    (`sealed_title`), named from the chat's first question. A chat is kept
--    90 days after it was last opened (`last_opened_at`); the API's hourly
--    sweep deletes it then, and the API never serves one past that, swept or
--    not. Every foreign key cascades: a chat goes with its chapter, with the
--    member's membership (they left the chapter, or deleted their account,
--    which removes their memberships in `anonymize_user`) and with the user.
-- 2. `ai_ask_conversation_turns`: one question and what Frapp answered,
--    sealed together in `sealed` (`v1.<key id>.<nonce>.<tag>.<ciphertext>`,
--    AES-256-GCM, sealed by the API with a context bound to the member). The
--    database never sees the words. `chat_author_ids` names the members whose
--    channel messages the model was given for that answer, cited or not, so
--    the API can take an answer out when one of them stops sharing with AI
--    (ai.md § Chat as a source). A turn goes with its chat.
--
-- Both tables have RLS on and no policies: the API reads and writes them
-- with the service role, and only for the member who owns the chat. Writes
-- no row.
--
-- Locks. The foreign keys add triggers to `chapters`, `users` and `members`,
-- taking a SHARE ROW EXCLUSIVE lock on each until commit. The tables are new
-- and empty, so that is milliseconds.

-- 1. ------------------------------------------------------------------------

create table if not exists public.ai_ask_conversations (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references chapters(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  -- The chat's name. Ciphertext only.
  sealed_title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_opened_at timestamptz not null default now(),
  constraint ai_ask_conversations_title_is_envelope
    check (sealed_title like 'v1.%'),
  constraint ai_ask_conversations_title_size
    check (char_length(sealed_title) <= 4000)
);

-- The member's list in one chapter, newest opened first.
create index if not exists ai_ask_conversations_owner_recent
  on public.ai_ask_conversations (user_id, chapter_id, last_opened_at desc);
-- The 90-day sweep.
create index if not exists ai_ask_conversations_last_opened
  on public.ai_ask_conversations (last_opened_at);
create index if not exists ai_ask_conversations_member
  on public.ai_ask_conversations (member_id);
create index if not exists ai_ask_conversations_chapter
  on public.ai_ask_conversations (chapter_id);

alter table public.ai_ask_conversations enable row level security;

comment on table public.ai_ask_conversations is
  'Ask History: a member''s kept chats with Frapp, named in ciphertext, 90 days after last opened. API writes; only the owner reads, through the API. See 20261208180921_ask_conversations.sql.';

-- 2. ------------------------------------------------------------------------

create table if not exists public.ai_ask_conversation_turns (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null
    references ai_ask_conversations(id) on delete cascade,
  -- The chat's, copied so the hourly consent sweep reads turns by chapter.
  chapter_id uuid not null references chapters(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  -- The turn's place in its chat, from 0.
  position integer not null,
  -- The question, the answer as shown, its source chips and cards.
  -- Ciphertext only.
  sealed text not null,
  -- Whose channel messages the model was given for this answer.
  chat_author_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint ai_ask_conversation_turns_position_ok check (position >= 0),
  constraint ai_ask_conversation_turns_one_per_position
    unique (conversation_id, position),
  constraint ai_ask_conversation_turns_sealed_is_envelope
    check (sealed like 'v1.%'),
  constraint ai_ask_conversation_turns_sealed_size
    check (char_length(sealed) <= 2000000)
);

create index if not exists ai_ask_conversation_turns_user
  on public.ai_ask_conversation_turns (user_id);
create index if not exists ai_ask_conversation_turns_chapter
  on public.ai_ask_conversation_turns (chapter_id);
-- A member who stops sharing chat with AI: every turn that read them.
create index if not exists ai_ask_conversation_turns_chat_authors
  on public.ai_ask_conversation_turns using gin (chat_author_ids);

alter table public.ai_ask_conversation_turns enable row level security;

comment on table public.ai_ask_conversation_turns is
  'Ask History: one sealed question and answer of a kept chat, and whose channel messages it read. API writes; only the owner reads, through the API. See 20261208180921_ask_conversations.sql.';
