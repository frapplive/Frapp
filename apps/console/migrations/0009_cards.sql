-- Decision cards (src/cards.ts): a question an agent has for a person, kept
-- by the console with two to four answers to pick from, so a person answers
-- in one press from one list instead of opening each issue's page. A plan
-- waiting for a yes is the first kind of card; a card with no plan is any
-- other question.
--
-- As in 0001: row level security on, no policy and no grant, so only the
-- console server, which connects as the owner, reads or writes a row.
create table console.agent_cards (
  id bigint generated always as identity primary key,
  issue integer not null,
  -- Who asks: the person, the name of their Claude account, and the session.
  -- A card is answered by that person or by the owner, and never by the
  -- session that asked.
  by_github_id bigint not null,
  by_login text not null,
  by_label text not null,
  by_session text,
  -- The plan the card is about, when it is about one. Checked at the end of
  -- a transaction, as 0004's build_start_id is: a backup is put back one
  -- table after another by name, and this table comes before agent_plans.
  plan_id bigint references console.agent_plans (id) on delete cascade deferrable initially deferred,
  question text not null,
  -- Two to four of {"label", "effect", "recommended", "builds"}: the words on
  -- the button, one sentence on what picking it does, the one the asker
  -- recommends, and whether picking it is the yes that starts the plan's
  -- build. The server checks the shape before a row is written.
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 4),
  -- One line on why the recommended answer is the one recommended.
  reason text not null,
  -- open: waits for an answer. answered: a person picked or typed one.
  -- withdrawn: a newer plan on the same issue replaced the one it asked about.
  state text not null default 'open' check (state in ('open', 'answered', 'withdrawn')),
  -- The answer: the place of the option picked, counted from 0, or the words
  -- typed under "Something else". Both are null for a card whose plan was
  -- built from its issue's page or by a tool, which is a yes given elsewhere.
  answer_option smallint check (answer_option between 0 and 3),
  answer_text text,
  answered_by_github_id bigint,
  answered_by_login text,
  answered_at timestamptz,
  created_at timestamptz not null default now()
);
create index agent_cards_open_idx on console.agent_cards (created_at desc) where state = 'open';
create index agent_cards_plan_idx on console.agent_cards (plan_id) where plan_id is not null;
create index agent_cards_answered_idx on console.agent_cards (answered_at desc) where state = 'answered';
alter table console.agent_cards enable row level security;
revoke all on console.agent_cards from public;

-- The plans already waiting get the card a plan posted from now on gets when
-- its author names no options (PLAN_DEFAULT in src/cards.ts holds the same
-- words): without it they would wait where they waited before, on their
-- issue's page alone.
insert into console.agent_cards (issue, by_github_id, by_login, by_label, by_session, plan_id, question, options, reason, created_at)
select
  p.issue, p.by_github_id, p.by_login, p.by_label, p.by_session, p.id,
  'Build the plan for #' || p.issue || '?',
  '[{"label": "Build it", "effect": "Starts an agent that does the work of this plan and opens a pull request.", "recommended": true, "builds": true},
    {"label": "Hold", "effect": "Starts nothing. The plan stays waiting on its issue.", "recommended": false, "builds": false}]'::jsonb,
  'The plan''s author named no other choice.',
  p.posted_at
from console.agent_plans p
where p.state = 'waiting';
