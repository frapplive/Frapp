#!/usr/bin/env bash
#
# The Google account the weekly Google check asks Search Console as (#9329):
# .github/workflows/search-console.yml.
#
# Run it once in Cloud Shell, signed in as an owner of the
# frapp.live organization, after scripts/gcp/bootstrap.sh:
#
#   bash scripts/gcp/search-console.sh production <project-id>
#
# It is safe to run again: every step looks for what it would create first.
#
# `frapp-search` gets no role in the project and no key. What it may do comes
# from being a user of the Search Console property, which only a person can add:
# the last lines say how. A job signs in as it from GitHub's `automation`
# environment, through a provider of its own, so the deploy's sign-in still
# admits `production` alone.

set -euo pipefail

# shellcheck source=scripts/gcp/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

usage() {
  echo "usage: bash scripts/gcp/search-console.sh production <project-id>" >&2
  exit 2
}

[[ $# -eq 2 && "$1" == "production" ]] || usage
PROJECT_ID="$2"
SEARCH_SA_NAME="frapp-search"
SEARCH_SA="$SEARCH_SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"

require_project production
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"

step "Turning on the Search Console API and what the sign-in uses"
gc services enable searchconsole.googleapis.com iamcredentials.googleapis.com sts.googleapis.com

step "The account the check asks as: $SEARCH_SA"
ensure_sa "$SEARCH_SA_NAME" "Frapp Google Search check"

step "GitHub keyless sign-in for the automation environment"
ensure_github_sign_in automation "$GITHUB_AUTOMATION_PROVIDER_ID"
retry gc iam service-accounts add-iam-policy-binding "$SEARCH_SA" \
  --member="$GITHUB_POOL_PRINCIPAL" --role=roles/iam.workloadIdentityUser >/dev/null

step "Done here. Now let it into Search Console:"
cat <<DONE
1. Open https://search.google.com/search-console/users?resource_id=sc-domain:frapp.live
   (or: the frapp.live property > Settings > Users and permissions).
2. Press "Add user".
3. Email address: $SEARCH_SA
4. Permission: Full. The check submits the sitemaps, and Restricted can't.
5. Press "Add". The account is then in the list with "Full" beside it.
DONE
