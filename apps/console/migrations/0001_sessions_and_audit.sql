-- The console's own tables live in a schema of their own, apart from
-- anything Supabase exposes by default. Row level security is on for every
-- table with no policy at all, so nothing but the console server (which
-- connects as the tables' owner) can read or write a row, through the
-- console or straight from the Supabase project's API.
create schema if not exists console;
revoke all on schema console from public;

create table console.sessions (
  -- sha256 of the cookie's value: a copy of this table signs nobody in.
  id_hash bytea primary key,
  github_id bigint not null,
  github_login text not null,
  csrf_token text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_expires_at_idx on console.sessions (expires_at);
alter table console.sessions enable row level security;
revoke all on console.sessions from public;

create table console.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_github_id bigint,
  actor_login text,
  action text not null,
  detail jsonb not null default '{}'::jsonb
);
create index audit_log_at_idx on console.audit_log (at desc);
alter table console.audit_log enable row level security;
revoke all on console.audit_log from public;
