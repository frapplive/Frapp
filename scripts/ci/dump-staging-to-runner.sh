#!/usr/bin/env bash
#
# A fresh dump of staging on the runner, for the two jobs that need staging's
# data as it is now and must not put it anywhere else: the Move rehearsal and
# the Chapter move (#7334).
#
#   scripts/ci/dump-staging-to-runner.sh <out-dir>
#
# Leaves, under <out-dir>:
#   staging/       a `db-backup.sh` directory (roles, schema, data, manifest)
#   auth-version   the version of staging's auth service, or an empty file when
#                  `supabase link` wrote none. No repo migration owns `auth`'s
#                  tables, so this is what says which ones the dump came from.
#
# It reads staging the way the nightly backup does (`db-backup.sh --linked`),
# uploads nothing, and leaves the checkout unlinked, so a later step can link
# another project without inheriting this one's state. The caller removes
# <out-dir> when it is done: this repository is public and the dump is a real
# chapter's, so it is never an artifact.
#
# Expects staging's SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN and
# SUPABASE_DB_PASSWORD in the environment, and `supabase` on PATH (the `supabase-cli` action). Prints names and counts,
# never a row: pg_dump's own output is held back unless the dump fails, and
# then shown without the lines where Postgres quotes a row.
#
# Unit tests (scripts/ci/__tests__/dump-staging-to-runner.test.mjs) stub
# `supabase` and name a stand-in db-backup.sh and checkout through DB_BACKUP_SH
# and LINK_ROOT; nothing else sets either.

set -euo pipefail

OUT_DIR="${1:-}"
[ -n "$OUT_DIR" ] || { echo "Usage: $0 <out-dir>" >&2; exit 2; }
# Made absolute here: the link below runs from the checkout's root, and a
# relative <out-dir> would otherwise put a real chapter's dump inside it.
mkdir -p "$OUT_DIR"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"

# The assertion the nightly backup makes before it links: the project the
# injected ref names is the one .github/environments.json calls staging.
bash "$HERE/db-offsite-backup.sh" ref staging

cd "${LINK_ROOT:-$ROOT}"
supabase link --project-ref "$SUPABASE_PROJECT_REF"

# pg_dump's warnings name tables, never rows; they are kept out of the log
# anyway unless the dump fails.
LOG="$(mktemp)"
trap 'rm -f "$LOG"' EXIT
if ! bash "${DB_BACKUP_SH:-$ROOT/scripts/db-backup.sh}" --linked --out-dir "$OUT_DIR" --label staging > "$LOG" 2>&1; then
  grep -vE '^(DETAIL|CONTEXT):' "$LOG" >&2 || true
  exit 1
fi

# `link` wrote the auth service's version beside the project ref, and `unlink`
# removes both.
if [ -s supabase/.temp/gotrue-version ]; then
  cat supabase/.temp/gotrue-version > "$OUT_DIR/auth-version"
  echo "Staging's auth service version: $(cat "$OUT_DIR/auth-version")"
else
  : > "$OUT_DIR/auth-version"
  echo "Linking to staging wrote no auth service version."
fi
supabase unlink
echo "Dumped staging to the runner."
