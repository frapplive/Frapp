# Sourced, not run: starts the disposable local Supabase stack
# (supabase-start-disposable.sh), reads its loopback URL and keys from
# `supabase status -o env`, masks the service-role key, and leaves `url`,
# `anon`, and `service` set for its caller.
#
# Callers: scripts/ci/demo-stack.sh (the web walks and phone emulator proof)
# and scripts/ci/api-integration-stack.sh (the API's live database tests).
# Every value is the local stack's own (`supabase status`), nothing from
# Infisical; the anon key is public by construction and the service key is
# masked.
#
# Sourced so the caller's `set -euo pipefail` applies and `url`/`anon`/`service`
# stay shell variables, never files a later step could upload.
# A job that started it earlier waits for that one here, and a second script in
# that job gets the same stack (background.sh).
bash scripts/ci/background.sh finish supabase bash scripts/ci/supabase-start-disposable.sh

status="$(supabase status -o env \
  --override-name api.url=SUPABASE_URL \
  --override-name auth.anon_key=SUPABASE_ANON_KEY \
  --override-name auth.service_role_key=SUPABASE_SERVICE_ROLE_KEY)"
# `|| true`: a missing name is reported below, not by `set -e` with no message.
value() { printf '%s\n' "$status" | grep "^$1=" | cut -d'"' -f2 || true; }
url="$(value SUPABASE_URL)"
anon="$(value SUPABASE_ANON_KEY)"
service="$(value SUPABASE_SERVICE_ROLE_KEY)"
for name in url anon service; do
  if [ -z "${!name}" ]; then
    echo "::error::supabase status gave no ${name}; is gotrue running?"
    exit 1
  fi
done
echo "::add-mask::${service}"
