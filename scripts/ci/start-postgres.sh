#!/usr/bin/env bash
# Start the pgvector Postgres that `pglite-migrations` and `console-machine` in ci.yml use,
# on localhost:5432 with user and password `postgres`, and wait until it accepts connections.
#
# These jobs used a `services:` container until #8127. A service container's image is pulled
# before any step from one source, with only a few seconds of retry, so Docker Hub's refusals
# on 2026-12-16 failed both jobs (pglite-migrations is required in the merge queue). This
# pulls the image through pull-image.sh (mirror.gcr.io first, Docker Hub second), then runs it.
set -euo pipefail

IMAGE="pgvector/pgvector:pg17"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

bash "$here/pull-image.sh" "$IMAGE"

docker run -d --name postgres \
  -e POSTGRES_PASSWORD=postgres \
  -p 5432:5432 \
  --health-cmd "pg_isready -U postgres" \
  --health-interval 2s \
  --health-timeout 5s \
  --health-retries 15 \
  "$IMAGE" >/dev/null

# The same budget the service container had: 15 health checks 2s apart, plus its start.
for _ in $(seq 1 40); do
  status="$(docker inspect --format '{{.State.Health.Status}}' postgres)"
  if [ "$status" = healthy ]; then
    echo "Postgres is up on localhost:5432."
    exit 0
  fi
  if [ "$status" = unhealthy ]; then
    break
  fi
  sleep 2
done

echo "::error::Postgres did not become healthy (last status: ${status:-unknown})."
docker logs postgres 2>&1 | tail -50
exit 1
