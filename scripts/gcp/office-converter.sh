#!/usr/bin/env bash
#
# What the Office converter (#3889) needs before a deploy can put it on Google
# Cloud: Word, Excel and PowerPoint files become PDFs on a small service of
# their own, so members can open them in Frapp.
#
# Run it once in Cloud Shell, signed in as an owner of the
# frapp.live organization, after scripts/gcp/bootstrap.sh:
#
#   bash scripts/gcp/office-converter.sh production <project-id>
#
# It is safe to run again: every step looks for what it would create first.
# The next Deploy production builds the converter and starts using it
# (scripts/ci/deploy-office-converter.mjs).
#
# What it makes, all named `frapp-office`:
#   - the account the converter runs as, with no role on anything;
#   - a network with no way out. A member's file is opened by LibreOffice, so
#     a file made to attack it must find nothing to reach: there is no Cloud
#     NAT, so nothing leaves for the internet, no Private Google Access, so no
#     Google service answers, and a firewall rule that refuses every
#     connection out;
#   - leave for `frapp-deployer` (what GitHub Actions signs in as) to run
#     something as that account.
#
# None of these costs anything.

set -euo pipefail

# shellcheck source=scripts/gcp/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

usage() {
  echo "usage: bash scripts/gcp/office-converter.sh production <project-id>" >&2
  exit 2
}

[[ $# -eq 2 ]] || usage
ENVIRONMENT="$1"
PROJECT_ID="$2"
case "$ENVIRONMENT" in
  production) REGION="$GCP_PRODUCTION_REGION" ;;
  *) usage ;;
esac
NAME="$OFFICE_CONVERTER_NAME"
OFFICE_SA="$NAME@$PROJECT_ID.iam.gserviceaccount.com"
DEPLOYER_SA="frapp-deployer@$PROJECT_ID.iam.gserviceaccount.com"

require_project "$ENVIRONMENT"
if ! exists iam service-accounts describe "$DEPLOYER_SA"; then
  echo "There is no $DEPLOYER_SA yet. Run scripts/gcp/bootstrap.sh for $ENVIRONMENT first." >&2
  exit 1
fi

step "Turning on Compute Engine, which networks belong to"
gc services enable compute.googleapis.com

step "Network $NAME, with no way out"
if ! exists compute networks describe "$NAME"; then
  gc compute networks create "$NAME" --subnet-mode=custom \
    --description="The Office converter's (#3889). No way out: never add a NAT or a route."
fi
# /26 is the smallest Cloud Run takes.
if ! exists compute networks subnets describe "$NAME" --region="$REGION"; then
  gc compute networks subnets create "$NAME" --network="$NAME" --region="$REGION" --range=10.80.0.0/26
fi
if ! exists compute firewall-rules describe "$NAME-no-way-out"; then
  gc compute firewall-rules create "$NAME-no-way-out" --network="$NAME" \
    --direction=EGRESS --action=DENY --rules=all --destination-ranges=0.0.0.0/0 --priority=1
fi

step "The account it runs as: $OFFICE_SA"
ensure_sa "$NAME" "Office converter"

# Last: this is what a deploy looks for, so it finds everything above in place.
step "A deploy may run it: $DEPLOYER_SA"
retry gc iam service-accounts add-iam-policy-binding "$OFFICE_SA" \
  --member="serviceAccount:$DEPLOYER_SA" --role=roles/iam.serviceAccountUser >/dev/null

step "Done. Paste this block back into the chat (none of it is secret):"
cat <<DONE
environment:  $ENVIRONMENT
network:      $(gc compute networks subnets describe "$NAME" --region="$REGION" --format='value(name,ipCidrRange,privateIpGoogleAccess)')
firewall:     $(gc compute firewall-rules describe "$NAME-no-way-out" --format='value(name,direction,destinationRanges)')
account:      $OFFICE_SA
DONE
