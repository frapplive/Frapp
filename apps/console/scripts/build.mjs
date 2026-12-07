#!/usr/bin/env node

// Builds the console into `dist/`, which is exactly what a release holds and
// what the machine runs:
//
//   dist/server.mjs     the whole server and its one dependency (pg), bundled
//   dist/migrations/    the console's SQL migrations, applied at boot
//   dist/config.json    who may sign in and which projects this build talks to
//   dist/assets/        the interface font, and the React pages' bundle: one
//                       script and one stylesheet named by their content's hash,
//                       and `manifest.json`, which tells the server those names
//
// Nothing here is a secret. The ids come from `.github/environments.json`
// (the `console` block, read through `consoleIds()` so they are checked once)
// and the allowlist from `allowlist.json`; the server's secrets are read on
// the machine, at boot and after (src/secrets.ts).
//
// Env inputs:
//   CONSOLE_RELEASE   the commit this build is from; `dev` when unset
//
// Usage: npm run build -w frapp-console

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { consoleIds } from "../../../scripts/ci/lib/environments.mjs";
import { isInvokedDirectly } from "../../../scripts/ci/lib/invoked-directly.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

/** The config a build ships, from the two committed files that own its facts. */
export function buildConfig({ ids, allowlist, release }) {
  if (!Array.isArray(allowlist?.accounts) || allowlist.accounts.length === 0) {
    throw new Error("allowlist.json needs at least one account, or nobody could sign in.");
  }
  if (!/^(dev|[0-9a-f]{40})$/.test(release)) {
    throw new Error(`CONSOLE_RELEASE must be a full commit SHA (got ${JSON.stringify(release)}).`);
  }
  return {
    publicUrl: `https://${ids.consoleHost}`,
    supabaseUrl: ids.consoleSupabaseUrl,
    gcpProjectId: ids.consoleProjectId,
    // The name console-bootstrap.sh gives the bucket it makes for backups.
    // Only a release has one: a `dev` build runs on a developer's machine,
    // which has no business writing there and no identity to do it with.
    backupsBucket: release === "dev" ? null : `${ids.consoleProjectId}-backups`,
    allowlist: allowlist.accounts.map(({ id, login, name }) => ({ id, login, ...(name ? { name } : {}) })),
    release,
  };
}

/** The manifest the server reads at boot (src/http/app-shell.ts): the bundle's two files, from what esbuild says it wrote. */
export function webManifest(outputs) {
  const names = Object.keys(outputs).map((file) => basename(file));
  const script = names.find((name) => /^app-[A-Z0-9]+\.js$/.test(name));
  const style = names.find((name) => /^app-[A-Z0-9]+\.css$/.test(name));
  if (!script || !style) throw new Error(`The pages' bundle should be one script and one stylesheet (got ${names.join(", ") || "nothing"}).`);
  return { script, style };
}

async function main() {
  const release = process.env.CONSOLE_RELEASE || "dev";
  const config = buildConfig({
    ids: consoleIds(),
    allowlist: JSON.parse(readFileSync(join(root, "allowlist.json"), "utf8")),
    release,
  });

  // Loaded here, so the tests of buildConfig need no install.
  const { build } = await import("esbuild");
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });
  await build({
    entryPoints: [join(root, "src/main.ts")],
    outfile: join(dist, "server.mjs"),
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node24",
    // pg is CommonJS and reaches for `require` at run time, which an ES
    // module does not have until it is made.
    banner: { js: 'import { createRequire as __createRequire } from "node:module";\nconst require = __createRequire(import.meta.url);' },
    // An optional native driver the console does not use; pg asks for it only on request.
    external: ["pg-native"],
    legalComments: "none",
    logLevel: "warning",
  });
  cpSync(join(root, "migrations"), join(dist, "migrations"), { recursive: true });
  // The interface font is Frapp's own (Figtree, under the Open Font License,
  // whose text travels with it). Copied as a file: the console imports no
  // code from the theme package.
  const fonts = join(root, "../../packages/theme/fonts");
  mkdirSync(join(dist, "assets"), { recursive: true });
  cpSync(join(fonts, "FigtreeVF.woff2"), join(dist, "assets", "figtree.woff2"));
  cpSync(join(fonts, "OFL-Figtree.txt"), join(dist, "assets", "OFL-Figtree.txt"));
  // The React pages (web/): one script and its stylesheet for the browser. Their names carry their content's hash, so
  // a browser keeps them for good and a new build is a new address.
  const web = await build({
    entryPoints: { app: join(root, "web/main.tsx") },
    outdir: join(dist, "assets"),
    entryNames: "[name]-[hash]",
    bundle: true,
    platform: "browser",
    format: "esm",
    target: "es2022",
    minify: true,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    // The font is served by the console at this address, not bundled.
    external: ["/assets/*"],
    metafile: true,
    legalComments: "none",
    logLevel: "warning",
  });
  writeFileSync(join(dist, "assets", "manifest.json"), `${JSON.stringify(webManifest(web.metafile.outputs), null, 2)}\n`);
  writeFileSync(join(dist, "config.json"), `${JSON.stringify(config, null, 2)}\n`);
  console.log(`Built the console at ${release} into ${dist}`);
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
