-- What an agent could not reach (#6884, src/gaps.ts): a connector, a
-- permission, a network host, a tool, a secret or a repository it needed
-- and did not have. One row per account and thing, however many sessions
-- report it, so a person sees one flag with a count and the newest time.
--
-- An account is a person's connection by its name (github_id and label), as
-- in agent_starts: a connection that is approved again keeps its name.
--
-- Who it waits on, and who may mark it granted, is src/gaps.ts `waitsOn`:
-- the account's person for a connector, a host or a tool, the owner for a
-- secret, a repository or a permission.
--
-- As in 0001: row level security on, no policy and no grant, so only the
-- console server, which connects as the owner, reads or writes a row.
create table console.access_gaps (
  id bigint generated always as identity primary key,
  github_id bigint not null,
  github_login text not null,
  label text not null,
  kind text not null check (kind in ('connector', 'permission', 'host', 'tool', 'secret', 'repository')),
  -- The short name the agent gave ("Sentry", "api.example.com"), newest
  -- spelling; what_key is it lowercased with its spaces folded, so "Sentry"
  -- and "sentry " are the same gap.
  what text not null check (char_length(what) between 1 and 80),
  what_key text not null,
  -- The newest report's reason, issue and whether it could go on without it.
  needed_for text not null check (char_length(needed_for) <= 200),
  issue integer,
  could_go_on boolean not null,
  reports integer not null default 1 check (reports >= 1),
  first_at timestamptz not null,
  last_at timestamptz not null,
  -- Null while open. person: someone pressed "Granted". seen: a later
  -- session of the account listed the connector in its check-in.
  cleared_at timestamptz,
  cleared_by text check (cleared_by in ('person', 'seen')),
  cleared_by_login text,
  unique (github_id, label, kind, what_key)
);
create index access_gaps_open_idx on console.access_gaps (last_at desc) where cleared_at is null;
alter table console.access_gaps enable row level security;
revoke all on console.access_gaps from public;

-- What each account can reach: the connector names its newest session sent
-- with check_in, names only. Shown on the account's row. An issue's page
-- reads it to warn before a start; start_agent answers the same warnings
-- after one. Neither refuses.
create table console.account_reach (
  github_id bigint not null,
  label text not null,
  connectors jsonb not null check (jsonb_typeof(connectors) = 'array'),
  sent_at timestamptz not null,
  primary key (github_id, label)
);
alter table console.account_reach enable row level security;
revoke all on console.account_reach from public;
