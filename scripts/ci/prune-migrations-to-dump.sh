#!/usr/bin/env bash
#
# Leave in supabase/migrations/ exactly the migrations a dump was taken under,
# so the disposable stack the Move rehearsal starts has the dump's schema.
#
#   scripts/ci/prune-migrations-to-dump.sh <backup-dir>
#
# `db-restore.sh --data-only` loads rows only into the schema they were dumped
# from, and refuses when the target's applied migrations differ from the
# dump's. On move day production is deployed to staging's commit first, so the
# two match. In a rehearsal the checkout can be a merge ahead of what staging
# has applied, and this removes those newer files from the runner's checkout.
#
# A version in the dump that no file here has is an error, not something to
# skip: the stack could not be given that migration's schema at all.
#
# It DELETES tracked files, so it runs only on an Actions runner, whose
# checkout is thrown away. Nothing here reads a row: only the ledger's
# version column.
set -euo pipefail

BACKUP_DIR="${1:-}"
[ -n "$BACKUP_DIR" ] && [ -f "$BACKUP_DIR/data.sql.gz" ] || {
  echo "Usage: $0 <backup-dir> (a db-backup.sh directory holding data.sql.gz)" >&2
  exit 2
}
if [ "${GITHUB_ACTIONS:-}" != "true" ]; then
  echo "Error: this deletes migration files from the working tree, so it runs only on an Actions runner." >&2
  exit 2
fi

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MIGRATIONS="${MIGRATIONS_DIR:-$ROOT/supabase/migrations}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# The same read db-restore.sh makes of the dump's ledger.
gunzip -c "$BACKUP_DIR/data.sql.gz" \
  | awk '/^COPY "supabase_migrations"\."schema_migrations"/{grab=1; next} grab && /^\\\.$/{grab=0} grab{print $1}' \
  | sort -u > "$WORK/dump-versions.txt"
[ -s "$WORK/dump-versions.txt" ] || {
  echo "Error: the dump carries no supabase_migrations.schema_migrations rows, so there is nothing to match the stack to." >&2
  exit 1
}

removed=0
: > "$WORK/repo-versions.txt"
for file in "$MIGRATIONS"/*.sql; do
  name="$(basename "$file")"
  version="${name%%_*}"
  if grep -qx "$version" "$WORK/dump-versions.txt"; then
    echo "$version" >> "$WORK/repo-versions.txt"
  else
    echo "    newer than the dump, left out of the stack: $name"
    rm "$file"
    removed=$((removed + 1))
  fi
done

missing="$(sort -u "$WORK/repo-versions.txt" | comm -23 "$WORK/dump-versions.txt" - | tr '\n' ' ')"
if [ -n "${missing// /}" ]; then
  echo "Error: the dump was taken under migrations this checkout does not have: $missing" >&2
  echo "The stack cannot be given their schema. Rehearse from a checkout that has them." >&2
  exit 1
fi
echo "The stack will have the dump's $(wc -l < "$WORK/dump-versions.txt" | tr -d ' ') migrations ($removed newer left out)."
