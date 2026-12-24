# Shared by the scripts in scripts/gcp (#5228); source it, don't run it.
#
# Each environment's region also appears in .github/environments.json
# (cloudRun.region), which the deploy reads. Change both together.

GCP_STAGING_REGION="us-east4"
GCP_PRODUCTION_REGION="us-east5"
CLOUD_RUN_SERVICE="frapp-api"
# The API's public host in each environment: the balancer's certificate and
# the uptime check both use it.
GCP_STAGING_HOST="api-staging.frapp.live"
GCP_PRODUCTION_HOST="api.frapp.live"
# The desktop apps' releases, one bucket per environment: Frapp's in
# production, Frapp Staging's in staging (scripts/gcp/desktop-downloads.sh).
# The same names are in .github/workflows/desktop-release.yml and
# apps/api/src/domain/constants/desktop-updates.ts; a test in
# scripts/ci/__tests__/desktop-publish.test.mjs holds them together.
DESKTOP_RELEASES_BUCKET_PRODUCTION="frapp-live-downloads"
DESKTOP_RELEASES_BUCKET_STAGING="frapp-live-downloads-staging"

step() { printf '\n==> %s\n' "$*"; }

# Every call names the project, so nothing depends on gcloud's own default.
gc() { gcloud --project="$PROJECT_ID" --quiet "$@"; }
exists() { gc "$@" >/dev/null 2>&1; }

# The environment argument decides what a script wires to the project, so a
# project named for the other environment is refused rather than used.
# Usage: require_project_for_environment <staging|production> <project-id> <project-name>
require_project_for_environment() {
  local environment="$1" project_id="$2" project_name="$3" lower
  lower="$(printf '%s %s' "$project_name" "$project_id" | tr '[:upper:]' '[:lower:]')"
  if [[ "$environment" == "staging" && "$lower" != *nonprod* && "$lower" != *staging* ]]; then
    echo "Project $project_id is named \"$project_name\", which doesn't look like the nonprod project. Refusing to use it for staging." >&2
    exit 1
  fi
  if [[ "$environment" == "production" && ( "$lower" == *nonprod* || "$lower" == *staging* || "$lower" != *prod* ) ]]; then
    echo "Project $project_id is named \"$project_name\", which doesn't look like the prod project. Refusing to use it for production." >&2
    exit 1
  fi
}

# Checks $PROJECT_ID is the environment's project and sets PROJECT_NAME.
# Usage: require_project <staging|production>
require_project() {
  step "Checking project $PROJECT_ID"
  PROJECT_NAME="$(gcloud projects describe "$PROJECT_ID" --format='value(name)')"
  require_project_for_environment "$1" "$PROJECT_ID" "$PROJECT_NAME"
}

# Checks $PROJECT_ID belongs to the environment and already runs the API, then
# sets PROJECT_NAME. Usage: require_project_with_service <staging|production> <region> <host>
require_project_with_service() {
  local environment="$1" region="$2" host="$3"
  require_project "$environment"
  if ! exists run services describe "$CLOUD_RUN_SERVICE" --region="$region"; then
    echo "There is no Cloud Run service $CLOUD_RUN_SERVICE in $region yet. Let a deploy create it first, then run this again." >&2
    exit 1
  fi
  echo "\"$PROJECT_NAME\", service $CLOUD_RUN_SERVICE in $region, host $host"
}

# A grant naming a service account or pool made seconds ago can fail while
# Google's IAM catches up. Retry those for about a minute before giving up.
retry() { retry_n 6 "$@"; }

# The same, for a step that waits on something slower. The count is an
# argument, never an environment variable, so nothing in the operator's shell
# can change how often a step is tried.
# Usage: retry_n <attempts> <command...>
retry_n() {
  local attempt attempts="$1"
  shift
  for ((attempt = 1; attempt <= attempts; attempt++)); do
    if "$@"; then return 0; fi
    ((attempt < attempts)) || break
    echo "  (retrying in 10 s; a new account, pool or policy can take a minute or two to appear)" >&2
    sleep 10
  done
  echo "Still failing. Run the script again in a minute; it picks up where it stopped." >&2
  return 1
}

# Usage: ensure_sa <account-name> <display-name>
ensure_sa() {
  local name="$1" display="$2"
  if ! gc iam service-accounts describe "$name@$PROJECT_ID.iam.gserviceaccount.com" >/dev/null 2>&1; then
    gc iam service-accounts create "$name" --display-name="$display"
  fi
}

# Usage: project_role <member> <role>
project_role() {
  retry gc projects add-iam-policy-binding "$PROJECT_ID" --member="$1" --role="$2" --condition=None >/dev/null
}

# A private bucket: no public access, and access decided by IAM alone, which
# is what the organization requires (frapp-internal/services/google-cloud.mdx).
# Usage: ensure_private_bucket <gs://bucket> <location>
ensure_private_bucket() {
  if ! exists storage buckets describe "$1"; then
    gc storage buckets create "$1" --location="$2" \
      --uniform-bucket-level-access --public-access-prevention
  fi
}

# GitHub Actions signs in to a project with no stored key through a workload
# identity pool. Every project gets the same pool and provider names.
# scripts/ci/lib/environments.mjs keeps its own copy of the two names to build
# the provider path a deploy signs in with; change both together
# (scripts/ci/__tests__/gcp-console-bootstrap.test.mjs holds them equal).
GITHUB_POOL_ID="github"
GITHUB_PROVIDER_ID="frapplive-frapp"
# frapplive/Frapp and its owner, by numeric id (they survive a rename):
# GET https://api.github.com/repos/frapplive/Frapp
GITHUB_REPOSITORY_ID="1157424895"
GITHUB_OWNER_ID="356693519"

# Makes or updates the pool and provider in $PROJECT_ID so that only a job of
# frapplive/Frapp running in the named GitHub environment can sign in. Needs
# PROJECT_NUMBER. Sets GITHUB_POOL_PRINCIPAL (what to grant
# roles/iam.workloadIdentityUser on the account a deploy acts as) and
# GITHUB_IDENTITY_PROVIDER (what a workflow names to sign in).
#
# The environment claim alone is only as strong as that GitHub environment's
# deployment-branch rule: GitHub makes a missing environment with no rules the
# first time any branch's job names it (docs/ci-cd/agent-infra.md § No
# repository secrets). A caller whose environment has no such rule yet passes
# a further condition, such as a ref, so Google refuses the sign-in itself.
# Usage: ensure_github_sign_in <github-environment> [<further-condition>]
ensure_github_sign_in() {
  local environment="$1" further="${2:-}" pool_state provider_state condition mapping
  pool_state="$(gc iam workload-identity-pools describe "$GITHUB_POOL_ID" --location=global --format='value(state)' 2>/dev/null || true)"
  if [[ -z "$pool_state" ]]; then
    gc iam workload-identity-pools create "$GITHUB_POOL_ID" --location=global \
      --display-name="GitHub Actions"
  elif [[ "$pool_state" == "DELETED" ]]; then
    gc iam workload-identity-pools undelete "$GITHUB_POOL_ID" --location=global
  fi
  condition="assertion.repository_id == '$GITHUB_REPOSITORY_ID' && assertion.repository_owner_id == '$GITHUB_OWNER_ID' && assertion.environment == '$environment'"
  if [[ -n "$further" ]]; then condition+=" && $further"; fi
  mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id,attribute.environment=assertion.environment"
  provider_state="$(gc iam workload-identity-pools providers describe "$GITHUB_PROVIDER_ID" --location=global \
    --workload-identity-pool="$GITHUB_POOL_ID" --format='value(state)' 2>/dev/null || true)"
  if [[ -z "$provider_state" ]]; then
    retry gc iam workload-identity-pools providers create-oidc "$GITHUB_PROVIDER_ID" --location=global \
      --workload-identity-pool="$GITHUB_POOL_ID" --display-name="frapplive/Frapp" \
      --issuer-uri="https://token.actions.githubusercontent.com" \
      --attribute-mapping="$mapping" --attribute-condition="$condition"
  else
    if [[ "$provider_state" == "DELETED" ]]; then
      gc iam workload-identity-pools providers undelete "$GITHUB_PROVIDER_ID" --location=global \
        --workload-identity-pool="$GITHUB_POOL_ID"
    fi
    gc iam workload-identity-pools providers update-oidc "$GITHUB_PROVIDER_ID" --location=global \
      --workload-identity-pool="$GITHUB_POOL_ID" \
      --attribute-mapping="$mapping" --attribute-condition="$condition"
  fi
  GITHUB_POOL_PRINCIPAL="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$GITHUB_POOL_ID/attribute.environment/$environment"
  GITHUB_IDENTITY_PROVIDER="projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$GITHUB_POOL_ID/providers/$GITHUB_PROVIDER_ID"
}

# Infisical Cloud (US, app.infisical.com) signs in as this account and acts as
# one of ours. Infisical ties the account it acts as to one Infisical
# organization by the name suffix; see Infisical's
# docs/integrations/app-connections/gcp.mdx.
INFISICAL_PRINCIPAL="infisical-us@infisical-us.iam.gserviceaccount.com"
# Infisical's Google Workspace customer, which the organization's Domain
# restricted sharing rule has to admit before a grant can name the account
# above (frapp-internal/services/cloud-run-setup.mdx, found 2026-11-16).
INFISICAL_CUSTOMER_ID="C03rsjmyl"

# Prints the name Infisical requires for the account its sync acts as: it
# must end with the first two parts of the Infisical organization's id.
# Usage: infisical_sa_name <option-name> <infisical-org-uuid>
infisical_sa_name() {
  if [[ ! "$2" =~ ^([0-9a-f]{8})-([0-9a-f]{4})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
    echo "$1 must be the organization's UUID, as Infisical shows it." >&2
    return 2
  fi
  echo "infisical-${BASH_REMATCH[1]}-${BASH_REMATCH[2]}"
}

# Makes the account Infisical's Secret Manager sync acts as in $PROJECT_ID and
# lets Infisical act as it. Sets INFISICAL_SA. <attempts> is how often the
# last grant is tried: more than one when the caller has just changed the
# sharing rule, which takes a couple of minutes to apply.
# Usage: ensure_infisical_sync_account <account-name> [<attempts>]
ensure_infisical_sync_account() {
  local name="$1" attempts="${2:-1}"
  INFISICAL_SA="$name@$PROJECT_ID.iam.gserviceaccount.com"
  ensure_sa "$name" "Infisical Secret Manager sync"
  # Secret Manager Admin, as Infisical's Secret Sync setup asks: the sync
  # creates, updates and deletes secrets, and imports existing ones. It can
  # therefore also read this project's values.
  project_role "serviceAccount:$INFISICAL_SA" roles/secretmanager.admin
  # Infisical lists a project for a sync only after checking that Secret
  # Manager is on there, which reads the project's services. Without this the
  # sync's project list is empty (2026-11-16).
  project_role "serviceAccount:$INFISICAL_SA" roles/serviceusage.serviceUsageViewer
  if ! retry_n "$attempts" gc iam service-accounts add-iam-policy-binding "$INFISICAL_SA"     --member="serviceAccount:$INFISICAL_PRINCIPAL" --role=roles/iam.serviceAccountTokenCreator >/dev/null; then
    echo "Google refused to let Infisical act as $name." >&2
    echo "If the error says the principal doesn't belong to a permitted customer, the sharing policy" >&2
    echo "(iam.allowedPolicyMemberDomains) on $PROJECT_ID does not admit Infisical's customer ID" >&2
    echo "($INFISICAL_CUSTOMER_ID) yet. Read it with:" >&2
    echo "  gcloud org-policies describe iam.allowedPolicyMemberDomains --project=$PROJECT_ID --effective" >&2
    echo "A change to it takes a few minutes to apply, so running this script again is the first thing" >&2
    echo "to try. The policy is set per project: frapp-internal/services/google-cloud.mdx says where." >&2
    exit 1
  fi
}

# One email notification channel, found by its display name, so a rerun moves
# it to a new address instead of making a second. Sets CHANNEL.
# Usage: ensure_email_channel <display-name> <description> <email>
ensure_email_channel() {
  local name="$1" description="$2" email="$3"
  CHANNEL="$(gc beta monitoring channels list --filter="displayName=\"$name\"" --format='value(name)' | head -n 1)"
  if [[ -z "$CHANNEL" ]]; then
    CHANNEL="$(gc beta monitoring channels create --display-name="$name" --type=email \
      --description="$description" \
      --channel-labels="email_address=$email" --format='value(name)')"
  else
    gc beta monitoring channels update "$CHANNEL" --update-channel-labels="email_address=$email" >/dev/null
  fi
  echo "$CHANNEL"
}

# An HTTPS uptime check every minute from Google's checker regions, with the
# certificate validated, found by its display name. Sets UPTIME and CHECK_ID.
# Usage: ensure_uptime_check <display-name> <host> <path>
ensure_uptime_check() {
  local name="$1" host="$2" path="$3" checked_host
  local period=1   # minutes
  local timeout=10 # seconds
  UPTIME="$(gc monitoring uptime list-configs --filter="displayName=\"$name\"" --format='value(name)' | head -n 1)"
  # A check's host can't be changed in place, so one watching another host is
  # replaced.
  if [[ -n "$UPTIME" ]]; then
    checked_host="$(gc monitoring uptime describe "${UPTIME##*/}" --format='value(monitoredResource.labels.host)')"
    if [[ "$checked_host" != "$host" ]]; then
      echo "The check watches $checked_host; replacing it."
      gc monitoring uptime delete "${UPTIME##*/}" >/dev/null
      UPTIME=""
    fi
  fi
  if [[ -z "$UPTIME" ]]; then
    UPTIME="$(gc monitoring uptime create "$name" --resource-type=uptime-url \
      --resource-labels="host=$host,project_id=$PROJECT_ID" --protocol=https --port=443 --path="$path" \
      --validate-ssl=true --status-classes=2xx --period="$period" --timeout="$timeout" --format='value(name)')"
  else
    gc monitoring uptime update "${UPTIME##*/}" --port=443 --path="$path" \
      --validate-ssl=true --set-status-classes=2xx --period="$period" --timeout="$timeout" >/dev/null
  fi
  CHECK_ID="${UPTIME##*/}"
  echo "$UPTIME"
}

# The API project's one email channel: observability.sh makes it, and every
# alert there uses it.
API_ALERT_CHANNEL="Frapp alerts"

# Creates or updates a metric that counts the log lines a filter matches.
# Usage: ensure_log_metric <name> <description> <filter>
ensure_log_metric() {
  if exists logging metrics describe "$1"; then
    gc logging metrics update "$1" --log-filter="$3" >/dev/null
  else
    gc logging metrics create "$1" --description="$2" --log-filter="$3"
  fi
}

# Writes $WORK/<file>: an alert policy that emails $CHANNEL when the condition
# on stdin, as JSON, is met. An open incident closes when the condition is no
# longer met, or by itself after a day. The caller sets WORK and CHANNEL.
# Usage: write_policy <file> <policy-name> <documentation> <<<"$condition"
write_policy() {
  CHANNEL="$CHANNEL" python3 -c '
import json, os, sys

path, name, documentation = sys.argv[1:4]
body = {
    "displayName": name,
    "combiner": "OR",
    "enabled": True,
    "notificationChannels": [os.environ["CHANNEL"]],
    "documentation": {"mimeType": "text/markdown", "content": documentation},
    "alertStrategy": {"autoClose": "86400s"},
    "conditions": [json.load(sys.stdin)],
}
with open(path, "w") as f:
    json.dump(body, f, indent=2)' "$WORK/$1" "$2" "$3"
}

# Writes $WORK/<file>: the alert policy that emails $CHANNEL when the uptime
# check $CHECK_ID has failed from more than one of Google's checker regions
# for a minute. The one definition of "not answering" for every Frapp service;
# the caller sets WORK, CHANNEL and CHECK_ID.
# Usage: write_uptime_policy <file> <policy-name> <condition-name> <documentation>
write_uptime_policy() {
  write_policy "$1" "$2" "$4" <<JSON
{
  "displayName": "$3",
  "conditionThreshold": {
    "filter": "metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND resource.type=\"uptime_url\" AND metric.label.check_id=\"$CHECK_ID\"",
    "aggregations": [
      {
        "alignmentPeriod": "1200s",
        "perSeriesAligner": "ALIGN_NEXT_OLDER",
        "crossSeriesReducer": "REDUCE_COUNT_FALSE",
        "groupByFields": ["resource.label.*"]
      }
    ],
    "comparison": "COMPARISON_GT",
    "thresholdValue": 1,
    "duration": "60s",
    "trigger": {"count": 1}
  }
}
JSON
}

# Creates the policy in $WORK/<file>, or updates the policy of the same
# display name. A log-based metric made a moment ago can take a minute to be
# accepted, so a create refused over that metric is retried; any other refusal
# stops the script with Google's message. The caller sets WORK.
# Usage: apply_policy <file>
apply_policy() {
  local file="$1" display existing tries=0
  display="$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["displayName"])' "$WORK/$file")"
  existing="$(gc monitoring policies list --filter="displayName=\"$display\"" --format='value(name)' | head -n 1)"
  if [[ -n "$existing" ]]; then
    gc monitoring policies update "$existing" --policy-from-file="$WORK/$file" >/dev/null
    echo "updated: $display"
    return
  fi
  until gc monitoring policies create --policy-from-file="$WORK/$file" >/dev/null 2>"$WORK/create.err"; do
    cat "$WORK/create.err" >&2
    if ! grep -q "logging.googleapis.com/user/" "$WORK/create.err"; then
      exit 1
    fi
    tries=$((tries + 1))
    if [[ $tries -ge 5 ]]; then
      echo "Google still doesn't know the new log metric after 5 tries. Run this script again in a few minutes." >&2
      exit 1
    fi
    echo "Google refused \"$display\"; retrying in 30 seconds."
    sleep 30
  done
  echo "created: $display"
}

# The lake's BigQuery (scripts/gcp/lake.sh). Every one of its datasets is in
# the US multi-region, and a query has to say so.
lake_bq() { bq --headless --quiet --project_id="$PROJECT_ID" --location=US "$@"; }

LAKE_SCHEDULE_NAME="Frapp lake, hourly"
# Prints the name of the scheduled query that runs the lake, or nothing.
lake_schedule() {
  lake_bq ls --transfer_config --transfer_location=us --format=json | python3 -c '
import json, sys
found = sys.stdin.read().strip() or "[]"
print(next((c["name"] for c in json.loads(found) if c.get("displayName") == sys.argv[1]), ""))' "$LAKE_SCHEDULE_NAME"
}
