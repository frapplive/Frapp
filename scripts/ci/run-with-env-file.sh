#!/usr/bin/env bash
#
# Run one command with a few named secrets from an Infisical export file, and
# give it nothing else from that file.
#
#   scripts/ci/run-with-env-file.sh <env-file> <NAME,NAME,...> -- <command> [args...]
#
# For a job that holds one environment's secrets and needs a handful of
# another's for a single step: the chapter move's plan (#7334) runs in the
# `production` environment and has to dump staging first. The
# `infisical-secrets` action's `export-file` writes the other environment's
# whole store to a file and touches no job variable; this reads the named
# values out of it, masks each, DELETES the file, and runs the command with
# only those added to its environment. The rest of the store is never read,
# and no later step sees any of it.
#
# Every name asked for must be there with a value: a missing one is an error
# that lists names only, before the command runs. The file is removed whatever
# happens. It is written unmasked, so nothing here prints a line of it.
#
# Unit tests: scripts/ci/__tests__/run-with-env-file.test.mjs.

set -euo pipefail

usage() {
  echo "Usage: $0 <env-file> <NAME,NAME,...> -- <command> [args...]" >&2
  exit 2
}

FILE="${1:-}"
NAMES="${2:-}"
[ -n "$FILE" ] && [ -n "$NAMES" ] && [ "${3:-}" = "--" ] && [ $# -gt 3 ] || usage
shift 3

trap 'rm -f "$FILE"' EXIT
[ -f "$FILE" ] || { echo "Error: the secrets file is not there; the step that writes it did not run." >&2; exit 1; }

MISSING=""
IFS=',' read -ra WANTED <<< "$NAMES"
for NAME in "${WANTED[@]}"; do
  [[ "$NAME" =~ ^[A-Z][A-Z0-9_]*$ ]] || { echo "Error: '$NAME' is not a variable name." >&2; exit 2; }
  # The file is dotenv: NAME='value', one a line.
  LINE="$(grep -m1 "^$NAME=" "$FILE" || true)"
  VALUE="${LINE#"$NAME="}"
  VALUE="${VALUE#\'}"
  VALUE="${VALUE%\'}"
  if [ -z "$VALUE" ]; then
    MISSING="$MISSING $NAME"
    continue
  fi
  echo "::add-mask::$VALUE"
  export "$NAME=$VALUE"
done
if [ -n "$MISSING" ]; then
  echo "::error::The secrets file has no value for:$MISSING" >&2
  exit 1
fi

rm -f "$FILE"
"$@"
