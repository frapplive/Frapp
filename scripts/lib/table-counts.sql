-- Rows per ordinary table in the named schemas, exactly counted, one
-- `schema.table=count` a line.
--
--   psql "$DB_URL" -tA -v schemas=public,auth -f scripts/lib/table-counts.sql
--
-- query_to_xml runs one count per table inside a single statement, so the
-- whole picture is one snapshot and not a round trip per table. Ordinary
-- tables only: a partitioned parent has no rows of its own, and none exists
-- in these schemas today.
--
-- One home, two readers: `db-restore-rehearsal.sh` compares a restore against
-- its baseline with it, and `chapter-move-run.mjs` compares a move against the
-- dump. Run with `-f`: psql fills `:'schemas'` in a file, never in `-c`.
SELECT format('%s.%s=%s', n.nspname, c.relname,
         (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text)
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind = 'r'
   AND n.nspname = ANY (string_to_array(:'schemas', ','))
 ORDER BY 1;
