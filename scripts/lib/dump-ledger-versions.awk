# The migration versions a `db-backup.sh` data file was dumped under: the
# first column of its COPY block for supabase_migrations.schema_migrations,
# one version a line. Reads nothing else in the file.
#
#   awk -f scripts/lib/dump-ledger-versions.awk data.sql | sort -u
#
# One home, two readers: `db-restore.sh --data-only` refuses a target whose
# applied migrations differ from these, and `ci/prune-migrations-to-dump.sh`
# gives a rehearsal stack exactly these.
/^COPY "supabase_migrations"\."schema_migrations"/ { grab = 1; next }
grab && /^\\\.$/ { grab = 0 }
grab { print $1 }
