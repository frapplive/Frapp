#!/usr/bin/env bash
set -euo pipefail
sdk="$(xcrun --sdk iphonesimulator --show-sdk-path)"; arch="$(uname -m)"
for app in field:proof.field:Field mail:proof.mail:Mail; do
  IFS=: read -r dir id name <<<"$app"; out="$RUNNER_TEMP/$name.app"; mkdir -p "$out"
  # iOS offers a code only to an app it can name: "The application has no appID", said run 1.
  cat > "$RUNNER_TEMP/$name.ent" <<P
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>application-identifier</key><string>PROOF12345.$id</string><key>com.apple.developer.team-identifier</key><string>PROOF12345</string></dict></plist>
P
  derq query -f xml -i "$RUNNER_TEMP/$name.ent" -o "$RUNNER_TEMP/$name.der" --raw
  xcrun --sdk iphonesimulator clang -fobjc-arc -fmodules -target "$arch-apple-ios17.0-simulator" -isysroot "$sdk" \
    -framework UIKit -framework UserNotifications "proof/code/$dir/main.m" -o "$out/$name" \
    -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker "$RUNNER_TEMP/$name.ent" \
    -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __ents_der -Xlinker "$RUNNER_TEMP/$name.der"
  cat > "$out/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$id</string><key>CFBundleExecutable</key><string>$name</string><key>CFBundleName</key><string>$name</string>
<key>CFBundleVersion</key><string>1</string><key>CFBundleShortVersionString</key><string>1.0</string><key>CFBundlePackageType</key><string>APPL</string>
<key>LSRequiresIPhoneOS</key><true/><key>MinimumOSVersion</key><string>17.0</string><key>UILaunchScreen</key><dict/>
<key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
<key>CFBundleSupportedPlatforms</key><array><string>iPhoneSimulator</string></array></dict></plist>
P
  codesign -f -s - "$out"
done
