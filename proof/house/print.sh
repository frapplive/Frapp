#!/usr/bin/env bash
# pictures into the log, since a run's files can't be downloaded from here
set -uo pipefail
ff="$(node -p 'require("ffmpeg-static")')"
for d in out-* out; do [ -d "$d" ] || continue; for f in "$d"/*.png; do [ -f "$f" ] || continue; "$ff" -loglevel error -y -i "$f" -vf scale=430:-2 -q:v 5 "${f%.png}.jpg"; done
  [ -f "$d/v.mp4" ] && "$ff" -loglevel error -y -i "$d/v.mp4" -vf "fps=5,scale=130:-2,tile=15x12" -frames:v 1 -q:v 5 "$d/sheet.jpg"
  # the first time the keyboard comes up, every frame
  [ -f "$d/v.mp4" ] && "$ff" -loglevel error -y -i "$d/v.mp4" -vf "fps=30,scale=130:-2,select='gt(scene,0.0)',tile=20x15" -frames:v 3 -q:v 6 "$d/fine-%d.jpg"
  for f in "$d"/*.jpg; do echo "PIC $f $(base64 < "$f" | tr -d '\n' | fold -w 4000 | wc -l | tr -d ' ')"; base64 < "$f" | tr -d '\n' | fold -w 4000 | sed 's/^/B64 /'; echo; done; done
