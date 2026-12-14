-- console_reader may read the database's query statistics, and nothing else new (#7513).
--
-- The developer console's Speed › API page shows which queries take the most of
-- the database's time, beside the API's CPU and request count, so busy-hour
-- slowness can be told apart from a slow query. Those numbers live in
-- `pg_stat_statements`, which `console_reader` (#7764) cannot read, and should
-- not read whole: its `query` column keeps the literals of a statement it could
-- not normalize, so it can hold what a member wrote.
--
-- So the role gets two functions and EXECUTE on them alone:
--
-- - `console_reader.top_queries(n)`: the `n` statements (at most 100) that took
--   the most execution time, each with its id, the role that ran it, calls,
--   total and mean time, and its normalized text cut to 300 characters with
--   every quoted string blanked to '…'. Only reads and writes of rows
--   (select, insert, update, delete, with) are returned, never a utility
--   statement such as `alter role ... password`, whose text Postgres may keep
--   with its literal.
-- - `console_reader.statement_totals()`: the sum of every statement's time and
--   calls, the part spent in Realtime's `realtime.list_changes` polling, and
--   when the statistics were last reset. Numbers only.
--
-- Both are `security definer`, so they read the view as their owner, with a
-- fixed search_path. EXECUTE is taken from PUBLIC (a function is executable by
-- everyone unless revoked) and given to console_reader alone. They live in a
-- schema of their own, `console_reader`, so the role's rights in `public` stay
-- column grants only, as the PGlite tier for #7764 checks.
--
-- Where pg_stat_statements is not installed (PGlite, a bare local Postgres),
-- both return no rows rather than fail: the body is plpgsql, so the view is
-- looked up when the function runs, not when it is made.
--
-- Locks: a schema, two functions and grants. No table is touched.

create schema if not exists console_reader;
revoke all on schema console_reader from public;
grant usage on schema console_reader to console_reader;

create or replace function console_reader.top_queries(n integer)
returns table (queryid bigint, role_name text, query text, calls bigint, total_ms double precision, mean_ms double precision)
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if to_regclass('extensions.pg_stat_statements') is null then
    return;
  end if;
  return query
    select s.queryid, r.rolname::text,
      left(regexp_replace(regexp_replace(s.query, '''(?:[^'']|'''')*''', '''…''', 'g'), '\s+', ' ', 'g'), 300),
      s.calls, s.total_exec_time, s.mean_exec_time
    from extensions.pg_stat_statements s
    join pg_catalog.pg_roles r on r.oid = s.userid
    where s.toplevel
      and s.queryid is not null
      and s.query ~* '^\s*(select|insert|update|delete|with)\M'
    order by s.total_exec_time desc
    limit least(greatest(coalesce(n, 15), 1), 100);
end
$$;

create or replace function console_reader.statement_totals()
returns table (total_ms double precision, calls bigint, realtime_ms double precision, reset_at timestamptz)
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if to_regclass('extensions.pg_stat_statements') is null then
    return;
  end if;
  return query
    select coalesce(sum(s.total_exec_time), 0)::double precision,
      coalesce(sum(s.calls), 0)::bigint,
      coalesce(sum(s.total_exec_time) filter (where s.query ilike '%realtime.list_changes%'), 0)::double precision,
      (select i.stats_reset from extensions.pg_stat_statements_info i)
    from extensions.pg_stat_statements s
    where s.toplevel;
end
$$;

revoke all on function console_reader.top_queries(integer) from public;
revoke all on function console_reader.statement_totals() from public;
grant execute on function console_reader.top_queries(integer) to console_reader;
grant execute on function console_reader.statement_totals() to console_reader;
