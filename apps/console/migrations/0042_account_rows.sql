-- Health › Agents rows (#7467 step 3; #7129): each account's usage over time,
-- and the model each agent says it runs on.
--
-- account_meter_readings keeps the 5-hour and weekly percents the meter reader
-- read (src/meter.ts), one row when either moved and at least every 30 minutes
-- otherwise, for 14 days. The rows' Usage dialog draws it, so "how did the week
-- go from 20% to 98%" has an answer (Paul, 2026-12-09). account_meters still
-- holds the one reading that starting trusts.
--
-- agent_sessions.model is what a session sent with check_in ("claude-opus-5-5"):
-- the model is set on the saved task in the account's own Claude account, which
-- the console cannot read, so the agent says it. Null until it does.
-- Only a new table and a column that may be null are added, so the release
-- before still boots on this schema.
create table console.account_meter_readings (
  github_id bigint not null,
  label text not null,
  read_at timestamptz not null,
  session_percent smallint not null check (session_percent between 0 and 100),
  weekly_percent smallint not null check (weekly_percent between 0 and 100),
  primary key (github_id, label, read_at)
);
alter table console.account_meter_readings enable row level security;
revoke all on console.account_meter_readings from public;

alter table console.agent_sessions add column model text check (char_length(model) between 1 and 80);
