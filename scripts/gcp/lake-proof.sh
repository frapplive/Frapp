#!/usr/bin/env bash
#
# Proves that the lines the API writes reach BigQuery (#8969), before anything
# is built on it: how many are lost when a copy of the API ends normally, is
# replaced by a deploy, crashes, or runs out of memory. Google documents none
# of the four.
#
# Run it in Cloud Shell after scripts/gcp/lake.sh. About 12 minutes:
#
#   bash scripts/gcp/lake-proof.sh production <prod-project-id>
#
# It starts the image the API runs on now with another command
# (lake-proof-writer.cjs, numbered lines) under the name `lake-proof`, with no
# secrets, no roles, no database and no public access, and removes it at the
# end, also when a step fails. The live API is not touched. The test lines go
# from lake_raw by themselves after 14 days.

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/gcp/lib.sh
source "$HERE/lib.sh"

[[ $# -eq 2 && "$1" == production ]] || {
  echo "usage: bash scripts/gcp/lake-proof.sh production <project-id>" >&2
  exit 2
}
PROJECT_ID="$2"
REGION="$GCP_PRODUCTION_REGION"
NAME="lake-proof"
RUN="$(date +%s)"
PROOF_SA="$NAME@$PROJECT_ID.iam.gserviceaccount.com"

require_project_with_service production "$REGION" "$GCP_PRODUCTION_HOST"
SCHEDULE="$(lake_schedule)"
if [[ -z "$SCHEDULE" ]]; then
  echo "The lake isn't set up here yet. Run scripts/gcp/lake.sh first." >&2
  exit 1
fi

clean_up() {
  step "Removing the test copies"
  gc run services delete "$NAME" --region="$REGION" 2>/dev/null || true
  gc run jobs delete "$NAME" --region="$REGION" 2>/dev/null || true
  gc iam service-accounts delete "$PROOF_SA" 2>/dev/null || true
}
trap clean_up EXIT

step "The image the API runs on now, with another command"
IMAGE="$(gc run services describe "$CLOUD_RUN_SERVICE" --region="$REGION" --format='value(spec.template.spec.containers[0].image)')"
ensure_sa "$NAME" "Lake proof: no roles, removed at the end"
COPY=(--image="$IMAGE" --region="$REGION" --service-account="$PROOF_SA" --cpu=1 --memory=512Mi
  --command=node "--args=^@^-e@$(cat "$HERE/lake-proof-writer.cjs")")

step "Three copies: one ends normally, one crashes, one runs out of memory"
retry gc run jobs create "$NAME" "${COPY[@]}" --max-retries=0 --task-timeout=5m >/dev/null
for ending in exit crash memory; do
  echo "$ending"
  gc run jobs execute "$NAME" --region="$REGION" --update-env-vars="ENDING=$ending,RUN=$RUN" --wait >/dev/null 2>&1 ||
    [[ "$ending" != exit ]] || { echo "The copy that should end normally failed. Its log: Cloud Run, Jobs, $NAME." >&2; exit 1; }
done

step "One copy, replaced by a deploy while it writes"
for revision in one two; do
  gc run deploy "$NAME" "${COPY[@]}" --no-allow-unauthenticated --min=1 --max=1 --no-cpu-throttling \
    --revision-suffix="$revision" --set-env-vars="ENDING=stop,RUN=$RUN" >/dev/null
  sleep 60
done

clean_up
trap - EXIT

step "Waiting five minutes for the last lines, then counting"
sleep 300
lake_bq query --use_legacy_sql=false --maximum_bytes_billed=1000000000 --parameter="run:STRING:$RUN" <"$HERE/lake-proof.sql"

step "The hourly job's last run, as its own account"
lake_bq ls --transfer_run --format=json "$SCHEDULE" | python3 -c '
import json, sys

runs = json.loads(sys.stdin.read().strip() or "[]")
last = max(runs, key=lambda run: run.get("runTime", ""), default={})
print(last.get("state", "It has not run yet. Look again in an hour."), (last.get("errorStatus") or {}).get("message", ""))'

cat <<DONE

==> Done. Paste the table and the line above into the chat; nothing in them is secret.

It worked if every line of the table says "ok" (five or six lines) and the job
says SUCCEEDED.
DONE
