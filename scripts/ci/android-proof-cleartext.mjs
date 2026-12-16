#!/usr/bin/env node
// Lets the emulator proof's release build talk plain HTTP to the throwaway
// stack on the runner, and to nothing else (#8066).
//
//   node scripts/ci/android-proof-cleartext.mjs apps/mobile/android
//
// Run after `expo prebuild` writes the native project, in
// mobile-emulator-proof.yml only. A release build refuses cleartext by
// default (Android 9+), and the stack is `http://localhost:3001` (the API) and
// `http://localhost:54321` (Supabase), reached through `adb reverse`. This
// adds a network security config that allows cleartext to the loopback names
// only, and points the main manifest's <application> at it.
//
// Nothing here touches app.json, app.config.js or anything a store or OTA
// build reads: `android/` is generated and git-ignored, and EAS builds
// prebuild their own. So the allowance exists only in the APK this proof
// builds and throws away.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

export const CONFIG_NAME = "proof_network_security_config";

/** Loopback names the proof's stack is reached on, and nothing else. */
export const CLEARTEXT_HOSTS = ["localhost", "127.0.0.1", "10.0.2.2"];

export function networkSecurityConfig(hosts = CLEARTEXT_HOSTS) {
  const domains = hosts
    .map((host) => `    <domain includeSubdomains="false">${host}</domain>`)
    .join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by scripts/ci/android-proof-cleartext.mjs for the emulator proof
     (#8066) only. Never in a store or OTA build. -->
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
${domains}
  </domain-config>
</network-security-config>
`;
}

/**
 * The main manifest with its <application> pointed at the proof's config.
 * Refuses a manifest that already names a network security config or allows
 * cleartext everywhere: the proof would then be measuring someone else's
 * setting, and quietly replacing it would hide that the app changed.
 */
export function patchManifest(manifest) {
  const open = manifest.match(/<application\b[^>]*>/);
  if (!open) throw new Error("the manifest has no <application> element");
  if (/android:networkSecurityConfig=/.test(open[0])) {
    throw new Error("<application> already names a networkSecurityConfig; the proof will not replace it");
  }
  if (/android:usesCleartextTraffic="true"/.test(open[0])) {
    throw new Error("<application> already allows cleartext everywhere; the proof expected the release default");
  }
  const patched = open[0].replace(
    /^<application\b/,
    `<application android:networkSecurityConfig="@xml/${CONFIG_NAME}"`,
  );
  return manifest.replace(open[0], patched);
}

function main(androidDir) {
  if (!androidDir) {
    console.error("usage: android-proof-cleartext.mjs <android project dir>");
    process.exit(2);
  }
  const main = join(androidDir, "app", "src", "main");
  const manifestPath = join(main, "AndroidManifest.xml");
  if (!existsSync(manifestPath)) {
    console.error(`::error::no ${manifestPath}; run expo prebuild first`);
    process.exit(1);
  }
  const xmlDir = join(main, "res", "xml");
  mkdirSync(xmlDir, { recursive: true });
  writeFileSync(join(xmlDir, `${CONFIG_NAME}.xml`), networkSecurityConfig());
  writeFileSync(manifestPath, patchManifest(readFileSync(manifestPath, "utf8")));
  console.log(`Cleartext allowed to ${CLEARTEXT_HOSTS.join(", ")} only, in ${manifestPath}`);
}

if (isInvokedDirectly(import.meta.url)) {
  main(process.argv[2]);
}
