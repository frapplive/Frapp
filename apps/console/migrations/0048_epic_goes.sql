-- An epic's go (#7017, Paul 2026-12-06): a person's yes to a plan whose work is its steps (sub-issues) is also a yes to
-- the plans its steps are later posted with, unless one of them raises a new decision. src/goes.ts records and reads it.
--
-- One go per issue at a time: a revoked go is kept as the record of who gave it and who took it back, and a later yes
-- on the same issue gives a new one. Nothing is a foreign key, as the other card and start columns are not: a restore
-- fills tables in name order (backup.ts).
create table console.epic_goes (
  id bigint generated always as identity primary key,
  issue integer not null,
  -- The card whose answer gave it, and the plan that card was about.
  card_id bigint not null,
  plan_id bigint not null,
  by_github_id bigint not null,
  by_login text not null,
  given_at timestamptz not null,
  revoked_by_login text,
  revoked_at timestamptz,
  check ((revoked_at is null) = (revoked_by_login is null))
);
create unique index epic_goes_one_open on console.epic_goes (issue) where revoked_at is null;
alter table console.epic_goes enable row level security;
revoke all on console.epic_goes from public;

-- The go a plan's card was answered on, when no person pressed it: the step's build started by itself (goes.ts `useGo`).
alter table console.agent_cards add column go_id bigint;

-- What the plan's author said of it (post_plan): `files_steps`, its work is its issue's sub-issues, so a yes to it is a
-- go; `new_decision`, on a step of an issue with a go, whether it raises a decision that go did not settle. Null when not said.
alter table console.agent_plans add column files_steps boolean;
alter table console.agent_plans add column new_decision boolean;
