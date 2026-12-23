#!/usr/bin/env bash
# the films into the log, since a run's files can't be downloaded from here
set -uo pipefail
ff="$(node -p 'require("ffmpeg-static")')"
for d in out-*; do [ -f "$d/v.mp4" ] || continue
  "$ff" -loglevel error -y -i "$d/v.mp4" -an -vf "scale=400:-2" -c:v libx264 -preset slow -crf 26 -pix_fmt yuv420p "$d/film.mp4"
  echo "PIC $d/film.mp4"; base64 < "$d/film.mp4" | tr -d '\n' | fold -w 4000 | sed 's/^/B64 /'; echo; done
