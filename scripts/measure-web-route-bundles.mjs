#!/usr/bin/env node
/**
 * Prints the JavaScript a first visit to each `apps/web` page downloads and
 * parses, after `npm run build -w apps/web`.
 *
 * Bytes, not milliseconds: the same commit gives the same number on any
 * machine, and start-up is most of a cold open. It is a measurement, not a
 * gate (`spec/ui/resilience/performance-budgets.md` § Bundle size).
 *
 * A page's list is Next's own: each route's `page_client-reference-manifest.js`
 * names the chunks of its layouts and page, and `build-manifest.json` the ones
 * every page starts with. `polyfill-nomodule` is left out, because a browser
 * that runs this app never fetches it. Uncompressed is what the browser
 * parses; gzipped is about what the network carries (Vercel serves Brotli,
 * a little smaller).
 *
 * To see what fills a page, run `npx next experimental-analyze` in `apps/web`.
 *
 * Usage: `node scripts/measure-web-route-bundles.mjs [--json]`
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { gzipSync } from "node:zlib";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const NEXT_DIR = join(ROOT, "apps/web/.next");
const MANIFEST = "page_client-reference-manifest.js";

function fail(message) {
  console.error(`measure-web-route-bundles: ${message}`);
  process.exit(1);
}

/** The manifest is a script that fills `globalThis.__RSC_MANIFEST`, so run it. */
function readManifests(path) {
  const context = vm.createContext({});
  vm.runInContext(readFileSync(path, "utf8"), context);
  return Object.values(context.__RSC_MANIFEST ?? {});
}

/** Each file compressed alone, as a browser receives it. */
const sizes = new Map();
function sizeOf(chunk) {
  if (!sizes.has(chunk)) {
    const source = readFileSync(join(NEXT_DIR, chunk));
    sizes.set(chunk, {
      bytes: source.length,
      gzipBytes: gzipSync(source).length,
    });
  }
  return sizes.get(chunk);
}

function total(chunks) {
  let bytes = 0;
  let gzipBytes = 0;
  for (const chunk of chunks) {
    const size = sizeOf(chunk);
    bytes += size.bytes;
    gzipBytes += size.gzipBytes;
  }
  return { bytes, gzipBytes };
}

if (!existsSync(join(NEXT_DIR, "build-manifest.json"))) {
  fail(`no build at ${NEXT_DIR}. Run \`npm run build -w apps/web\` first.`);
}

const everyPage = JSON.parse(
  readFileSync(join(NEXT_DIR, "build-manifest.json"), "utf8"),
).rootMainFiles;

/** Keyed by page: a manifest carries its parents' entries too. */
const pages = new Map();
for (const file of readdirSync(join(NEXT_DIR, "server/app"), {
  recursive: true,
  encoding: "utf8",
})) {
  if (!file.endsWith(MANIFEST)) continue;
  for (const manifest of readManifests(join(NEXT_DIR, "server/app", file))) {
    for (const [entry, chunks] of Object.entries(manifest.entryJSFiles ?? {})) {
      if (!entry.endsWith("/page")) continue;
      const route = entry
        .replace("[project]/apps/web/app", "")
        .replace(/\/page$/, "")
        // Route groups are folders only; they aren't in the address.
        .replace(/\/\([^)]*\)/g, "");
      pages.set(entry, {
        route: route || "/",
        inShell: entry.includes("/(shell)/"),
        chunks: [...new Set([...everyPage, ...chunks])],
      });
    }
  }
}
if (pages.size === 0) {
  fail(
    "found no pages in the build. Next changed where it lists them: compare " +
      `a ${MANIFEST} under apps/web/.next/server/app with what this reads.`,
  );
}

/** What no page inside the shell can avoid: the chunks all of them load. */
const inShell = [...pages.values()].filter((page) => page.inShell);
const shell = (inShell[0]?.chunks ?? []).filter((chunk) =>
  inShell.every((page) => page.chunks.includes(chunk)),
);

const report = {
  shell: total(shell),
  pages: [...pages.values()]
    .map(({ route, chunks }) => ({
      route,
      chunks: chunks.length,
      ...total(chunks),
      own: total(chunks.filter((chunk) => !shell.includes(chunk))),
    }))
    .sort((a, b) => b.bytes - a.bytes),
};

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const kb = (bytes) => `${Math.round(bytes / 1024)} KB`.padStart(9);
  console.log(
    `Every page in the shell: ${kb(report.shell.bytes).trim()} ` +
      `(${kb(report.shell.gzipBytes).trim()} gzipped)\n`,
  );
  console.log("  script    gzipped   past the shell  page");
  for (const page of report.pages) {
    console.log(
      `${kb(page.bytes)} ${kb(page.gzipBytes)} ${kb(page.own.bytes).padStart(16)}  ${page.route}`,
    );
  }
}
