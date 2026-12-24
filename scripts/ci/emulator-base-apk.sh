#!/usr/bin/env bash
# Compiles the emulator proof's base APK (#8636): the phone app's native code,
# with whatever JS the tree has, which emulator-repack.mjs replaces before any
# walk. Called by mobile-emulator-proof.yml when no cache holds the base for
# these native inputs; this file is part of that cache's key, so a change to
# how the base is built builds a new one.
#
#   emulator-base-apk.sh <where to put the APK>
set -euo pipefail
cd "$(dirname "$0")/../.."
out="${1:?usage: emulator-base-apk.sh <where to put the APK>}"

(cd apps/mobile && npx expo prebuild --no-install --clean --platform android)
# Plain HTTP to the loopback stack, in this build only.
node scripts/ci/android-proof-cleartext.mjs apps/mobile/android
# Android checks the memory of about 1 launch in 100, and on an x86_64 emulator
# that check crashes in Hermes before the first screen (#9010,
# facebook/hermes#2225: no phone is known to crash). So it is off in this build.
manifest=apps/mobile/android/app/src/main/AndroidManifest.xml
sed -i 's/<application /<application android:gwpAsanMode="never" /' "$manifest"
grep -q 'android:gwpAsanMode="never"' "$manifest"

# A release build: the JS runs in Hermes as on a member's phone, not from
# Metro. Signed with the template's debug key, which only an emulator accepts.
# One ABI, the emulator's. Without a Sentry token the build would fail on its
# source-map upload, as the token-less builds in _mobile-build.yml do. The
# release lint is skipped: it took 3 of the build's 15 minutes and gates nothing here.
(
  cd apps/mobile/android
  SENTRY_DISABLE_AUTO_UPLOAD=true ./gradlew --no-daemon :app:assembleRelease \
    -x :app:lintVitalRelease -PreactNativeArchitectures=x86_64
)
mkdir -p "$(dirname "$out")"
cp apps/mobile/android/app/build/outputs/apk/release/app-release.apk "$out"
ls -l "$out"
