#!/usr/bin/env bash
# Builds the phone app for the iOS simulator, for the phone picture check
# (#8381): a Release build with no signing, packed as $RUNNER_TEMP/app-upload/app.tgz
# and unpacked at $RUNNER_TEMP/app/. Run from the repo root on a macOS runner.
#
# The built app is kept as an artifact named for what made it (the `phone-
# pictures` job's "Name the app" step): Expo's fingerprint of its native
# inputs, this file, the Xcode, and apps/mobile/targets/ (whose Swift the
# fingerprint doesn't read). Change how the app is built here, so the name
# changes with it and no run reuses an app built the old way.
set -euo pipefail
: "${RUNNER_TEMP:?}"

# One dropped download of a pod ends the install, so it is tried again.
(cd apps/mobile && npx expo prebuild --clean --platform ios --no-install)
for try in 1 2 3 4; do (cd apps/mobile/ios && pod install) && break; [ "$try" = 4 ] && exit 1; sleep 30; done

cd apps/mobile/ios
ws="$(ls -d *.xcworkspace | head -n 1)"
xcodebuild -workspace "$ws" -scheme "${ws%.xcworkspace}" -configuration Release \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath build CODE_SIGNING_ALLOWED=NO COMPILER_INDEX_STORE_ENABLE=NO \
  -jobs 3 ARCHS=x86_64 ONLY_ACTIVE_ARCH=NO -quiet build
app="$(ls -d "$PWD"/build/Build/Products/Release-iphonesimulator/*.app | head -n 1)"
mkdir -p "$RUNNER_TEMP/app" "$RUNNER_TEMP/app-upload"
cp -R "$app" "$RUNNER_TEMP/app/"
# An artifact keeps no file modes, and the app's binary must stay executable.
tar -czf "$RUNNER_TEMP/app-upload/app.tgz" -C "$RUNNER_TEMP/app" "$(basename "$app")"
