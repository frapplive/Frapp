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
# from being an owner of the Search Console property, which it proves with a DNS
# record of its own: the script shows the record and waits for it. Search
# Console's "Add user" form isn't used, because it refuses a new service account
# with "email not found". An owner can add other owners, so only that workflow,
# as it is on main, can sign in as it. It has a provider of its own, so the
# deploy's sign-in still admits `production` alone.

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
DOMAIN="frapp.live"
SITE="{\"type\":\"INET_DOMAIN\",\"identifier\":\"$DOMAIN\"}"
VERIFICATION_API="https://www.googleapis.com/siteVerification/v1"
PROPERTY_URL="https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3A$DOMAIN"

# One call to Google. The token goes in on stdin, so it is never on a command
# line. Sets ANSWER to the reply; a refusal, or no reply, fails.
# Usage: call <token> <method> <url> [json-body]
call() {
  ANSWER="$(printf 'Authorization: Bearer %s\n' "$1" |
    curl -s --fail-with-body --max-time 30 -X "$2" -H @- -H "Content-Type: application/json" --data "${4:-}" "$3")"
}

# Prints one field of ANSWER, or nothing. Usage: answered <dotted.path>
answered() {
  python3 -c '
import json, sys
try:
    value = json.load(sys.stdin)
    for key in sys.argv[1].split("."):
        value = value[key]
    print(value)
except (KeyError, TypeError, ValueError):
    pass' "$1" <<<"$ANSWER"
}

# Says why Google refused the last call. Fails, so a caller can end with it.
refused() {
  local reason
  reason="$(answered error.message)"
  echo "  Google: ${reason:-${ANSWER:-no answer}}" >&2
  return 1
}

# Tries a call every 15 seconds for 10 minutes. A new permission can take Google
# 7 minutes or longer to apply
# (docs.cloud.google.com/iam/docs/access-change-propagation), and a new DNS
# record can take as long to reach it.
# Usage: keep_trying <function that ends in a call>
keep_trying() {
  local tries
  for ((tries = 1; tries <= 40; tries++)); do
    if "$@"; then return 0; fi
    if ((tries == 1)); then
      refused || echo "Google can take minutes over this. Trying every 15 seconds, for up to 10 minutes."
    fi
    sleep 15
  done
  refused || echo "Google still refuses. Run this again: it picks up where it stopped." >&2
  return 1
}

# Sets TOKEN: an hour of acting as the account, for these two APIs alone.
sign_in_as_account() {
  call "$(gcloud auth print-access-token)" POST \
    "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/$SEARCH_SA:generateAccessToken" \
    '{"scope":["https://www.googleapis.com/auth/siteverification.verify_only","https://www.googleapis.com/auth/webmasters"],"lifetime":"3600s"}' || return
  TOKEN="$(answered accessToken)"
}

# Sets RECORD: what Google wants in the DNS. It is the same on every run.
ask_for_record() {
  call "$TOKEN" POST "$VERIFICATION_API/token" "{\"site\":$SITE,\"verificationMethod\":\"DNS_TXT\"}" || return
  RECORD="$(answered token)"
}

# Fails until Google sees the record.
prove_domain() {
  call "$TOKEN" POST "$VERIFICATION_API/webResource?verificationMethod=DNS_TXT" "{\"site\":$SITE}"
}

# Google's API description spells the level SITE_OWNER, its documentation siteOwner.
is_owner() { call "$TOKEN" GET "$PROPERTY_URL" && [[ "$(answered permissionLevel)" == @(siteOwner|SITE_OWNER) ]]; }

# Owning the domain and having it in the account's Search Console are two things.
add_property() {
  call "$TOKEN" PUT "$PROPERTY_URL" || return
  is_owner
}

require_project production
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"

step "Turning on the Search Console APIs and what the sign-in uses"
gc services enable searchconsole.googleapis.com siteverification.googleapis.com iamcredentials.googleapis.com sts.googleapis.com

step "The account the check asks as: $SEARCH_SA"
ensure_sa "$SEARCH_SA_NAME" "Frapp Google Search check"

step "GitHub keyless sign-in for the weekly check"
ensure_github_sign_in automation "$GITHUB_AUTOMATION_PROVIDER_ID" search-console.yml
retry gc iam service-accounts add-iam-policy-binding "$SEARCH_SA" \
  --member="$GITHUB_POOL_PRINCIPAL" --role=roles/iam.workloadIdentityUser >/dev/null

# Proving the domain has to be done as the account itself. A run that stops
# early leaves this for the next one, so that one needn't wait for it again.
step "Letting you act as the account, to make it an owner of $DOMAIN in Search Console"
OPERATOR="user:$(gcloud config get-value account 2>/dev/null)"
retry gc iam service-accounts add-iam-policy-binding "$SEARCH_SA" \
  --member="$OPERATOR" --role=roles/iam.serviceAccountTokenCreator >/dev/null
keep_trying sign_in_as_account

if ! is_owner; then
  keep_trying ask_for_record
  step "Add this DNS record for $DOMAIN"
  cat <<ADD
In Squarespace: Domains > $DOMAIN > DNS > DNS Settings > Custom Records > Add record.

  Type: TXT
  Host: @
  Data: $RECORD

Your own google-site-verification record is there too. Leave it as it is, and
keep both: Google goes on checking them. If this one is there already, from an
earlier run, check it is exactly the same and go straight on.

ADD
  read -r -p "Press Enter once it is saved. " || true
  echo
  # The wait has no limit, and a sign-in lasts an hour.
  keep_trying sign_in_as_account
  keep_trying prove_domain || { echo "Check the record is saved exactly as shown above." >&2; exit 1; }
  keep_trying add_property
fi

retry gc iam service-accounts remove-iam-policy-binding "$SEARCH_SA" \
  --member="$OPERATOR" --role=roles/iam.serviceAccountTokenCreator >/dev/null

step "Done: $SEARCH_SA is an owner of $DOMAIN in Search Console"
