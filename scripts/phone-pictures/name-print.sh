#!/usr/bin/env bash
# Pictures into the log, since a run's files can't be downloaded from here.
set -uo pipefail
ff="$(node -p 'require("ffmpeg-static")')"
for d in out-*; do
  [ -d "$d" ] || continue
  mkdir -p "$d/print"
  while IFS= read -r f; do
    "$ff" -loglevel error -y -i "$f" -vf scale=430:-2 -q:v 4 "$d/print/$(basename "${f%.png}").jpg"
  done < <(find "$d" -name '*.png')
  [ -f "$d/v.mp4" ] && "$ff" -loglevel error -y -i "$d/v.mp4" -vf "fps=2,scale=130:-2,tile=15x12" -frames:v 1 -q:v 5 "$d/print/sheet.jpg"
  for f in "$d"/print/*.jpg; do
    [ -f "$f" ] || continue
    echo "PIC $d/$(basename "$f")"
    base64 < "$f" | tr -d '\n' | fold -w 4000 | sed 's/^/B64 /'; echo
  done
done
