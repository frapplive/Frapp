#!/usr/bin/env bash
#
# The lake (#8969): where the records the API writes are kept and counted, in
# BigQuery in the production project. The API writes marked lines to its
# output ({"lake":1,"rows":"[...]"}), Google's log service keeps them, a sink
# copies them to `lake_raw`, and one job an hour turns them into clean records
# and short answers. The API holds no key to any of it.
#
# Run it in Cloud Shell, signed in as an owner of the frapp.live organization,
# after scripts/gcp/observability.sh:
#
#   bash scripts/gcp/lake.sh production <prod-project-id>
#   bash scripts/gcp/lake-proof.sh production <prod-project-id>
#
# It is safe to run again: what exists is updated to match this file. To stop
# the copying: gcloud logging sinks update lake --disabled --project=<id>
#
# What it makes:
#   - five datasets, all in the US multi-region (Google can't write its billing
#     export to us-east5, and a dataset can't be moved later):
#       lake_raw    Google's copy of the lines, 14 days
#       lake        the clean records, which carry a code for a person
#       answers     small tables of counts, with no person in them
#       lake_sql    the questions themselves, as procedures
#       lake_check  scratch for testing a question on made-up records, 1 day
#   - the sink, allowed to write to `lake_raw` only;
#   - `lake-job`, the one account that reads records and writes answers, and
#     the scheduled query that calls `lake_sql.hourly()` as it, every hour;
#   - for GitHub's deploy account, `lake_sql` and `lake_check`: it can't read a
#     record itself. The questions it puts there run as `lake-job`, so what
#     may leave `lake` for `answers` is held by review, as the API's own code is;
#   - for the console's machine, `answers`: the counts, and no record;
#   - two alerts, for when the API has written no records for ten minutes, and
#     for when the hourly job has not worked for four hours;
#   - a monthly budget that emails the billing account's owners at $10 and $50.

set -euo pipefail

# shellcheck source=scripts/gcp/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

LINE_METRIC="frapp_lake_lines"
BUDGET_NAME="Frapp lake (BigQuery)"
# BigQuery's id in Google's price list, the same for every customer.
BIGQUERY_BILLING_SERVICE="services/24E6-581D-38E5"

[[ $# -eq 2 && "$1" == production ]] || {
  echo "usage: bash scripts/gcp/lake.sh production <project-id>" >&2
  exit 2
}
PROJECT_ID="$2"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

require_project_with_service production "$GCP_PRODUCTION_REGION" "$GCP_PRODUCTION_HOST"
CONSOLE_PROJECT_ID="$(node --input-type=module -e '
  const { consoleIds } = await import(process.argv[1]);
  console.log(consoleIds().consoleProjectId);
' "$(cd "$(dirname "${BASH_SOURCE[0]}")/../ci/lib" && pwd)/environments.mjs")"
CHANNEL="$(gc beta monitoring channels list --filter="displayName=\"$API_ALERT_CHANNEL\"" --format='value(name)' | head -n 1)"
if [[ -z "$CHANNEL" ]]; then
  echo "There is no \"$API_ALERT_CHANNEL\" email channel yet. Run scripts/gcp/observability.sh first." >&2
  exit 1
fi

# Runs one SQL script, quiet unless it fails.
sql() {
  if ! lake_bq query --use_legacy_sql=false "$1" >"$WORK/bq.out" 2>&1; then
    cat "$WORK/bq.out" >&2
    return 1
  fi
}

step "Turning on BigQuery and its scheduler"
gc services enable bigquery.googleapis.com bigquerydatatransfer.googleapis.com billingbudgets.googleapis.com

step "Datasets"
# 48 hours of undo, the shortest Google allows. When a person's records are
# deleted, `lake` is where: the copies in lake_raw and in Google's own log can't
# be edited, and age out after 14 and 30 days.
retry sql "
CREATE SCHEMA IF NOT EXISTS lake_raw;
ALTER SCHEMA lake_raw SET OPTIONS (default_partition_expiration_days = 14, max_time_travel_hours = 48,
  description = 'The API lines Google copied here, as they were written. 14 days.');
CREATE SCHEMA IF NOT EXISTS lake;
ALTER SCHEMA lake SET OPTIONS (max_time_travel_hours = 48,
  description = 'Clean records. A person is a code. Only lake-job and an owner read this.');
CREATE SCHEMA IF NOT EXISTS answers;
ALTER SCHEMA answers SET OPTIONS (max_time_travel_hours = 48,
  description = 'Counts for the console. No person in any table.');
CREATE SCHEMA IF NOT EXISTS lake_sql;
ALTER SCHEMA lake_sql SET OPTIONS (description = 'The questions, from lake/ in the repository. No records.');
CREATE SCHEMA IF NOT EXISTS lake_check;
ALTER SCHEMA lake_check SET OPTIONS (default_table_expiration_days = 1, max_time_travel_hours = 48,
  description = 'Made-up records a deploy tests the questions on.');
CREATE PROCEDURE IF NOT EXISTS lake_sql.hourly() OPTIONS (strict_mode = FALSE) BEGIN SELECT 1; END;"

step "No one reads a record for having a role on the project"
# Google lets every Viewer of a project read a new dataset, and every Editor
# change it. Taken off here; an owner keeps access.
for dataset in lake_raw lake answers; do
  lake_bq show --dataset --format=json "$dataset" >"$WORK/dataset.json"
  taken_off="$(python3 - "$WORK/dataset.json" <<'PY'
import json, sys

with open(sys.argv[1]) as f:
    access = json.load(f)["access"]
kept = [entry for entry in access if entry.get("specialGroup") not in ("projectReaders", "projectWriters")]
with open(sys.argv[1], "w") as f:
    json.dump({"access": kept}, f)
print(len(access) - len(kept))
PY
  )"
  if [[ "$taken_off" != 0 ]]; then
    lake_bq update --dataset --source="$WORK/dataset.json" "$dataset"
  fi
done

step "The sink: marked lines go to lake_raw"
SINK_TO="bigquery.googleapis.com/projects/$PROJECT_ID/datasets/lake_raw"
SINK_FILTER='log_id("run.googleapis.com/stdout") AND jsonPayload.lake=1'
if exists logging sinks describe lake; then
  gc logging sinks update lake "$SINK_TO" --log-filter="$SINK_FILTER" --use-partitioned-tables >/dev/null
else
  gc logging sinks create lake "$SINK_TO" --log-filter="$SINK_FILTER" --use-partitioned-tables >/dev/null
fi
SINK_WRITER="$(gc logging sinks describe lake --format='value(writerIdentity)')"
if ! retry sql "GRANT \`roles/bigquery.dataEditor\` ON SCHEMA lake_raw TO '$SINK_WRITER';"; then
  cat >&2 <<REFUSED
Google refused to let the sink ($SINK_WRITER) write to lake_raw, so this stopped here.
If the error above names a permitted customer or iam.allowedPolicyMemberDomains, it is the
organization's sharing rule. Paste the error into the chat: the way out is a decision, not a rerun
(read the log in place through a linked dataset, or open the rule on this project for one grant).
REFUSED
  exit 1
fi

step "Who may read and write"
JOB_SA="lake-job@$PROJECT_ID.iam.gserviceaccount.com"
DEPLOYER_SA="frapp-deployer@$PROJECT_ID.iam.gserviceaccount.com"
CONSOLE_SA="console-runtime@$CONSOLE_PROJECT_ID.iam.gserviceaccount.com"
ensure_sa lake-job "Loads records and counts answers, every hour"
project_role "serviceAccount:$JOB_SA" roles/bigquery.jobUser
project_role "serviceAccount:$DEPLOYER_SA" roles/bigquery.jobUser
retry sql "
GRANT \`roles/bigquery.dataViewer\` ON SCHEMA lake_raw TO 'serviceAccount:$JOB_SA';
GRANT \`roles/bigquery.dataViewer\` ON SCHEMA lake_sql TO 'serviceAccount:$JOB_SA';
GRANT \`roles/bigquery.dataEditor\` ON SCHEMA lake TO 'serviceAccount:$JOB_SA';
GRANT \`roles/bigquery.dataEditor\` ON SCHEMA answers TO 'serviceAccount:$JOB_SA';
GRANT \`roles/bigquery.dataEditor\` ON SCHEMA lake_sql TO 'serviceAccount:$DEPLOYER_SA';
GRANT \`roles/bigquery.dataEditor\` ON SCHEMA lake_check TO 'serviceAccount:$DEPLOYER_SA';
GRANT \`roles/bigquery.dataViewer\` ON SCHEMA answers TO 'serviceAccount:$CONSOLE_SA';"
# The console asks from its own project, so its reading counts against that
# project's daily limit and can't use up the hourly job's.
(
  PROJECT_ID="$CONSOLE_PROJECT_ID"
  gc services enable bigquery.googleapis.com
  project_role "serviceAccount:$CONSOLE_SA" roles/bigquery.jobUser
)

step "The hourly job"
# Read into a variable first, here and for the budget: a list that failed must
# stop the script, not pass for "there is none".
SCHEDULE="$(lake_schedule)"
if [[ -n "$SCHEDULE" ]]; then
  echo "Already scheduled."
else
  # Google says a query scheduled on the hour can start twice. This one starts
  # in 3 to 12 minutes, at a minute that ends in 7, and then every hour.
  START="$(date -u -d '+5 minutes' +%FT%H:%M)"
  retry lake_bq mk --transfer_config --data_source=scheduled_query --display_name="$LAKE_SCHEDULE_NAME" \
    --schedule="every 1 hours" --schedule_start_time="${START%?}7:00Z" \
    --service_account_name="$JOB_SA" --params='{"query":"CALL lake_sql.hourly()"}'
  SCHEDULE="$(lake_schedule)"
  if [[ -z "$SCHEDULE" ]]; then
    echo "Google doesn't list the new hourly job yet. Run this script again in a minute." >&2
    exit 1
  fi
fi

step "The alert for when recording stops"
ensure_log_metric "$LINE_METRIC" "Lines of records the API wrote for the lake" \
  "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$CLOUD_RUN_SERVICE\" AND $SINK_FILTER"
# The API's scheduled jobs write records every minute, day and night, so ten
# minutes with no line means recording stopped, not that nobody is using Frapp.
# A count that is missing is treated like a count of zero.
write_policy silent.json "Frapp API (production): recording stopped" \
  "The API has written no records for ten minutes. Members are not affected by this on its own: recording never holds up a request. Look first for the API being down, or a release just before it stopped.

Project $PROJECT_ID. Logs Explorer: jsonPayload.lake=1" <<JSON
{
  "displayName": "No line of records in 10 minutes",
  "conditionThreshold": {
    "filter": "metric.type=\"logging.googleapis.com/user/$LINE_METRIC\" AND resource.type=\"cloud_run_revision\"",
    "aggregations": [{"alignmentPeriod": "600s", "perSeriesAligner": "ALIGN_SUM", "crossSeriesReducer": "REDUCE_SUM"}],
    "comparison": "COMPARISON_LT",
    "thresholdValue": 1,
    "duration": "60s",
    "evaluationMissingData": "EVALUATION_MISSING_DATA_ACTIVE",
    "trigger": {"count": 1}
  }
}
JSON
apply_policy silent.json

step "A budget for BigQuery, both projects together"
BILLING_ACCOUNT="$(gc billing projects describe "$PROJECT_ID" --format='value(billingAccountName)')"
BILLING_ACCOUNT="${BILLING_ACCOUNT#billingAccounts/}"
BUDGET="$(gc billing budgets list --billing-account="$BILLING_ACCOUNT" --filter="displayName=\"$BUDGET_NAME\"" --format='value(name)')"
if [[ -n "$BUDGET" ]]; then
  echo "Already there."
else
  gc billing budgets create --billing-account="$BILLING_ACCOUNT" --display-name="$BUDGET_NAME" \
    --budget-amount=50USD --filter-services="$BIGQUERY_BILLING_SERVICE" \
    --threshold-rule=percent=0.2 --threshold-rule=percent=1.0 >/dev/null
fi

step "The alert for when the hourly job stops working"
# Counts the runs that worked, so a job that fails and one that no longer
# starts look the same. Google's own email for a failed run can't be turned on
# from here, and would come every hour. Google's pages write the state both as
# succeeded and as SUCCEEDED, so either counts.
write_policy stuck.json "Frapp lake (production): the hourly job is not working" \
  "The job that loads the records and counts the answers has not worked for four hours. Members notice nothing. Google keeps the lines it reads for 14 days, so after that records are lost for good, and until it works the records of deleted accounts stay.

What went wrong is on its last run: https://console.cloud.google.com/bigquery/scheduled-queries?project=$PROJECT_ID. It runs the SQL in lake/ of the repository." <<JSON
{
  "displayName": "No run worked in 4 hours",
  "conditionThreshold": {
    "filter": "metric.type=\"bigquerydatatransfer.googleapis.com/transfer_config/completed_runs\" AND resource.type=\"bigquery_dts_config\" AND resource.label.config_id=\"${SCHEDULE##*/}\" AND metric.label.completion_state=monitoring.regex.full_match(\"(?i)succeeded\")",
    "aggregations": [{"alignmentPeriod": "14400s", "perSeriesAligner": "ALIGN_SUM", "crossSeriesReducer": "REDUCE_SUM"}],
    "comparison": "COMPARISON_LT",
    "thresholdValue": 1,
    "duration": "60s",
    "evaluationMissingData": "EVALUATION_MISSING_DATA_ACTIVE",
    "trigger": {"count": 1}
  }
}
JSON
apply_policy stuck.json

cat <<DONE

==> Done

Next, the proof that lines arrive (about 12 minutes):
  bash scripts/gcp/lake-proof.sh production $PROJECT_ID

By hand, because Google has no supported command for it: the most BigQuery may
read in a day. Its default is 200 TiB, about \$1,250. On each page below, tick
"Query usage per day", choose Edit, type 1 (it means 1 TiB) and submit:
  https://console.cloud.google.com/iam-admin/quotas?project=$PROJECT_ID&service=bigquery.googleapis.com
  https://console.cloud.google.com/iam-admin/quotas?project=$CONSOLE_PROJECT_ID&service=bigquery.googleapis.com
DONE
