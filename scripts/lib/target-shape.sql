-- What a database can take a data dump into: every column of every ordinary
-- or partitioned table as `column schema.table.column`, and every sequence as
-- `sequence schema.name`, one a line.
--
--   psql "$DB_URL" -tA -f scripts/lib/target-shape.sql
--
-- From the catalog and not information_schema, which shows a role only what
-- it holds a privilege on: a table missing from this list has to mean the
-- table is missing.
--
-- Read by scripts/lib/dump-fit.mjs (`readTarget`), for `db-restore.sh
-- --data-only` and `chapter-move-run.mjs plan`.
SELECT format('column %s.%s.%s', n.nspname, c.relname, a.attname)
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind IN ('r', 'p')
   AND a.attnum > 0
   AND NOT a.attisdropped
   AND n.nspname NOT IN ('pg_catalog', 'information_schema')
   AND n.nspname NOT LIKE 'pg\_%'
UNION ALL
SELECT format('sequence %s.%s', n.nspname, c.relname)
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind = 'S'
   AND n.nspname NOT IN ('pg_catalog', 'information_schema')
   AND n.nspname NOT LIKE 'pg\_%'
 ORDER BY 1;
