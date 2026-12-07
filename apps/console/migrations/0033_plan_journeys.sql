-- A plan's journey (#7178, src/journeys.ts): one row per plan, followed from
-- its post to its merge, or to the reason it stopped. Worked out again from
-- the plans, starts, start queue, cards, sessions and the copy of GitHub
-- whenever one of them changes, so nothing here is written by hand. The
-- funnel (step 11 of #7174) and the JSON reads (step 3) read this instead of
-- matching starts to pull requests themselves.
--
-- As in 0001: row level security on, no policy and no grant, so only the
-- console server, which connects as the owner, reads or writes a row.
create table console.plan_journeys (
  -- Checked at the end of a transaction, as 0004's build_start_id is: a
  -- backup is put back one table after another by name, and this table
  -- comes after agent_plans but a restore may fill it first.
  plan_id bigint primary key references console.agent_plans (id) on delete cascade deferrable initially deferred,
  issue integer not null,
  -- Where it stands now, or the furthest it got once it has an end
  -- (facts.ts JOURNEY_STAGES).
  stage text not null check (stage in ('waiting_for_yes', 'in_line', 'building', 'pull_open', 'merged')),
  -- Why it stopped short of a merge (facts.ts JOURNEY_ENDS); null while it goes on, or once merged.
  end_reason text check (end_reason is null or end_reason in ('held', 'refused', 'never_picked_up', 'ended_without_pull', 'replaced')),
  -- The yes: when, and the login of who gave it.
  approved_at timestamptz,
  approved_by text,
  -- Every build start on the plan, oldest first, whatever account it ran in:
  -- [{"start", "account", "login", "at", "outcome", "reason"}].
  builds jsonb not null default '[]'::jsonb check (jsonb_typeof(builds) = 'array'),
  -- Its pull requests, oldest first: [{"number", "state", "opened", "merged", "how"}],
  -- how is fixes, part_of or branch.
  pulls jsonb not null default '[]'::jsonb check (jsonb_typeof(pulls) = 'array'),
  opened_at timestamptz,
  merged_at timestamptz,
  -- The plan on the same issue before this one, and the one after it.
  follows bigint,
  superseded_by bigint,
  worked_out_at timestamptz not null default now()
);
create index plan_journeys_issue_idx on console.plan_journeys (issue);
create index plan_journeys_stage_idx on console.plan_journeys (stage, end_reason);
alter table console.plan_journeys enable row level security;
revoke all on console.plan_journeys from public;
