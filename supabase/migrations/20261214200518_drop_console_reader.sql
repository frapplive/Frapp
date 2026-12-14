-- Removes the developer console's read role from the app database (#7943).
--
-- Paul, 2026-12-14: no console login reads the app's databases. `console_reader`
-- (20261212003802, #7764) read ids, times and codes for the console's
-- `staging_query` tool, and two statistics functions (20261213234541, #7513)
-- for Speed's database panel. Neither was ever connected on production, and
-- staging's login is taken away by hand the same day. This drops its schema,
-- every grant it holds and the role itself, so nothing is left to log in as.
--
-- Locks: a schema, two functions, grants and a role. No table is rewritten and
-- no row written; REVOKE takes no lock that blocks reads or writes.

drop schema if exists console_reader cascade;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'console_reader') then
    -- Revokes every privilege granted to the role (its column grants and
    -- schema usage) and drops anything it owns, which is nothing.
    execute 'drop owned by console_reader';
    execute 'drop role console_reader';
  end if;
end
$$;
