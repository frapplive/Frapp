-- The read tools' switches (#7762): the console's agent tools that read Sentry, PostHog and the console's own records
-- (src/tools-reads.ts) are on for every connected account, and the owner can switch one family of them off for one
-- person on Settings › Read tools. A row is a family switched off; switching it on again deletes the row.
--
-- Keyed by the person (their GitHub id), not a connection: every Claude account a person connects acts for them.
-- Not a foreign key anywhere: a restore fills tables in name order.
create table console.tool_switches (
  github_id bigint not null,
  family text not null check (family in ('sentry', 'analytics', 'records')),
  off_by_login text not null,
  off_at timestamptz not null,
  primary key (github_id, family)
);
alter table console.tool_switches enable row level security;
revoke all on console.tool_switches from public;
