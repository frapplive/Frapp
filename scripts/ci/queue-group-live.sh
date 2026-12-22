#!/usr/bin/env bash
# Stops a merge queue job whose group the queue has thrown out (#8636).
#
# When an entry drops, the queue rebuilds every entry behind it in a new group,
# and GitHub lets the old groups' runs finish. Nobody reads their results, and
# they hold machines the new groups wait for: on 2026-12-21, 9 of 56 queue runs
# had 165 jobs start after their group was gone, 531 machine-minutes, and on
# the 22nd six such runs were live at once.
#
# node-setup runs this first in every job, so a job that still had to wait for a
# machine gives it back within seconds. It fails the job, since a job can't end
# itself any other way without a token that may cancel runs; GitHub no longer
# reads the group's checks, and ci-wake.mjs knows the message below and posts
# nothing for it.
#
# Any doubt lets the job run, a call that hangs included: a live group stopped
# by mistake would drop its pull request from the queue.
set -uo pipefail

[ "${GITHUB_EVENT_NAME:-}" = merge_group ] || exit 0

# 2 is git's "no such ref"; anything else is the network's fault.
gone() {
  timeout 20 git ls-remote --exit-code --heads "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY" "$GITHUB_REF" >/dev/null 2>&1
  [ $? -eq 2 ]
}

gone || exit 0
sleep "${QUEUE_GROUP_RECHECK_S:-10}"
gone || exit 0

# The ref goes when the group merges too, and `main` then holds this commit.
case "$(timeout 20 gh api "repos/$GITHUB_REPOSITORY/compare/main...$GITHUB_SHA" --jq .status 2>/dev/null)" in
  ahead | diverged) ;;
  *) exit 0 ;;
esac

echo "::error::The merge queue threw this group out, so nobody is waiting for this job."
exit 1
