-- `ask` (#6887 step 2a, src/cards.ts and src/tools-cards.ts): a card about
-- anything that is not a plan, asked by an agent while it works, whose
-- answer is handed back to the session that asked on its next call.
--
-- carry_on: the asker said it carries on with its recommended option until
-- a person picks (only for a step that can be undone); the Inbox says so.
-- asked_from: the `session_…` id of the Claude session that asked, read from
-- the link it checked in with (session-key.ts). A console session id is new
-- on every reconnect, so the answer also finds the same Claude session
-- under its next console session by this.
-- answer_handed_at: when the session that asked was handed the answer, so
-- it is handed once.
alter table console.agent_cards add column carry_on boolean not null default false;
alter table console.agent_cards add column asked_from text;
alter table console.agent_cards add column answer_handed_at timestamptz;

-- A card with no plan can never start a build: none of its options builds.
alter table console.agent_cards add constraint agent_cards_ask_builds_nothing
  check (plan_id is not null or not jsonb_path_exists(options, '$[*] ? (@.builds == true)'));

-- Any card with no plan answered before this was never waited on by a
-- session, so it is not handed to one now.
update console.agent_cards set answer_handed_at = answered_at where plan_id is null and state = 'answered';

-- The answers still to be handed back, read on every call a session makes.
create index agent_cards_to_hand_idx on console.agent_cards (by_session) where plan_id is null and state = 'answered' and answer_handed_at is null;
create index agent_cards_to_hand_from_idx on console.agent_cards (asked_from) where plan_id is null and state = 'answered' and answer_handed_at is null and asked_from is not null;
