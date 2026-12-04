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
# unique across all of Google Cloud), and --billing-account <id> when the
# organization's billing account is no longer the one named below.
#
# It is safe to run again: every step looks for what it would create first.
# Nothing here holds a secret, and it creates no service account keys.
#
# The console serves staging and production, so it lives in neither: it gets
# its own project in the Common folder, and nothing this script creates is
# granted a role in the nonprod or prod project. The last step checks that.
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
#     fetches) and backups (the nightly copy of the console's database, kept
#     30 days);
#   - `console-deployer`, the identity a GitHub Actions deploy acts as, which
#     may write to the releases bucket and nothing else;
#   - a workload identity pool that lets GitHub sign in as `console-deployer`
#     with no stored key, only from frapplive/Frapp and only from a job in
#     the `console` GitHub environment.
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
BACKUP_DAYS=30
# Every address Identity-Aware Proxy forwards TCP from, per
# https://cloud.google.com/iap/docs/using-tcp-forwarding (read 2026-12-04).
IAP_RANGE="35.235.240.0/20"

usage() {
  echo "usage: bash scripts/gcp/console-bootstrap.sh [--project-id <id>] [--billing-account <id>]" >&2
  exit 2
}

while [[ $# -gt 0 ]]; do
  [[ $# -ge 2 && -n "$2" ]] || usage
  case "$1" in
    --project-id) PROJECT_ID="$2" ;;
    --billing-account) BILLING_ACCOUNT="$2" ;;
    *) usage ;;
  esac
  shift 2
done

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
  RETRY_ATTEMPTS=18 retry gc compute instances create "$MACHINE" --zone="$ZONE" --machine-type="$MACHINE_TYPE" \
    --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
    --boot-disk-size=20GB --boot-disk-type=pd-balanced \
    --subnet="$SUBNET" --address="$PUBLIC_ADDRESS" --tags="$NETWORK_TAG" \
    --service-account="$RUNTIME_SA" --scopes=cloud-platform \
    --metadata=enable-oslogin=TRUE,block-project-ssh-keys=TRUE \
    --shielded-secure-boot --shielded-vtpm --shielded-integrity-monitoring \
    --deletion-protection
fi

ensure_bucket() {
  if ! exists storage buckets describe "$1"; then
    gc storage buckets create "$1" --location="$REGION" \
      --uniform-bucket-level-access --public-access-prevention
  fi
}

step "Private buckets $RELEASES_BUCKET and $BACKUPS_BUCKET"
ensure_bucket "$RELEASES_BUCKET"
ensure_bucket "$BACKUPS_BUCKET"
BACKUP_LIFECYCLE="$(mktemp)"
cat >"$BACKUP_LIFECYCLE" <<JSON
{"rule": [{"action": {"type": "Delete"}, "condition": {"age": $BACKUP_DAYS}}]}
JSON
gc storage buckets update "$BACKUPS_BUCKET" --lifecycle-file="$BACKUP_LIFECYCLE" >/dev/null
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
ensure_github_sign_in "$GITHUB_ENVIRONMENT"
retry gc iam service-accounts add-iam-policy-binding "$DEPLOYER_SA" \
  --member="$GITHUB_POOL_PRINCIPAL" --role=roles/iam.workloadIdentityUser >/dev/null

step "Checking the console's accounts hold no role in the staging or production project"
# The two API projects are named in .github/environments.json. A console
# account with a role there could reach member data, which this project
# exists to prevent, so a hit stops the script.
ENVIRONMENTS_FILE="$(dirname "${BASH_SOURCE[0]}")/../../.github/environments.json"
API_PROJECTS="$(sed -n 's/.*"projectId": *"\([^"]*\)".*/\1/p' "$ENVIRONMENTS_FILE")"
if [[ -z "$API_PROJECTS" ]]; then
  echo "Found no project ids in $ENVIRONMENTS_FILE, so the check could not run." >&2
  exit 1
fi
CROSS_PROJECT_GRANTS=""
for api_project in $API_PROJECTS; do
  # One "role member" line per grant; grep does the matching so the check
  # doesn't rest on gcloud's filter syntax.
  grants="$(gcloud projects get-iam-policy "$api_project" --flatten='bindings[].members' \
    --format='value(bindings.role,bindings.members)')"
  found="$(grep -F "@$PROJECT_ID.iam.gserviceaccount.com" <<<"$grants" || true)"
  if [[ -n "$found" ]]; then
    CROSS_PROJECT_GRANTS+="$api_project: $found"$'\n'
  else
    echo "$api_project: none"
  fi
done
if [[ -n "$CROSS_PROJECT_GRANTS" ]]; then
  echo "A console account holds a role outside the console project. Remove it:" >&2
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
defaultNetwork:     $DEFAULT_NETWORK
EOF
