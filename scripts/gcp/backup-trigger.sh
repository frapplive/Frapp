#!/usr/bin/env bash
#
# Start Nightly Backup (.github/workflows/db-backup.yml) from Google Cloud
# Scheduler at 06:30 UTC, instead of relying on GitHub's own schedule alone.
#
# Why: GitHub starts scheduled runs on this repository many hours late, and
# some days not at all. In the week to 2026-11-30 the 06:30 backup started
# between 14:44Z and 18:30Z, and on 11-30 GitHub had not started it by 19:00Z,
# so the Sentry cron monitor `production-db-backup` reported it missed
# (FRAPP-API-6). Cloud Scheduler fires on the minute. GitHub's `cron:` stays in
# the workflow as the fallback: if this job ever stops working (an expired
# token, a deleted job), the backup still runs late, and the Sentry monitor
# says the night was missed at 09:30Z (scripts/ci/sentry-cron-checkin.mjs),
# unless GitHub happens to start its run before then, as it did at 07:54Z on
# 2026-12-03. A quiet monitor does not prove this job fired.
#
# The job calls GitHub's workflow-dispatch API, which needs a GitHub token:
# a fine-grained personal access token, resource owner `frapplive`, only the
# `frapplive/Frapp` repository, permission Actions: Read and write, nothing
# else. The script asks for it without echoing it, checks with GitHub that the
# token may dispatch the workflow, and hands it to curl on stdin and to gcloud
# through a private temporary flags file, with gcloud's output and log file
# off, so it never sits in shell history, a process list, the terminal or a
# log.
#
# What the token can do: Actions: Read and write is the narrowest permission
# GitHub accepts for a dispatch, and it covers EVERY workflow in the
# repository, not only this one. Its holder can start any workflow that has
# `workflow_dispatch` (Deploy production still waits for its reviewers; a
# workflow in the reviewer-free `automation` environment, such as the mobile
# rollback, does not), dispatch this one with its guard-relaxing Storage
# inputs, disable any workflow's schedule (backups and watchdogs included),
# cancel runs and delete their logs. Cloud Scheduler stores it in the job's
# Authorization header, readable by anyone with `cloudscheduler.jobs.get` in
# the prod project: its owners, and anyone ever given Viewer or a Cloud
# Scheduler role there. Keep those roles off that project, or move the token
# behind Secret Manager first.
#
# Run it in Cloud Shell, signed in as an owner of the frapp.live organization,
# once, against the prod project:
#
#   bash scripts/gcp/backup-trigger.sh <prod-project-id>
#
# It is safe to run again: an existing job is updated to match this file, so a
# rerun is also how a new token (when the old one expires) reaches the job.
# Runbook: docs/ops/deployment/cloud-run.md § Nightly backup trigger.

set -euo pipefail

# shellcheck source=scripts/gcp/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

JOB_NAME="nightly-backup-dispatch"
# Where the job itself lives. It only calls api.github.com, so its location has
# no effect on the backup; us-east4 is a Cloud Scheduler location.
SCHEDULER_LOCATION="us-east4"
# Keep equal to the `cron:` in .github/workflows/db-backup.yml and the
# `production-db-backup` entry in scripts/ci/sentry-cron-checkin.mjs.
SCHEDULE="30 6 * * *"
REPO="frapplive/Frapp"
WORKFLOW="db-backup.yml"
API="https://api.github.com/repos/$REPO/actions/workflows/$WORKFLOW"

usage() {
  echo "usage: bash scripts/gcp/backup-trigger.sh <prod-project-id>" >&2
  exit 2
}

[[ $# -eq 1 ]] || usage
PROJECT_ID="$1"

require_project production
echo "\"$PROJECT_NAME\""

step "Reading the GitHub token"
echo "Paste the fine-grained token (frapplive/Frapp only, Actions: Read and write). Nothing is shown as you paste."
read -rs TOKEN || true
echo
[[ -n "$TOKEN" ]] || { echo "No token given." >&2; exit 1; }

# Prove the token may dispatch, without starting a run: a dispatch on a branch
# that doesn't exist answers 422 ("No ref found") to a token allowed to
# dispatch, and 403 or 404 to one that isn't. A plain read would prove
# nothing, because the repository is public. The header comes in on stdin
# (-H @-), so the token isn't on curl's command line.
status="$(printf 'Authorization: Bearer %s\n' "$TOKEN" | curl -sS -o /dev/null -w '%{http_code}' \
  -X POST \
  -H @- \
  -H "Accept: application/vnd.github+json" \
  -H "X-GitHub-Api-Version: 2022-11-28" \
  -d '{"ref":"refs/heads/backup-trigger-probe-no-such-branch"}' \
  "$API/dispatches")" || status="000"
case "$status" in
  422) echo "The token may start $WORKFLOW." ;;
  000)
    echo "Couldn't reach api.github.com (curl's error is above). Try again." >&2
    exit 1
    ;;
  *)
    echo "GitHub refused the token (HTTP $status). It needs resource owner frapplive, repository frapplive/Frapp, and Actions: Read and write; a token waiting for the organization's approval is refused too." >&2
    exit 1
    ;;
esac

step "Enabling the Cloud Scheduler API"
gc services enable cloudscheduler.googleapis.com

# The token goes to gcloud through a flags file only this user can read, so it
# is never an argument on a command line.
FLAGS_FILE="$(mktemp)"
BODY_FILE="$(mktemp)"
trap 'rm -f "$FLAGS_FILE" "$BODY_FILE"' EXIT
chmod 600 "$FLAGS_FILE"
printf '{"ref":"main"}' >"$BODY_FILE"

if exists scheduler jobs describe "$JOB_NAME" --location="$SCHEDULER_LOCATION"; then
  step "Updating $JOB_NAME"
  cat >"$FLAGS_FILE" <<EOF
--update-headers:
  Authorization: Bearer $TOKEN
  Accept: application/vnd.github+json
  Content-Type: application/json
  X-GitHub-Api-Version: "2022-11-28"
EOF
  verb=update
else
  step "Creating $JOB_NAME"
  cat >"$FLAGS_FILE" <<EOF
--headers:
  Authorization: Bearer $TOKEN
  Accept: application/vnd.github+json
  Content-Type: application/json
  X-GitHub-Api-Version: "2022-11-28"
EOF
  verb=create
fi
unset TOKEN

# gcloud prints the job it made, Authorization header included, and logs every
# command's arguments to a file under ~/.config/gcloud/logs. --format=none and
# CLOUDSDK_CORE_DISABLE_FILE_LOGGING keep the token out of both.
export CLOUDSDK_CORE_DISABLE_FILE_LOGGING=1

# Cloud Scheduler replaces User-Agent with its own, which GitHub accepts, and
# would send the body as application/octet-stream without the Content-Type
# above. Retries: GitHub answers a dispatch with 204. A 5xx or a timeout is retried
# three times, five minutes apart at first, which stays far inside the night.
gc scheduler jobs "$verb" http "$JOB_NAME" \
  --location="$SCHEDULER_LOCATION" \
  --schedule="$SCHEDULE" \
  --time-zone="Etc/UTC" \
  --uri="$API/dispatches" \
  --http-method=POST \
  --message-body-from-file="$BODY_FILE" \
  --attempt-deadline=60s \
  --max-retry-attempts=3 \
  --min-backoff=300s \
  --description="Starts Nightly Backup (db-backup.yml) on $REPO. Source: scripts/gcp/backup-trigger.sh" \
  --flags-file="$FLAGS_FILE" \
  --format=none

cat <<EOF

Done. $JOB_NAME starts Nightly Backup every day at 06:30 UTC.

To prove it works now (it starts one extra backup, which is harmless):
  gcloud --project=$PROJECT_ID scheduler jobs run $JOB_NAME --location=$SCHEDULER_LOCATION
then open https://github.com/$REPO/actions/workflows/$WORKFLOW within a minute:
a new "Nightly Backup" run triggered by workflow_dispatch should be at the top.
EOF
