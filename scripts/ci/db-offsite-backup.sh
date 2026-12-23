#!/usr/bin/env bash
#
# One offsite database backup: refuse an unconfigured destination or a project
# ref that isn't the environment's, dump with scripts/db-backup.sh, copy the
# dump to `<bucket>/<environment>/<label>/`, and read it back.
#
# Two callers, one sequence:
#   - .github/actions/db-offsite-backup (the nightly db-backup.yml jobs, #852,
#     #1435), which then prunes past the retention window;
#   - _deploy.yml's "Back up before the migration" (#7639), from
#     its trusted copy of scripts/ci, right before the apply.
# Both name the dump by the UTC time, so a pre-migration dump is simply the
# newest dump under the environment's prefix, where the restore playbook looks.
#
# Usage:
#   db-offsite-backup.sh preflight <staging|production>
#   db-offsite-backup.sh ref <staging|production>
#   db-offsite-backup.sh dump <staging|production> <label>
#
# `preflight` runs before `supabase link`: an unconfigured destination fails in
# seconds rather than after the dump, and a project ref that isn't this
# environment's (.github/environments.json) is refused before anything links,
# because a dump labelled as one database while holding another is worse than
# none. `ref` is the second half alone, for a job that links a project
# without backing it up (link-db-url.sh). `dump` expects the
# project linked, and runs preflight again first.
#
# Reads from the environment: SUPABASE_PROJECT_REF (and what `supabase link`
# needs), BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID,
# BACKUP_S3_SECRET_ACCESS_KEY, optionally BACKUP_S3_REGION. Run from a copy
# outside the checkout (the deploy's trusted copy), DB_BACKUP_SH names
# db-backup.sh and ENVIRONMENTS_JSON names .github/environments.json, which
# otherwise resolve from this file's place in the repo. Prints `label=<label>`
# last.
#
# Unit tests: scripts/ci/__tests__/db-offsite-backup.test.mjs.

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODE="${1:-}"
ENVIRONMENT="${2:-}"

case "$ENVIRONMENT" in
  staging|production) ;;
  *) echo "::error::db-offsite-backup.sh needs staging or production; got '$ENVIRONMENT'." >&2; exit 2 ;;
esac

check_destination() {
  local missing=""
  [ -n "${BACKUP_S3_ENDPOINT:-}" ]          || missing="$missing BACKUP_S3_ENDPOINT"
  [ -n "${BACKUP_S3_BUCKET:-}" ]            || missing="$missing BACKUP_S3_BUCKET"
  [ -n "${BACKUP_S3_ACCESS_KEY_ID:-}" ]     || missing="$missing BACKUP_S3_ACCESS_KEY_ID"
  [ -n "${BACKUP_S3_SECRET_ACCESS_KEY:-}" ] || missing="$missing BACKUP_S3_SECRET_ACCESS_KEY"
  if [ -n "$missing" ]; then
    if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
      {
        echo "## DB backup (${ENVIRONMENT}) did not run"
        echo
        echo "The offsite destination secrets did not reach this job. Missing:"
        echo
        for s in $missing; do echo "- \`$s\`"; done
        echo
        echo "These were provisioned on 2026-08-27 (#1287: Cloudflare R2 bucket +"
        echo "bucket-scoped token) and live in each environment's own Infisical — so this is"
        echo "a **regression**, not first-time setup. Do not re-provision the bucket."
        echo "Check that the four secrets still exist in Infisical and that the"
        echo "injection step(s) above authenticated; see"
        echo "docs/internal/environment/SECRETS_MANAGEMENT.md and"
        echo "frapp-internal/database/backups.mdx § Backups: what exists."
      } >> "$GITHUB_STEP_SUMMARY"
    fi
    echo "::error::Offsite backup secrets missing from the job env (missing:$missing). Provisioned 2026-08-27 (#1287) — check Infisical, do not re-provision."
    exit 1
  fi
}

check_ref() {
  local expected
  expected="$(BACKUP_ENVIRONMENT="$ENVIRONMENT" node --input-type=module -e "
    const { getEnvironment } = await import('$HERE/lib/environments.mjs');
    const options = process.env.ENVIRONMENTS_JSON ? { path: process.env.ENVIRONMENTS_JSON } : {};
    process.stdout.write(getEnvironment(process.env.BACKUP_ENVIRONMENT, options).supabaseProjectRef);
  ")"
  if [ -z "${SUPABASE_PROJECT_REF:-}" ]; then
    echo "::error::SUPABASE_PROJECT_REF is empty after secret injection; refusing to link anything."
    exit 1
  fi
  if [ "$SUPABASE_PROJECT_REF" != "$expected" ]; then
    echo "::error::SUPABASE_PROJECT_REF in the job env (${SUPABASE_PROJECT_REF:0:8}…) is not the ${ENVIRONMENT} project (${expected:0:8}…) named in .github/environments.json. A dump taken now would be mislabelled; refusing."
    exit 1
  fi
  echo "Project ref matches .github/environments.json for ${ENVIRONMENT}."
}

preflight() {
  check_destination
  check_ref
}

case "$MODE" in
  preflight)
    preflight
    ;;
  ref)
    check_ref
    ;;
  dump)
    LABEL="${3:-}"
    # The label is the prefix the dump lands under, and the prune and the
    # restore read it as a UTC time (db-backup.sh's default).
    if ! [[ "$LABEL" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}Z$ ]]; then
      echo "::error::The dump label must be a UTC time like 2026-12-11T08-00-00Z; got '$LABEL'." >&2
      exit 2
    fi
    preflight
    OUT_DIR="${RUNNER_TEMP:-/tmp}/backups"
    bash "${DB_BACKUP_SH:-$HERE/../db-backup.sh}" --linked --out-dir "$OUT_DIR" --label "$LABEL"

    # Mapped in the shell, from the process environment: inside a composite
    # action the expression context isn't guaranteed to see values that
    # arrived through $GITHUB_ENV. `auto` is correct for Cloudflare R2 and
    # harmless elsewhere; BACKUP_S3_REGION overrides it.
    export AWS_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID"
    export AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY"
    export AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-auto}"
    # Each file goes up in one request. The CLI would cut anything over 8 MB
    # into parts, and R2 now and then loses one and refuses the finished upload
    # (InvalidPart), which stopped two deploys and a nightly backup in December
    # 2026 (#8891). R2 takes just under 5 GiB in one request; a bigger file
    # still goes in parts.
    export AWS_CONFIG_FILE="${RUNNER_TEMP:-/tmp}/db-offsite-backup.aws-config"
    printf '[default]\ns3 =\n  multipart_threshold = 4GB\n' > "$AWS_CONFIG_FILE"
    DEST="s3://$BACKUP_S3_BUCKET/$ENVIRONMENT/$LABEL/"
    aws s3 cp "$OUT_DIR/$LABEL/" "$DEST" \
      --endpoint-url "$BACKUP_S3_ENDPOINT" --recursive --only-show-errors
    echo "Uploaded to $DEST"

    # Read it straight back. `aws s3 cp` exiting 0 proves the request was
    # accepted, not that four objects are retrievable from the bucket you
    # think you configured.
    COUNT="$(aws s3 ls "$DEST" --endpoint-url "$BACKUP_S3_ENDPOINT" | wc -l)"
    if [ "$COUNT" -lt 4 ]; then
      echo "::error::Read-back found $COUNT objects at $DEST, expected 4 (roles, schema, data, manifest)."
      exit 1
    fi
    echo "Read-back verified: $COUNT objects."
    echo "label=$LABEL"
    ;;
  *)
    echo "::error::db-offsite-backup.sh: mode must be preflight, ref or dump; got '$MODE'." >&2
    exit 2
    ;;
esac
