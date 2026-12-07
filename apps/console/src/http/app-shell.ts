/**
 * The React pages' side of the server (#7174, step 2). A route that has
 * moved to React (web/routes.ts) is answered with one static page: the
 * bundle's stylesheet and script, an empty `<div id="app">`, and the
 * session's token for the page's writes. The page reads its data as JSON
 * after that. A route not moved yet is still drawn by the server (pages.ts).
 *
 * The bundle is built by scripts/build.mjs into `dist/assets/`, read once at
 * boot, and served under the names its content's hash gives it, so a browser
 * keeps it for good.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { MARK_PNG_SIZE } from "../mark-raster.js";
import { escapeHtml } from "./text.js";

/** The bundle as the server holds it: each file's address and its bytes. */
export interface WebAssets {
  script: { path: string; body: Buffer };
  style: { path: string; body: Buffer };
}

const BUNDLE_FILE = /^app-[A-Z0-9]+\.(?:js|css)$/;

/** Reads the bundle from a build's `assets` directory by its manifest; null where there is none (a build without it does not publish: console-publish.mjs). */
export function readWebAssets(directory: string): WebAssets | null {
  const manifest = join(directory, "manifest.json");
  if (!existsSync(manifest)) return null;
  const { script, style } = JSON.parse(readFileSync(manifest, "utf8")) as { script?: unknown; style?: unknown };
  if (typeof script !== "string" || typeof style !== "string" || !BUNDLE_FILE.test(script) || !BUNDLE_FILE.test(style)) {
    throw new Error("The pages' manifest does not name a script and a stylesheet.");
  }
  const file = (name: string) => ({ path: `/assets/${name}`, body: readFileSync(join(directory, name)) });
  return { script: file(script), style: file(style) };
}

/**
 * The page a moved route answers with. It carries no inline script and no
 * style, as the content security policy requires, and nothing read from the
 * database but the session, so it is sent at once.
 */
export function appShell(csrfToken: string, assets: WebAssets): string {
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="robots" content="noindex">` +
    `<meta name="console-csrf" content="${escapeHtml(csrfToken)}">` +
    `<title>Frapp Console</title><link rel="icon" href="/assets/mark.svg" type="image/svg+xml">` +
    `<link rel="icon" href="/assets/mark.png" type="image/png" sizes="${MARK_PNG_SIZE}x${MARK_PNG_SIZE}"><link rel="apple-touch-icon" href="/assets/mark-touch.png">` +
    `<link rel="stylesheet" href="${assets.style.path}">` +
    `<script type="module" src="${assets.script.path}"></script>` +
    `</head><body><div id="app"></div></body></html>`
  );
}
