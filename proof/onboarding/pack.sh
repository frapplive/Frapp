#!/usr/bin/env bash
# Throwaway, never merged: this tree's JavaScript in the kept iPhone app, compiled as a store build's is. Runs on Linux.
#   pack.sh <name> <words that must be in it>   ->  packed/<name>.tgz
set -euo pipefail
to="$RUNNER_TEMP/$1"; mkdir -p "$to" packed; tar -xzf ios-app/app.tgz -C "$to"
app="$(ls -d "$to"/*.app | head -n 1)"; root="$PWD"
hermesc="$root/node_modules/hermes-compiler/hermesc/linux64-bin/hermesc"; chmod +x "$hermesc"
( cd apps/mobile
  npx expo export:embed --platform ios --dev false --minify false --reset-cache \
    --entry-file "$(node -p "require.resolve('expo-router/entry')")" --bundle-output "$to/main.js" --assets-dest "$app"
  "$hermesc" -emit-binary -max-diagnostic-width=80 -O -out "$app/main.jsbundle" "$to/main.js" 2>/dev/null )
ls -l "$to/main.js" "$app/main.jsbundle"; grep -c "$2" "$to/main.js"
tar -czf "packed/$1.tgz" -C "$to" "$(basename "$app")"; ls -l packed
