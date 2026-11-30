// Bundles the compiled main process into one file (#4843).
//
// The packaged app carries no node_modules (electron-builder.yml `files`):
// in this monorepo electron-builder would otherwise walk up and pack the
// whole workspace's. The shell had no runtime dependency until
// `electron-updater`, so that library is compiled into `dist/main/index.js`
// here instead. `electron` itself is the runtime and stays an import. The
// preload is left as `tsc` wrote it: it imports nothing but `electron`.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { variantNamed } from "../dist/shared/variant.js";

// Which Frapp this build is, fixed here so nothing at run time can change it
// (src/shared/variant.ts). Named by the first argument (`npm run
// build:staging`, which works in every OS's shell) or, without one, by
// FRAPP_DESKTOP_VARIANT. An unknown value throws and fails the build.
const variant = variantNamed(process.argv[2] ?? process.env.FRAPP_DESKTOP_VARIANT).name;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.join(root, "dist/main/index.js");

await build({
  entryPoints: [entry],
  outfile: entry,
  allowOverwrite: true,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
  define: { "process.env.FRAPP_DESKTOP_VARIANT": JSON.stringify(variant) },
  logLevel: "warning",
});

// Proof that the variant is in the bundle and not left as a lookup at run
// time. `define` replaces only the literal `process.env.FRAPP_DESKTOP_VARIANT`;
// written any other way in src/main/index.ts it would survive the build, and
// a Frapp Staging installed on a member's computer, where the variable is
// unset, would run as production. Fails closed: a bundle that doesn't read
// exactly like this fails the build.
const baked = new RegExp(`variantNamed\\)?\\(\\s*"${variant}"\\s*\\)`);
const bundled = readFileSync(entry, "utf8");
if (!baked.test(bundled) || bundled.includes("process.env.FRAPP_DESKTOP_VARIANT")) {
  throw new Error(
    `The bundle does not carry the ${variant} variant as a fixed value: src/main/index.ts must call variantNamed(process.env.FRAPP_DESKTOP_VARIANT), written exactly so.`,
  );
}

// What was built, for whatever packages it to check before it puts a name on
// it (the `Desktop release` and `Desktop build` workflows).
writeFileSync(path.join(root, "dist/variant.json"), `${JSON.stringify({ name: variant })}\n`);
