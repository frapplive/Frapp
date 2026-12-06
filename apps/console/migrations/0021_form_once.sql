-- One-time values that make a person's form safe to receive twice (#7027, src/once.ts).
--
-- Two taps can both leave a phone before the page's script runs, and a slow
-- page can be reloaded, so the same form post can reach the console twice.
-- Every form the console draws carries a hidden `once` value, made fresh
-- each time the form is drawn. The first post with a value holds a
-- 'pending' row while it runs and leaves where it sent the person as
-- 'done'; a second post with the same value is sent there too, and nothing
-- runs twice. A post that was refused (anything but a redirect or a created
-- answer) takes its row away, so the person can really send it again.
-- Rows are swept ten minutes after they were made.
create table console.form_once (
  github_id bigint not null,
  value text not null check (value ~ '^[A-Za-z0-9_-]{16,64}$'),
  state text not null check (state in ('pending', 'done')),
  -- Where the first post sent the person: a path on the console, never a full address.
  location text check (location is null or location ~ '^/'),
  created_at timestamptz not null,
  primary key (github_id, value)
);
create index form_once_created_idx on console.form_once (created_at);
alter table console.form_once enable row level security;
revoke all on console.form_once from public;
