#!/usr/bin/env bash
#
# The chapter move's one step with staging's secrets (#7334): dump staging to
# the runner, and keep the offsite destination for the steps after it.
#
#   scripts/ci/chapter-move-stage.sh <dump-dir|-> <destination-file>
#
# `-` takes no dump: the `files` retry, which never loads.
#
# Run through scripts/ci/run-with-env-file.sh, which hands it staging's
# SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN and SUPABASE_DB_PASSWORD for the
# dump, and the four BACKUP_S3_* names. Those four live only in Infisical
# `staging` (db-backup.yml's header says why), and the move's later steps need
# them twice with production's secrets in the job: the backup of production
# before the load, and the copy of the files from staging's offsite mirror. So
# they are written to <destination-file> (mode 600, `NAME=value` lines a shell
# can source), as Deploy production's pre-migration backup keeps them
# (_deploy.yml, #7639). The rest of staging's store never leaves the wrapper.
#
# Unit tests: scripts/ci/__tests__/chapter-move-stage.test.mjs, with a
# stand-in dump script (DUMP_STAGING).

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DUMP_DIR="${1:-}"
DESTINATION="${2:-}"
if [ -z "$DUMP_DIR" ] || [ -z "$DESTINATION" ] || [ $# -ne 2 ]; then
  echo "Usage: chapter-move-stage.sh <dump-dir|-> <destination-file>" >&2
  exit 2
fi

missing=""
for name in BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY; do
  [ -n "${!name:-}" ] || missing="$missing $name"
done
if [ -n "$missing" ]; then
  echo "::error::Not set:$missing. They come from Infisical \`staging\`." >&2
  exit 1
fi

if [ "$DUMP_DIR" != "-" ]; then
  bash "${DUMP_STAGING:-$HERE/dump-staging-to-runner.sh}" "$DUMP_DIR"
fi

( umask 077
  for name in BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY; do
    printf '%s=%q\n' "$name" "${!name}"
  done > "$DESTINATION" )
echo "Kept the offsite destination for the backup and the files."
