-- When a Claude account last hit its usage limit, and until when (#6878,
-- src/usage.ts). The console cannot see inside a Claude account, so this
-- holds only what it is told: an agent that checks in with the state
-- "limit_hit" (and the reset time, when it was shown one), or a person who
-- marks their own account "at its limit" from Starting agents. One row per
-- account, the same key starting uses (src/starts.ts `accounts`): a newer
-- report replaces the older one. `until` is null when nobody said when the
-- limit lifts; a person clearing the mark sets it to the moment they did, so
-- the row still says when the limit was last hit. While `until` is ahead,
-- the console starts no agent in that account.
create table console.account_limits (
  github_id bigint not null,
  label text not null,
  hit_at timestamptz not null,
  until timestamptz,
  -- Who said so: the person's login, or the connection's name for an agent.
  set_by_login text not null,
  by_agent boolean not null default false,
  primary key (github_id, label)
);
alter table console.account_limits enable row level security;
revoke all on console.account_limits from public;
