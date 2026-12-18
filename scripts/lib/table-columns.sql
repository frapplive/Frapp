-- Every column of every ordinary or partitioned table, one
-- `schema.table.column` a line.
--
--   psql "$DB_URL" -tA -f scripts/lib/table-columns.sql
--
-- From the catalog and not information_schema, which shows a role only the
-- tables it holds a privilege on: a table missing from this list has to mean
-- the table is missing.
--
-- Readers: `db-restore.sh --data-only` and `chapter-move-run.mjs plan`, both
-- through scripts/lib/dump-fit.mjs.
SELECT format('%s.%s.%s', n.nspname, c.relname, a.attname)
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind IN ('r', 'p')
   AND a.attnum > 0
   AND NOT a.attisdropped
   AND n.nspname NOT IN ('pg_catalog', 'information_schema')
   AND n.nspname NOT LIKE 'pg\_%'
 ORDER BY 1;
