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

import { APP_ROOT_ID } from "../../web/routes.js";
import type { Db } from "../db.js";
import { MARK_PNG_SIZE } from "../mark-raster.js";
import { escapeHtml } from "./text.js";

/** What every page of the console starts its `<head>` with, a server page (pages.ts `document`) and the React shell alike: how it is read, and the mark. */
export const PAGE_HEAD =
  `<meta charset="utf-8">` +
  `<meta name="viewport" content="width=device-width, initial-scale=1">` +
  `<meta name="robots" content="noindex">` +
  `<link rel="icon" href="/assets/mark.svg" type="image/svg+xml">` +
  `<link rel="icon" href="/assets/mark.png" type="image/png" sizes="${MARK_PNG_SIZE}x${MARK_PNG_SIZE}"><link rel="apple-touch-icon" href="/assets/mark-touch.png">`;

/** How many starts wait for a slot: the Queue's count in the React sidebar. One count, not the whole line (queue.ts `line`), since every open page asks. */
export async function waitingStarts(db: Db): Promise<number> {
  const { rows } = await db.query<{ n: string | number }>("select count(*) as n from console.agent_queue where state = 'waiting'");
  return Number(rows[0]?.n ?? 0);
}

/** The bundle as the server holds it: each file's address and its bytes. */
export interface WebAssets {
  script: { path: string; body: Buffer };
  style: { path: string; body: Buffer };
}

/** A file of the build's own `assets` directory, whatever the build names it (scripts/build.mjs owns the names): never a path out of it. */
const plainFile = (name: unknown, ending: string): name is string => typeof name === "string" && /^[A-Za-z0-9._-]+$/.test(name) && name.endsWith(ending) && !name.startsWith(".");

/** Reads the bundle from a build's `assets` directory by its manifest; null where there is none (a build without it does not publish: console-publish.mjs). */
export function readWebAssets(directory: string): WebAssets | null {
  const manifest = join(directory, "manifest.json");
  if (!existsSync(manifest)) return null;
  const { script, style } = JSON.parse(readFileSync(manifest, "utf8")) as { script?: unknown; style?: unknown };
  if (!plainFile(script, ".js") || !plainFile(style, ".css")) {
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
    `<!doctype html><html lang="en"><head>${PAGE_HEAD}` +
    `<meta name="console-csrf" content="${escapeHtml(csrfToken)}">` +
    `<title>Frapp Console</title>` +
    `<link rel="stylesheet" href="${assets.style.path}">` +
    `<script type="module" src="${assets.script.path}"></script>` +
    // A browser that runs no script is told why the page is empty, and where the pages that need none are.
    `</head><body><div id="${APP_ROOT_ID}"></div>` +
    `<noscript><p class="note">This page of the console needs JavaScript. <a href="/roadmap">Open the Roadmap</a></p></noscript></body></html>`
  );
}
