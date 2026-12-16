#!/usr/bin/env bash
# Pull a Docker Hub image from two sources, so no CI job depends on Docker Hub alone (#8127).
#
#   bash scripts/ci/pull-image.sh <image>      e.g. pgvector/pgvector:pg17, node:24-alpine
#
# 1. Google's Docker Hub mirror (mirror.gcr.io), tried four times with the same waits
#    _deploy.yml uses for the API image's base (#6736): the mirror has its own shared quota
#    and answered 429 on 2026-12-01 and 2026-12-03.
# 2. Docker Hub itself, tried twice. On 2026-12-16 Docker Hub refused the runner's own
#    `githubactions` login and answered 429 for anonymous pulls, which knocked every PR out
#    of the merge queue (#8127).
#
# A copy from the mirror is tagged with the plain name, so later steps (`docker run`, a
# buildx driver image) use `<image>` as written and find it locally.
#
# PULL_IMAGE_MIRROR_DELAYS and PULL_IMAGE_HUB_DELAYS (seconds, space-separated) override the
# waits; the tests set them to zeros.
set -euo pipefail

image="${1:-}"
if [ -z "$image" ] || [ "$#" -ne 1 ]; then
  echo "usage: pull-image.sh <docker-hub-image>" >&2
  exit 2
fi

# A fully qualified Docker Hub name is the same image.
image="${image#docker.io/}"
image="${image#index.docker.io/}"

# A digest can't be a tag, so the mirror copy couldn't take the plain name.
if [[ "$image" == *@* ]]; then
  echo "::error::pull-image.sh takes a tag, not a digest: $image." >&2
  exit 2
fi

# Only Docker Hub names: a ref that names another registry has no mirror here.
first="${image%%/*}"
if [ "$first" != "$image" ] && { [[ "$first" == *.* ]] || [[ "$first" == *:* ]] || [ "$first" = localhost ]; }; then
  echo "::error::pull-image.sh takes a Docker Hub image; $image names another registry." >&2
  exit 2
fi

# Docker Hub's official images live under library/ (node:24-alpine is library/node).
if [[ "$image" == */* ]]; then
  mirror_ref="mirror.gcr.io/$image"
else
  mirror_ref="mirror.gcr.io/library/$image"
fi

read -r -a mirror_delays <<<"${PULL_IMAGE_MIRROR_DELAYS:-0 20 40 60}"
read -r -a hub_delays <<<"${PULL_IMAGE_HUB_DELAYS:-0 20}"

tries=0
for delay in "${mirror_delays[@]}"; do
  sleep "$delay"
  tries=$((tries + 1))
  if err="$(docker pull --quiet "$mirror_ref" 2>&1 >/dev/null)"; then
    docker tag "$mirror_ref" "$image"
    echo "Pulled $image from mirror.gcr.io."
    exit 0
  fi
  echo "::warning::mirror.gcr.io refused $image (waited ${delay}s before this try): ${err##*$'\n'}"
  # The mirror caches only what people pull; waiting won't make an uncached image appear.
  if grep -qiE 'manifest unknown|not found' <<<"$err"; then
    break
  fi
done

echo "::warning::mirror.gcr.io refused $image $tries times; pulling it from Docker Hub instead."
for delay in "${hub_delays[@]}"; do
  sleep "$delay"
  if docker pull --quiet "$image"; then
    echo "Pulled $image from Docker Hub."
    exit 0
  fi
  echo "::warning::Docker Hub refused $image (waited ${delay}s before this try)."
done

echo "::error::Neither mirror.gcr.io nor Docker Hub would serve $image."
exit 1
