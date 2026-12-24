#!/usr/bin/env bash
# Throwaway, never merged: this tree's JavaScript in the kept app, compiled as a store build's is.
#   pack.sh <folder under RUNNER_TEMP> <words that must be in it>
set -euo pipefail
to="$RUNNER_TEMP/$1"; mkdir -p "$to"; tar -xzf ios-app/app.tgz -C "$to"
app="$(ls -d "$to"/*.app | head -n 1)"; echo "$app" > "$to/app-path"
hermesc="$PWD/node_modules/hermes-compiler/hermesc/osx-bin/hermesc"; chmod +x "$hermesc"
cd apps/mobile
npx expo export:embed --platform ios --dev false --minify false --reset-cache \
  --entry-file "$(node -p "require.resolve('expo-router/entry')")" --bundle-output "$to/main.js" --assets-dest "$app"
"$hermesc" -emit-binary -max-diagnostic-width=80 -O -out "$app/main.jsbundle" "$to/main.js"
ls -l "$to/main.js" "$app/main.jsbundle"; grep -c "$2" "$to/main.js"
