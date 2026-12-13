/**
 * How long opening a page takes, as the person sees it (#7665): from the click, or the start of a full load, to the
 * page's content drawn. The router's loader says an open begins (app.tsx), the shell says its content is there
 * (shell.tsx), and the numbers go to the server in small batches (`OPENS_PATH`, src/opens.ts) for Health › Speed.
 *
 * Only numbers and the page's fixed id leave the browser: never the address, its query or anything the page shows.
 */

import { OPENS_PATH, type MovedRoute, type OpenKind } from "./routes.js";

interface Pending {
  route: MovedRoute["id"];
  key: string;
  kind: OpenKind;
  /** On `performance.now()`'s clock: 0 is the start of the full load. */
  at: number;
}

export interface Measured {
  route: MovedRoute["id"];
  kind: OpenKind;
  ms: number;
  reads: number;
  bytes: number;
}

/** How long reports gather before they are sent, and the most one carries (src/opens.ts `OPENS_PER_REPORT`). */
const SEND_AFTER_MS = 10_000;
const MOST = 20;

let pending: Pending | null = null;
let loaded = false;
let waiting: Measured[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
/** Moves on at each `resetOpens`, so a frame asked for before a reset measures nothing after it (#7805). */
let generation = 0;

const keyOf = (key: readonly string[]) => JSON.stringify(key);

/**
 * An open begins: the router is on its way to `route`, whose read is `key`. The app's first open is the full load,
 * timed from the start of the page's own load; every later one is a click, `repeat` when its read was already kept.
 */
export function openBegins(route: MovedRoute["id"], key: readonly string[], kept: boolean, now: number = performance.now()): OpenKind {
  const first = !loaded;
  loaded = true;
  pending = { route, key: keyOf(key), kind: first ? "load" : kept ? "repeat" : "first", at: first ? 0 : now };
  return pending.kind;
}

/** What the browser fetched since `at`: the JSON reads, and what they (and on a full load, the page and its files) weighed. */
function fetchedSince(at: number, load: boolean): { reads: number; bytes: number } {
  if (typeof performance.getEntriesByType !== "function") return { reads: 0, bytes: 0 };
  const entries = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((one) => one.startTime >= at);
  const reads = entries.filter((one) => new URL(one.name, window.location.origin).pathname.endsWith(".json"));
  const counted = load ? [...(performance.getEntriesByType("navigation") as PerformanceResourceTiming[]), ...entries] : reads;
  return { reads: reads.length, bytes: counted.reduce((sum, one) => sum + (one.transferSize || 0), 0) };
}

/**
 * The page whose read is `key` has its content on screen. Measured once per open, at the next frame, which is when the
 * browser paints what React just drew. Nothing happens when no open of that read is waiting.
 */
export function contentShown(key: readonly string[], frame: (done: () => void) => void = requestFrame): void {
  const open = pending;
  if (!open || open.key !== keyOf(key)) return;
  pending = null;
  const asked = generation;
  frame(() => {
    if (asked !== generation) return;
    const ms = Math.max(0, Math.round(performance.now() - open.at));
    queue({ route: open.route, kind: open.kind, ms, ...fetchedSince(open.at, open.kind === "load") });
  });
}

const requestFrame = (done: () => void) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => done()) : setTimeout(done, 0));

/** Holds a measurement for the next report. Only a browser that can send one (`sendBeacon`) holds any. */
function queue(one: Measured): void {
  if (typeof navigator === "undefined" || typeof navigator.sendBeacon !== "function") return;
  waiting.push(one);
  if (waiting.length >= MOST) send();
  else timer ??= setTimeout(send, SEND_AFTER_MS);
}

/** Sends what is held, with the session's token (src/http/server.ts checks it as for any write). Lost if the browser refuses it. */
export function send(): void {
  clearTimeout(timer);
  timer = undefined;
  if (!waiting.length) return;
  const batch = waiting.slice(0, MOST);
  waiting = waiting.slice(MOST);
  const csrf = document.querySelector<HTMLMetaElement>('meta[name="console-csrf"]')?.content ?? "";
  navigator.sendBeacon(OPENS_PATH, new URLSearchParams({ opens: JSON.stringify(batch), csrf }));
  if (waiting.length) timer = setTimeout(send, SEND_AFTER_MS);
}

/** Sends what is held when the tab is hidden or closed, which is when a report would otherwise be lost. */
export function sendOnLeave(): () => void {
  const hidden = () => {
    if (document.visibilityState === "hidden") send();
  };
  document.addEventListener("visibilitychange", hidden);
  window.addEventListener("pagehide", send);
  return () => {
    document.removeEventListener("visibilitychange", hidden);
    window.removeEventListener("pagehide", send);
  };
}

/** For a spec: forget everything, as a fresh tab. */
export function resetOpens(): void {
  generation += 1;
  pending = null;
  loaded = false;
  waiting = [];
  clearTimeout(timer);
  timer = undefined;
}
