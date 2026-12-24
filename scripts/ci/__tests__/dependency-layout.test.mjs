import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { resolveLocked } from "../desktop-fingerprint.mjs";

// Two parts of the root package.json look like mistakes and are not (#8513).
// Each has been "tidied" into a break that the tidying change's own checks did
// not show, so the reason is in the failure message, where the person about to
// tidy it will read it.

const ROOT = resolve(import.meta.dirname, "../../..");
const manifest = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));

const TS_DOC = "docs/ci-cd/agent-infra.md § TypeScript 7 is native `tsc` plus a TypeScript 6 compiler API";

test("jsdom is a root devDependency", () => {
  assert.ok(
    typeof manifest.devDependencies?.jsdom === "string",
    "Root package.json has no devDependencies.jsdom. Put it back at the root, not in a workspace: Vitest resolves its " +
      '`jsdom` environment from its own hoisted root install, so a workspace-level copy is invisible to it and every `environment: "jsdom"` ' +
      "suite fails with \"Cannot find package 'jsdom'\".",
  );
});

test("`typescript` is the TypeScript 6 compiler API, not TypeScript 7", () => {
  const spec = manifest.devDependencies?.typescript;
  assert.match(
    String(spec),
    /^npm:@typescript\/typescript6@6\.0\.\d+$/,
    `Root devDependencies.typescript is ${JSON.stringify(spec)}; it must stay an exact alias of @typescript/typescript6 on 6.0.x. ` +
      "TypeScript 7 is two packages here. `typescript` is the 6.x compiler API that `nest build`, typescript-eslint (peer <6.1.0) and " +
      "ts-jest (peer <7) load; flattening it to 7 breaks all three. To move the compiler, change `@typescript/native`. " +
      `Detail: ${TS_DOC}.`,
  );
});

test("`@typescript/native` is TypeScript 7, the `tsc` that type-checks", () => {
  const spec = manifest.devDependencies?.["@typescript/native"];
  assert.match(
    String(spec),
    /^npm:typescript@7\./,
    `Root devDependencies["@typescript/native"] is ${JSON.stringify(spec)}; it must stay an alias of typescript@7.x. ` +
      "It is the package that provides `tsc`, so removing it or pointing it elsewhere changes which compiler `npm run check-types` runs. " +
      `Detail: ${TS_DOC}.`,
  );
});

test("the TypeScript 6 API package is pinned in overrides", () => {
  const spec = manifest.overrides?.["@typescript/old"];
  assert.match(
    String(spec),
    /^npm:typescript@6\.0\.\d+$/,
    `Root overrides["@typescript/old"] is ${JSON.stringify(spec)}; it must stay an exact alias of typescript on 6.0.x. ` +
      "@typescript/typescript6 is a wrapper that re-exports @typescript/old (`typescript@^6`). Without the override that range can float " +
      `to 6.1 while the wrapper still reads 6.0.x, and typescript-eslint's peer stops at <6.1.0. Detail: ${TS_DOC}.`,
  );
});

// npm writes only the current machine's platform packages when it builds the
// lockfile from nothing, so one rebuilt on Linux loses the Mac, Windows and ARM
// binaries. `npm ci` still succeeds everywhere; the app then can't start there.
/** Optional packages a lockfile names but has no entry for. */
function missingOptional(packages) {
  return Object.entries(packages).flatMap(([key, entry]) =>
    Object.keys(entry.optionalDependencies ?? {})
      .filter((name) => !resolveLocked(packages, key, name))
      .map((name) => `${name} (for ${key || "the root"})`),
  );
}

test("the lockfile holds every platform's packages, not only the machine's that wrote it", () => {
  const { packages } = JSON.parse(readFileSync(resolve(ROOT, "package-lock.json"), "utf8"));
  assert.ok(
    Object.values(packages).some((entry) => entry.optionalDependencies?.["@next/swc-darwin-arm64"]),
    "expected next's per-platform binaries among the optional packages, or this test reads nothing",
  );
  assert.deepEqual(
    missingOptional(packages),
    [],
    "package-lock.json lost these. Restore it from main (`git checkout origin/main -- package-lock.json`) and make the change with " +
      "`npm install <package>` or `npm update <package>`, never by deleting the lockfile: " +
      'frapp-internal/security-fixes/nextjs-advisories.mdx § Do not "fix" this with a full lockfile rebuild.',
  );

  // What a rebuild on Linux x64 leaves behind.
  const rebuilt = Object.fromEntries(Object.entries(packages).filter(([key]) => !/swc-(?:darwin|win32)/.test(key)));
  assert.ok(missingOptional(rebuilt).includes("@next/swc-darwin-arm64 (for node_modules/next)"));
});
