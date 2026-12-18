// The product is Frapp (ADR-25). "Signet" is the design system's internal
// name and never reaches a person: this fails a line of shipped copy that
// says it, or a `signet-` download name, on the phone, the API (and the
// openapi.json /docs serves), the web dashboard with every package it draws
// from, and the landing site. It also checks the phone's home-screen name.
//
// What counts as copy is ./helpers/copy-lines.mjs's rule: a line is copy
// unless it starts as a comment. Code identifiers (`--signet-*`, `SignetMark`,
// `signet-emblem-B.png`) aren't copy and stay until the internals sweep.
//
// This replaced a 1,189-line table of per-file pins, rosters and floors
// (Paul, 2026-12-18, #8253 item 2: rigid locks over-compensate). A floor on
// each walk stays, so an emptied or mis-rooted walk can't pass by reading
// nothing.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { copyMatches, SIGNET_DOWNLOAD_NAME } from "./helpers/copy-lines.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SIGNET = /\bSignet\b/g;
const SKIP = new Set(["node_modules", "dist", ".next", ".turbo", ".expo", "coverage", "tests", "public"]);
// The top-level `ios` and `android` are gitignored prebuild output.
const SKIP_PATHS = new Set(["apps/mobile/ios", "apps/mobile/android"]);

function walk(rel, ext, out = []) {
  for (const entry of readdirSync(join(REPO_ROOT, rel), { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const child = `${rel}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!SKIP.has(entry.name) && !SKIP_PATHS.has(child)) walk(child, ext, out);
    } else if (entry.isFile() && ext.test(entry.name) && !/\.(?:spec|test)\.|\.d\.ts$/.test(entry.name)) {
      out.push(child);
    }
  }
  return out;
}

const packageSources = () =>
  readdirSync(join(REPO_ROOT, "packages"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(REPO_ROOT, "packages", entry.name, "src")))
    .map((entry) => `packages/${entry.name}/src`);

const SURFACES = [
  { surface: "phone", roots: ["apps/mobile"], ext: /\.(?:json|js|ts|tsx)$/, floor: 200 },
  { surface: "API", roots: ["apps/api/src"], extra: ["apps/api/openapi.json"], ext: /\.ts$/, floor: 200 },
  { surface: "web", roots: ["apps/web", ...packageSources()], ext: /\.(?:json|js|mjs|ts|tsx)$/, floor: 200 },
  { surface: "landing", roots: ["apps/landing"], ext: /\.(?:ts|tsx)$/, floor: 10, downloads: false },
];

for (const row of SURFACES) {
  test(`the ${row.surface} copy never says Signet`, () => {
    const rels = [...row.roots.flatMap((root) => walk(root, row.ext)), ...(row.extra ?? [])];
    assert.ok(rels.length >= row.floor, `the ${row.surface} walk read only ${rels.length} files`);
    const list = rels.map((rel) => ({ rel, source: readFileSync(join(REPO_ROOT, rel), "utf8") }));
    const bans = row.downloads === false ? [SIGNET] : [SIGNET, SIGNET_DOWNLOAD_NAME];
    const problems = bans.flatMap((ban) => copyMatches(list, ban).map(({ rel, line }) => `${rel}:${line}`));
    assert.deepEqual(problems, []);
  });
}

test("the phone's home-screen name is Frapp", () => {
  const app = JSON.parse(readFileSync(join(REPO_ROOT, "apps/mobile/app.json"), "utf8"));
  assert.equal(app.expo.name, "Frapp");
});
