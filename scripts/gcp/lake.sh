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
#   - for GitHub's deploy account, `lake_sql` and `lake_check`: a deploy can
#     change a question, and can't read a record;
#   - for the console's machine, `answers`: it can read the counts, and never
#     a record;
#   - one alert, for when the API has written no records for ten minutes;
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
CHANNEL="$(gc beta monitoring channels list --filter='displayName="Frapp alerts"' --format='value(name)' | head -n 1)"
if [[ -z "$CHANNEL" ]]; then
  echo "There is no \"Frapp alerts\" email channel yet. Run scripts/gcp/observability.sh first." >&2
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
# 48 hours of undo, the shortest Google allows, so a deleted person's records
# are gone soon after they are deleted.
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
if [[ -n "$(lake_schedule)" ]]; then
  echo "Already scheduled."
else
  retry lake_bq mk --transfer_config --data_source=scheduled_query --display_name="$LAKE_SCHEDULE_NAME" \
    --schedule="every 1 hours" --service_account_name="$JOB_SA" --params='{"query":"CALL lake_sql.hourly()"}'
fi

step "The alert for when recording stops"
LINE_FILTER="resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$CLOUD_RUN_SERVICE\" AND $SINK_FILTER"
if exists logging metrics describe "$LINE_METRIC"; then
  gc logging metrics update "$LINE_METRIC" --log-filter="$LINE_FILTER" >/dev/null
else
  gc logging metrics create "$LINE_METRIC" --description="Lines of records the API wrote for the lake" --log-filter="$LINE_FILTER"
fi
# The API's scheduled jobs write records every minute, day and night, so ten
# minutes with no line means recording stopped, not that nobody is using Frapp.
# A count that is missing is treated like a count of zero.
CHANNEL="$CHANNEL" PROJECT_ID="$PROJECT_ID" LINE_METRIC="$LINE_METRIC" python3 - "$WORK/silent.json" <<'PY'
import json, os, sys

e = os.environ
with open(sys.argv[1], "w") as f:
    json.dump(
        {
            "displayName": "Frapp API (production): recording stopped",
            "combiner": "OR",
            "enabled": True,
            "notificationChannels": [e["CHANNEL"]],
            "documentation": {
                "mimeType": "text/markdown",
                "content": "The API has written no records for ten minutes. Members are not affected by this "
                "on its own: recording never holds up a request. Look first for the API being down, or a "
                f"release just before it stopped.\n\nProject {e['PROJECT_ID']}. Logs Explorer: jsonPayload.lake=1",
            },
            "alertStrategy": {"autoClose": "86400s"},
            "conditions": [
                {
                    "displayName": "No line of records in 10 minutes",
                    "conditionThreshold": {
                        "filter": f'metric.type="logging.googleapis.com/user/{e["LINE_METRIC"]}" AND resource.type="cloud_run_revision"',
                        "aggregations": [
                            {
                                "alignmentPeriod": "600s",
                                "perSeriesAligner": "ALIGN_SUM",
                                "crossSeriesReducer": "REDUCE_SUM",
                            }
                        ],
                        "comparison": "COMPARISON_LT",
                        "thresholdValue": 1,
                        "duration": "60s",
                        "evaluationMissingData": "EVALUATION_MISSING_DATA_ACTIVE",
                        "trigger": {"count": 1},
                    },
                }
            ],
        },
        f,
        indent=2,
    )
PY
apply_policy silent.json

step "A budget for BigQuery, both projects together"
BILLING_ACCOUNT="$(gc billing projects describe "$PROJECT_ID" --format='value(billingAccountName)')"
BILLING_ACCOUNT="${BILLING_ACCOUNT#billingAccounts/}"
if [[ -n "$(gc billing budgets list --billing-account="$BILLING_ACCOUNT" --filter="displayName=\"$BUDGET_NAME\"" --format='value(name)')" ]]; then
  echo "Already there."
else
  gc billing budgets create --billing-account="$BILLING_ACCOUNT" --display-name="$BUDGET_NAME" \
    --budget-amount=50USD --filter-services="$BIGQUERY_BILLING_SERVICE" \
    --threshold-rule=percent=0.2 --threshold-rule=percent=1.0 >/dev/null
fi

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
