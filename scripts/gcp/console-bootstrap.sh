#!/usr/bin/env bash
#
# One-time setup of the developer console's own Google Cloud project and its
# one machine (#6610, epic #6608).
#
# Run it in Cloud Shell, signed in as an owner of the frapp.live organization:
#
#   bash scripts/gcp/console-bootstrap.sh
#
# Options: --project-id <id> when `frapp-console` is taken (project ids are
# unique across all of Google Cloud), --billing-account <id> when the
# organization's billing account is no longer the one named below,
# --infisical-org-id <uuid> (Infisical > Organization Settings) to set up the
# identity Infisical's Secret Manager sync acts as, and --alert-email
# <address> to be emailed when the console stops answering. The address is
# an argument, not a constant here, because the repository is public.
#
# It is safe to run again: every step looks for what it would create first.
# Nothing here holds a secret, and it creates no service account keys.
#
# The console serves staging and production, so it lives in neither: it gets
# its own project in the Common folder, and this script grants nothing in the
# nonprod or prod project. Its last step looks for a console identity among
# the project, folder and organization grants that apply to those two
# projects and stops if it finds one. It cannot see a grant made on a single
# resource inside them (one secret, bucket or service account).
#
# What it sets up:
#   - the project, in the Common folder, linked to the billing account;
#   - the Google services the machine and its deploys use;
#   - a project-level rule that lets this one machine, and no other, have a
#     public address (the organization blocks them by default);
#   - a network of its own with two ways in: HTTPS on 443 from anywhere, and
#     SSH on 22 only from Google's Identity-Aware Proxy, which checks a
#     frapp.live sign-in first. Nothing else is reachable;
#   - a reserved public address, so the console's DNS record never moves;
#   - `console-runtime`, the identity the machine runs as: it reads this
#     project's Secret Manager values, writes logs and metrics, reads
#     releases and writes backups;
#   - the machine: e2-medium, Ubuntu 24.04 LTS, 20 GB disk, Secure Boot,
#     sign-in through OS Login only (no SSH keys in metadata). It comes up
#     blank; nothing listens on 443 until the console is installed on it;
#   - two private buckets: releases (what a deploy publishes and the machine
#     fetches) and backups (the nightly copy of the console's database). A
#     backup is deleted after 30 days and stays recoverable for 7 more, and
#     the machine cannot shorten either, so a mistake or a break-in there
#     cannot erase the backups at once;
#   - `console-deployer`, the identity a GitHub Actions deploy acts as, which
#     may write to the releases bucket and nothing else;
#   - a workload identity pool that lets GitHub sign in as `console-deployer`
#     with no stored key, only from frapplive/Frapp, only from a job in the
#     `console` GitHub environment, and only when that job runs on `main`.
#   - with --infisical-org-id, `infisical-<org id prefix>`, the identity
#     Infisical Cloud's sync acts as to copy the console's own Infisical
#     project into this project's Secret Manager, and a project-level
#     addition to the organization's sharing rule that admits Infisical's
#     account here and nowhere else. The console's values live in an
#     Infisical project of their own, so this sync carries nothing of
#     staging's or production's.
#   - with --alert-email, an uptime check on https://console.frapp.live/healthz
#     every minute from Google's checker regions, and one alert policy that
#     emails that address when the check fails from more than one of them:
#     the machine is down, the console is not running, or it cannot reach its
#     database. Email is the pager (docs/ops/alert-routing.md).
#
# Why this shape, with prices: the epic's 2026-12-04 decisions. The region is
# us-east1, the cheapest eastern region for this machine type, a few
# milliseconds from the console's Supabase database in AWS us-east-1.

set -euo pipefail

# shellcheck source=scripts/gcp/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

# The organization's Common folder and its one billing account, both recorded
# in docs/ops/deployment/google-cloud.md. Neither is a secret.
COMMON_FOLDER_ID="575917033023"
BILLING_ACCOUNT="0192F1-ED549B-AD9589"
PROJECT_ID="frapp-console"
PROJECT_DISPLAY_NAME="console"
REGION="us-east1"
ZONE="us-east1-b"
NETWORK="console"
SUBNET="console-$REGION"
SUBNET_RANGE="10.10.0.0/24"
MACHINE="console"
MACHINE_TYPE="e2-medium"
NETWORK_TAG="console"
ADDRESS="console"
RUNTIME_SA_NAME="console-runtime"
DEPLOYER_SA_NAME="console-deployer"
GITHUB_ENVIRONMENT="console"
# The name people reach the console by; `console.host` in
# .github/environments.json, and a test holds the two equal.
CONSOLE_HOST="console.frapp.live"
ALERT_CHANNEL_NAME="Frapp console alerts"
UPTIME_NAME="Frapp console /healthz"
BACKUP_DAYS=30
BACKUP_RECOVERY="7d"
# Every address Identity-Aware Proxy forwards TCP from, per
# https://cloud.google.com/iap/docs/using-tcp-forwarding (read 2026-12-04).
IAP_RANGE="35.235.240.0/20"

INFISICAL_ORG_ID=""
ALERT_EMAIL=""

usage() {
  echo "usage: bash scripts/gcp/console-bootstrap.sh [--project-id <id>] [--billing-account <id>] [--infisical-org-id <uuid>] [--alert-email <address>]" >&2
  exit 2
}

while [[ $# -gt 0 ]]; do
  [[ $# -ge 2 && -n "$2" ]] || usage
  case "$1" in
    --project-id) PROJECT_ID="$2" ;;
    --billing-account) BILLING_ACCOUNT="$2" ;;
    --infisical-org-id) INFISICAL_ORG_ID="$2" ;;
    --alert-email) ALERT_EMAIL="$2" ;;
    *) usage ;;
  esac
  shift 2
done

INFISICAL_SA_NAME=""
if [[ -n "$INFISICAL_ORG_ID" ]]; then
  INFISICAL_SA_NAME="$(infisical_sa_name --infisical-org-id "$INFISICAL_ORG_ID")" || exit 2
fi

if [[ -n "$ALERT_EMAIL" && ! "$ALERT_EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]]; then
  echo "\"$ALERT_EMAIL\" doesn't look like an email address." >&2
  exit 2
fi

RELEASES_BUCKET="gs://$PROJECT_ID-releases"
BACKUPS_BUCKET="gs://$PROJECT_ID-backups"
RUNTIME_SA="$RUNTIME_SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"
DEPLOYER_SA="$DEPLOYER_SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"

step "Project $PROJECT_ID in the Common folder"
if ! gcloud projects describe "$PROJECT_ID" >/dev/null 2>&1; then
  if ! gcloud projects create "$PROJECT_ID" --folder="$COMMON_FOLDER_ID" --name="$PROJECT_DISPLAY_NAME" --quiet; then
    echo "Could not create $PROJECT_ID. If the error says the id is already in use, another Google Cloud" >&2
    echo "customer has it: run this again with --project-id frapp-console-<a few letters or digits>." >&2
    exit 1
  fi
fi
# A project that is not directly in the Common folder is not the console's:
# refuse it, so a mistyped id can never point this script at nonprod or prod.
PROJECT_PARENT="$(gcloud projects describe "$PROJECT_ID" --format='value(parent.id)')"
if [[ "$PROJECT_PARENT" != "$COMMON_FOLDER_ID" ]]; then
  echo "Project $PROJECT_ID sits under ${PROJECT_PARENT:-nothing}, not the Common folder ($COMMON_FOLDER_ID). Refusing to use it for the console." >&2
  exit 1
fi
# The Common folder also holds the sign-in, Firebase and logging projects.
# Only a project named for the console is the console's, so --project-id can
# never turn one of those into it.
PROJECT_NAME="$(gcloud projects describe "$PROJECT_ID" --format='value(name)')"
if [[ "$PROJECT_NAME" != "$PROJECT_DISPLAY_NAME" ]]; then
  echo "Project $PROJECT_ID is named \"$PROJECT_NAME\", not \"$PROJECT_DISPLAY_NAME\". Refusing to use it for the console." >&2
  exit 1
fi
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"

step "Billing"
BILLING_ENABLED="$(gcloud billing projects describe "$PROJECT_ID" --format='value(billingEnabled)')"
if [[ "$BILLING_ENABLED" != "True" ]]; then
  if ! gcloud billing projects link "$PROJECT_ID" --billing-account="$BILLING_ACCOUNT" --quiet >/dev/null; then
    echo "Could not link $PROJECT_ID to billing account $BILLING_ACCOUNT." >&2
    echo "If the error mentions a quota, the account has reached its limit of linked projects: Google's" >&2
    echo "error text carries the link to ask for more. If the account id changed, pass --billing-account." >&2
    exit 1
  fi
fi
echo "\"$PROJECT_DISPLAY_NAME\", project number $PROJECT_NUMBER, billing enabled, region $REGION"

step "Turning on the Google services the machine and its deploys use"
gc services enable \
  compute.googleapis.com \
  iap.googleapis.com \
  oslogin.googleapis.com \
  secretmanager.googleapis.com \
  storage.googleapis.com \
  iam.googleapis.com \
  iamcredentials.googleapis.com \
  sts.googleapis.com \
  cloudresourcemanager.googleapis.com \
  serviceusage.googleapis.com \
  orgpolicy.googleapis.com \
  logging.googleapis.com \
  monitoring.googleapis.com

step "Only this one machine may have a public address"
# The organization refuses public addresses on machines
# (compute.vmExternalIpAccess). A project-level policy replaces the
# organization's for this project, and its allowed list names one machine, so
# any other machine made here later still gets none. The org-policy service
# has to be on in the project the call is billed to, hence --billing-project.
EXTERNAL_IP_POLICY="$(mktemp)"
cat >"$EXTERNAL_IP_POLICY" <<YAML
name: projects/$PROJECT_ID/policies/compute.vmExternalIpAccess
spec:
  rules:
  - values:
      allowedValues:
      - projects/$PROJECT_ID/zones/$ZONE/instances/$MACHINE
YAML
retry gcloud org-policies set-policy "$EXTERNAL_IP_POLICY" --billing-project="$PROJECT_ID" --quiet >/dev/null
rm -f "$EXTERNAL_IP_POLICY"

step "Network $NETWORK: HTTPS from anywhere, SSH only through Identity-Aware Proxy"
if ! exists compute networks describe "$NETWORK"; then
  gc compute networks create "$NETWORK" --subnet-mode=custom
fi
if ! exists compute networks subnets describe "$SUBNET" --region="$REGION"; then
  gc compute networks subnets create "$SUBNET" --network="$NETWORK" --region="$REGION" --range="$SUBNET_RANGE"
fi
# A network made this way lets nothing in until a rule says so.
if ! exists compute firewall-rules describe console-allow-https; then
  gc compute firewall-rules create console-allow-https --network="$NETWORK" \
    --direction=INGRESS --action=ALLOW --rules=tcp:443 --source-ranges=0.0.0.0/0 \
    --target-tags="$NETWORK_TAG" --description="The console's front door"
fi
if ! exists compute firewall-rules describe console-allow-iap-ssh; then
  gc compute firewall-rules create console-allow-iap-ssh --network="$NETWORK" \
    --direction=INGRESS --action=ALLOW --rules=tcp:22 --source-ranges="$IAP_RANGE" \
    --target-tags="$NETWORK_TAG" --description="SSH through Identity-Aware Proxy only"
fi

step "Reserved public address $ADDRESS"
if ! exists compute addresses describe "$ADDRESS" --region="$REGION"; then
  gc compute addresses create "$ADDRESS" --region="$REGION" \
    --description="console.frapp.live points here"
fi
PUBLIC_ADDRESS="$(gc compute addresses describe "$ADDRESS" --region="$REGION" --format='value(address)')"

step "Service accounts"
ensure_sa "$RUNTIME_SA_NAME" "Console (runs on the machine)"
ensure_sa "$DEPLOYER_SA_NAME" "GitHub Actions console deploys"

step "What the machine may do: read this project's secrets, write logs and metrics"
project_role "serviceAccount:$RUNTIME_SA" roles/secretmanager.secretAccessor
project_role "serviceAccount:$RUNTIME_SA" roles/logging.logWriter
project_role "serviceAccount:$RUNTIME_SA" roles/monitoring.metricWriter

step "Machine $MACHINE ($MACHINE_TYPE, Ubuntu 24.04 LTS) in $ZONE"
if ! exists compute instances describe "$MACHINE" --zone="$ZONE"; then
  echo "  (the public-address rule above can take a couple of minutes to apply; this step retries for three)"
  # enable-oslogin: sign-in follows IAM, so a frapp.live account's access is
  # granted and removed in one place. block-project-ssh-keys: no key pasted
  # into metadata can open the machine. The cloud-platform scope lets the
  # machine's roles above decide what it may do.
  retry_n 18 gc compute instances create "$MACHINE" --zone="$ZONE" --machine-type="$MACHINE_TYPE" \
    --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
    --boot-disk-size=20GB --boot-disk-type=pd-balanced \
    --subnet="$SUBNET" --address="$PUBLIC_ADDRESS" --tags="$NETWORK_TAG" \
    --service-account="$RUNTIME_SA" --scopes=cloud-platform \
    --metadata=enable-oslogin=TRUE,block-project-ssh-keys=TRUE \
    --shielded-secure-boot --shielded-vtpm --shielded-integrity-monitoring \
    --deletion-protection
fi

step "Private buckets $RELEASES_BUCKET and $BACKUPS_BUCKET"
ensure_private_bucket "$RELEASES_BUCKET" "$REGION"
ensure_private_bucket "$BACKUPS_BUCKET" "$REGION"
# A backup is deleted at $BACKUP_DAYS days. Soft delete then keeps it
# recoverable for $BACKUP_RECOVERY, set here rather than left to Google's
# default so the window is known. The machine's role below can delete a
# backup but cannot change either setting, so inside that window it cannot
# make one unrecoverable.
BACKUP_LIFECYCLE="$(mktemp)"
cat >"$BACKUP_LIFECYCLE" <<JSON
{"rule": [{"action": {"type": "Delete"}, "condition": {"age": $BACKUP_DAYS}}]}
JSON
gc storage buckets update "$BACKUPS_BUCKET" --lifecycle-file="$BACKUP_LIFECYCLE" \
  --soft-delete-duration="$BACKUP_RECOVERY" >/dev/null
rm -f "$BACKUP_LIFECYCLE"

step "The machine may fetch releases and write backups"
retry gc storage buckets add-iam-policy-binding "$RELEASES_BUCKET" \
  --member="serviceAccount:$RUNTIME_SA" --role=roles/storage.objectViewer >/dev/null
retry gc storage buckets add-iam-policy-binding "$BACKUPS_BUCKET" \
  --member="serviceAccount:$RUNTIME_SA" --role=roles/storage.objectAdmin >/dev/null

step "A deploy may publish releases, and nothing else: $DEPLOYER_SA"
retry gc storage buckets add-iam-policy-binding "$RELEASES_BUCKET" \
  --member="serviceAccount:$DEPLOYER_SA" --role=roles/storage.objectAdmin >/dev/null

step "GitHub keyless sign-in (workload identity pool $GITHUB_POOL_ID)"
# The `console` GitHub environment does not exist yet, and GitHub would make
# it with no branch rule for the first job that names it, on any branch. The
# ref condition makes Google refuse every sign-in that is not a run on main,
# whatever the environment's own rules say.
ensure_github_sign_in "$GITHUB_ENVIRONMENT" "assertion.ref == 'refs/heads/main'"
retry gc iam service-accounts add-iam-policy-binding "$DEPLOYER_SA" \
  --member="$GITHUB_POOL_PRINCIPAL" --role=roles/iam.workloadIdentityUser >/dev/null

INFISICAL_SA=""
if [[ -n "$INFISICAL_SA_NAME" ]]; then
  step "Infisical's sync identity ($INFISICAL_SA_NAME)"
  # The organization admits only frapp.live accounts in a grant
  # (iam.allowedPolicyMemberDomains), so Infisical's own account is refused
  # until this project adds Infisical's customer to what it inherits. The
  # addition is this project's alone, as in the two API projects
  # (docs/ops/deployment/cloud-run.md), and it takes a couple of minutes to
  # apply, so the grant that needs it retries for three.
  SHARING_POLICY="$(mktemp)"
  cat >"$SHARING_POLICY" <<YAML
name: projects/$PROJECT_ID/policies/iam.allowedPolicyMemberDomains
spec:
  inheritFromParent: true
  rules:
  - values:
      allowedValues:
      - is:$INFISICAL_CUSTOMER_ID
YAML
  retry gcloud org-policies set-policy "$SHARING_POLICY" --billing-project="$PROJECT_ID" --quiet >/dev/null
  rm -f "$SHARING_POLICY"
  ensure_infisical_sync_account "$INFISICAL_SA_NAME" 18
fi

ALERTS="not set up (pass --alert-email)"
if [[ -n "$ALERT_EMAIL" ]]; then
  step "An email when https://$CONSOLE_HOST stops answering"
  ensure_email_channel "$ALERT_CHANNEL_NAME" "Every alert about the developer console (scripts/gcp/console-bootstrap.sh)" "$ALERT_EMAIL"
  # /healthz asks the database a question, so the check also fails when the
  # console is up but cannot reach its database.
  ensure_uptime_check "$UPTIME_NAME" "$CONSOLE_HOST" /healthz
  WORK="$(mktemp -d)"
  # The same condition as the API's uptime policy (scripts/gcp/observability.sh):
  # the check failing from more than one checker region for a minute. An open
  # incident closes when the check passes again, or by itself after a day.
  CHANNEL="$CHANNEL" CHECK_ID="$CHECK_ID" CONSOLE_HOST="$CONSOLE_HOST" PROJECT_ID="$PROJECT_ID" ZONE="$ZONE" MACHINE="$MACHINE" \
    python3 - "$WORK/uptime.json" <<'PY'
import json, os, sys

e = os.environ
body = {
    "displayName": "Frapp console: not answering",
    "combiner": "OR",
    "enabled": True,
    "notificationChannels": [e["CHANNEL"]],
    "documentation": {
        "mimeType": "text/markdown",
        "content": f"https://{e['CONSOLE_HOST']}/healthz has failed from more than one of Google's checker regions. "
        "The machine is down, the console is not running, or it cannot reach its database.\n\n"
        f"Project {e['PROJECT_ID']}, machine {e['MACHINE']} in {e['ZONE']}. "
        "Runbook: https://github.com/frapplive/Frapp/blob/main/docs/guides/developer-console.md#when-the-console-is-down",
    },
    "alertStrategy": {"autoClose": "86400s"},
    "conditions": [
        {
            "displayName": "/healthz failing",
            "conditionThreshold": {
                "filter": 'metric.type="monitoring.googleapis.com/uptime_check/check_passed" AND resource.type="uptime_url" '
                f'AND metric.label.check_id="{e["CHECK_ID"]}"',
                "aggregations": [
                    {
                        "alignmentPeriod": "1200s",
                        "perSeriesAligner": "ALIGN_NEXT_OLDER",
                        "crossSeriesReducer": "REDUCE_COUNT_FALSE",
                        "groupByFields": ["resource.label.*"],
                    }
                ],
                "comparison": "COMPARISON_GT",
                "thresholdValue": 1,
                "duration": "60s",
                "trigger": {"count": 1},
            },
        }
    ],
}
with open(sys.argv[1], "w") as f:
    json.dump(body, f, indent=2)
PY
  apply_policy uptime.json
  rm -rf "$WORK"
  # The address is left out: this block is pasted into chats and issues.
  ALERTS="an email when \"$UPTIME_NAME\" fails"
fi

step "Checking no console identity is granted anything on the staging or production project"
# A console identity with a role there could reach member data, which this
# project exists to prevent, so a hit stops the script. For each API project
# this reads every grant that applies to it at project, folder and
# organization level, and looks for the console's service accounts (by
# project id) and for its GitHub pool, default Compute Engine account and
# Google-managed agents (all named by project number).
# Not covered: a grant on one resource inside those projects (a single
# secret, bucket or service account), which these policies do not list.
#
# The API projects come from .github/environments.json through the reader
# every other script uses, so a new block in that file cannot change which
# projects are checked.
command -v node >/dev/null 2>&1 || {
  echo "node is needed to read the API projects from .github/environments.json. Cloud Shell has it." >&2
  exit 1
}
ENVIRONMENTS_LIB="$(cd "$(dirname "${BASH_SOURCE[0]}")/../ci/lib" && pwd)/environments.mjs"
API_PROJECTS="$(node --input-type=module -e '
  const { ENVIRONMENTS, providerIdsFor } = await import(process.argv[1]);
  for (const name of ENVIRONMENTS) console.log(providerIdsFor(name).gcpProjectId);
' "$ENVIRONMENTS_LIB")"
CONSOLE_IDENTITIES="@${PROJECT_ID}\\.iam\\.gserviceaccount\\.com|(^|[^0-9])${PROJECT_NUMBER}([^0-9]|\$)"
CROSS_PROJECT_GRANTS=""
for api_project in $API_PROJECTS; do
  # Every project has grants. A failed read, or output without any, means the
  # read did not return what this check expects, and "none found" would then
  # prove nothing.
  policies="$(gcloud projects get-ancestors-iam-policy "$api_project" --format=json || true)"
  if ! grep -q '"bindings"' <<<"$policies"; then
    echo "Could not read the grants that apply to $api_project, so the check could not run." >&2
    echo "Everything above is set up. Fix the error shown and run the script again to finish the check." >&2
    exit 1
  fi
  found="$(grep -E "$CONSOLE_IDENTITIES" <<<"$policies" || true)"
  if [[ -n "$found" ]]; then
    CROSS_PROJECT_GRANTS+="$api_project:"$'\n'"$found"$'\n'
  else
    echo "$api_project: none at project, folder or organization level"
  fi
done
if [[ -n "$CROSS_PROJECT_GRANTS" ]]; then
  echo "A console identity is granted something that applies to an API project. Find the role with" >&2
  echo "\`gcloud projects get-ancestors-iam-policy <project>\` and remove the grant:" >&2
  printf '%s' "$CROSS_PROJECT_GRANTS" >&2
  exit 1
fi

# Turning Compute Engine on can make a network named "default" whose rules
# admit SSH from anywhere. The machine is not on it, and this script neither
# uses nor removes it; the line below says whether it is there to clean up.
DEFAULT_NETWORK="absent"
if exists compute networks describe default; then DEFAULT_NETWORK="present (unused; safe to delete)"; fi

step "Done. Paste this block back into the chat (none of it is secret):"
cat <<EOF
gcpProjectId:       $PROJECT_ID
gcpProjectNumber:   $PROJECT_NUMBER
zone:               $ZONE
machine:            $MACHINE ($MACHINE_TYPE)
publicAddress:      $PUBLIC_ADDRESS
runtimeAccount:     $RUNTIME_SA
deployerAccount:    $DEPLOYER_SA
releasesBucket:     $RELEASES_BUCKET
backupsBucket:      $BACKUPS_BUCKET
identityProvider:   $GITHUB_IDENTITY_PROVIDER
infisicalAccount:   ${INFISICAL_SA:-not set up (pass --infisical-org-id)}
alerts:             $ALERTS
defaultNetwork:     $DEFAULT_NETWORK
EOF
