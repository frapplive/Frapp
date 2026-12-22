#!/usr/bin/env node
// Puts this tree's JS, assets and app config into the emulator proof's base
// APK (#8636), so a pull request that changes no native input walks its own
// app without compiling one.
//
//   node scripts/ci/emulator-repack.mjs <@expo/repack-app dir> <base.apk> <out.apk>
//
// `@expo/repack-app` runs the same `expo export:embed` the Gradle build runs,
// writes the bundle, its assets, `app.config` and the updates manifest into
// the APK, and signs it with a debug key. It reads EXPO_PUBLIC_* from the
// environment, as the Gradle build does. Before this returns, the bundle in the
// new APK is compared with the base's: the same bytes would mean a walk of
// somebody else's JS.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

export const BUNDLE = "assets/index.android.bundle";
const SAID_LIMIT = 20_000;
const PROJECT = join(dirname(fileURLToPath(import.meta.url)), "../../apps/mobile");

/** The SHA-256 of the JS bundle inside an APK. Throws when it holds none. */
export function bundleHash(apk) {
  const bundle = execFileSync("unzip", ["-p", apk, BUNDLE], { maxBuffer: 256 * 1024 * 1024 });
  if (bundle.length === 0) throw new Error(`${apk} holds no ${BUNDLE}`);
  return createHash("sha256").update(bundle).digest("hex");
}

export async function repack({ base, out, projectRoot, repackAndroid }) {
  const before = bundleHash(base);
  try {
    // Never `verbose`: the tool then prints a dexdump of the whole app, 3.9
    // million lines and about a minute a walk (#8636). Without it a failure's
    // message is only the command's exit code, so what the command said is
    // printed here.
    await repackAndroid({
      platform: "android",
      projectRoot,
      sourceAppPath: base,
      outputPath: out,
      // Asks for a new bundle; without it the tool keeps the base's.
      exportEmbedOptions: {},
    });
  } catch (error) {
    for (const said of [error.stdout, error.stderr]) if (said) console.error(said.slice(-SAID_LIMIT));
    throw error;
  }
  const after = bundleHash(out);
  if (after === before) throw new Error("the repacked APK still holds the base's JS");
  return after;
}

if (isInvokedDirectly(import.meta.url)) {
  const [tool, base, out] = process.argv.slice(2).map((path) => resolve(path));
  if (!out) {
    console.error("usage: emulator-repack.mjs <@expo/repack-app dir> <base.apk> <out.apk>");
    process.exit(2);
  }
  // The tool bundles in development mode unless told otherwise, and Reanimated's
  // worklets then carry their source and an Error each: not the JS a member runs.
  process.env.NODE_ENV = process.env.BABEL_ENV = "production";
  // Metro keeps its cache in the temporary directory and doesn't key it on the
  // environment, so a bundle made after the base's could carry the base's empty
  // EXPO_PUBLIC_* values. A directory of its own starts it cold.
  process.env.TMPDIR = mkdtempSync(join(tmpdir(), "emulator-repack-"));
  const { repackAppAndroidAsync } = createRequire(import.meta.url)(tool);
  const hash = await repack({ base, out, projectRoot: PROJECT, repackAndroid: repackAppAndroidAsync });
  console.log(`Repacked: ${BUNDLE} ${hash.slice(0, 12)}`);
}
