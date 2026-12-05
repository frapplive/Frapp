/**
 * New errors from Sentry (src/sentry.ts) as pages draw them: the "New
 * errors" group and the "Sentry" line on Health, and the row "For you"
 * shows the owner. A row's title opens the error in Sentry; its button
 * files it as a GitHub issue, or its link opens the one that holds it.
 */

import { NEW_DAYS, READ_EVERY_MS, type SentryError, type SentryState } from "../sentry.js";
import { agoInline, count, emptyRow, escapeHtml, post, section, status, writtenDate, type Symbol } from "./pages.js";
import type { Session } from "../sessions.js";

/** Where a press files an error: `/errors/<Sentry's id>/file`. */
export const FILE_ERROR_PATH = /^\/errors\/([0-9]{1,20})\/file$/;
/** How many rows "New errors" shows before "Show all", and the most "Show all" lists. */
export const ERRORS_FIRST = 5;
export const ERRORS_ALL = 100;

/** Where an error's row is on Health: on the page that lists them all, so the row is there whatever its place. */
export const errorHref = (sentryId: string) => `/health?errors=all#error-${sentryId}`;

/** An error's symbol and word by its level, the same on Health and on the Hub. */
export const symbolOf = (error: Pick<SentryError, "level">): [Symbol, string] =>
  error.level === "fatal" || error.level === "error" ? ["bad", error.level === "fatal" ? "Fatal" : "Error"] : error.level === "warning" ? ["wt", "Warning"] : ["idle", "Info"];

const people = (n: number) => `${count(n)} ${n === 1 ? "person" : "people"}`;
const events = (n: number) => `${count(n)} ${n === 1 ? "event" : "events"}`;

/** "FRAPP-API-1A · frapp-api · staging · 3 events · 1 person · new 2h ago": the facts under a row's title. */
export function errorFacts(error: SentryError, now: Date): string {
  const back = error.seenNewAt.getTime() > error.firstSeen.getTime() + 60_000;
  return [
    `<span class="mono">${escapeHtml(error.shortId)}</span>`,
    escapeHtml(error.project),
    ...(error.environment ? [escapeHtml(error.environment)] : []),
    events(error.events),
    people(error.users),
    `${back ? "back" : "new"} ${escapeHtml(agoInline(error.seenNewAt, now))}`,
  ].join(" · ");
}

/** The row's one action: the issue that holds it, or the press that files it, or why it cannot be filed from here. */
function action(session: Session, error: SentryError, write: { can: boolean; why: string }): string {
  if (error.githubIssue !== null) return `<a class="btn gh sm" href="/issues/${error.githubIssue}">Issue #${error.githubIssue}</a>`;
  if (!write.can) return `<span class="fa sm" title="${escapeHtml(write.why)}">Can't file from here</span>`;
  return post(session, `/errors/${error.sentryId}/file`, `<button class="btn sm" type="submit">File and plan it</button>`, " data-once");
}

/** One error on Health: the symbol and its word, the title opening Sentry, the facts, and the action. */
export const errorRow = (session: Session, error: SentryError, write: { can: boolean; why: string }, now: Date) => {
  const [symbol, word] = symbolOf(error);
  return (
    `<div class="r t" id="error-${error.sentryId}">${status(symbol, word)}<div class="bx">` +
    `<div class="tt el"><a href="${escapeHtml(error.webUrl)}" rel="noreferrer">${escapeHtml(error.title)}</a></div>` +
    `<div class="mt el">${errorFacts(error, now)}</div></div>${action(session, error, write)}</div>`
  );
};

/** Health's "New errors": unresolved errors new or back in the last week, newest first. */
export function errorsSection(session: Session, errors: { total: number; rows: SentryError[] }, write: { can: boolean; why: string }, now: Date, all: boolean, connected: boolean): string {
  const rows = all ? errors.rows : errors.rows.slice(0, ERRORS_FIRST);
  const more =
    errors.total > rows.length
      ? all
        ? `<span class="fa sm tail">The newest ${count(rows.length)}</span>`
        : `<a href="/health?errors=all#errors">Show all ${count(errors.total)}</a>`
      : "";
  const body = rows.length
    ? rows.map((error) => errorRow(session, error, write, now)).join("")
    : emptyRow(connected ? `No new errors in the last ${NEW_DAYS} days.` : "Sentry is not connected.");
  return `<div id="errors">${section("New errors", body, { count: errors.total, ...(more ? { link: more } : {}) })}</div>`;
}

const line = (symbol: string, label: string, value: string) => `<div class="r d">${symbol}<span class="lb">${label}</span><span class="mu sm va">${value}</span></div>`;

/** Health's "Sentry" lines: whether the console reads it, how current that is, and when Sentry last called. */
export function sentryLines(state: SentryState | null, blocked: string | null, webhook: boolean, now: Date): string {
  if (!state) {
    return blocked ? line(status("bad", "Can't connect"), "Sentry", `Can't connect: ${escapeHtml(blocked)}`) : line(status("idle", "Not connected"), "Sentry", "Not connected");
  }
  const read = state.lastReadAt ? `read ${escapeHtml(agoInline(state.lastReadAt, now))}` : "not read yet";
  const failing = state.lastError !== null && state.lastErrorAt !== null && (!state.lastReadAt || state.lastErrorAt >= state.lastReadAt);
  // Three timed reads missed in a row is behind.
  const every = webhook ? READ_EVERY_MS.webhook : READ_EVERY_MS.timer;
  const behind = state.lastReadAt !== null && now.getTime() - state.lastReadAt.getTime() > 3 * every;
  const how = webhook ? "webhook, and a read every five minutes" : "a read every minute";
  const reading = failing
    ? line(status("bad", "Failing"), "Sentry", `Failing: ${escapeHtml(state.lastError ?? "")} Last ${read}`)
    : !state.lastReadAt
      ? line(status("run", "Starting"), "Sentry", "First read under way")
      : behind
        ? line(status("wt", "Behind"), "Sentry", `Behind: last ${read}`)
        : line(status("ok", "Current"), "Sentry", `By ${how}, ${read}`);
  const delivery = !webhook
    ? ""
    : state.lastDeliveryAt
      ? line(status("ok", "Received"), "Last Sentry delivery", escapeHtml(writtenDate(state.lastDeliveryAt)))
      : line(status("wt", "None yet"), "Last Sentry delivery", "None yet");
  return reading + delivery;
}
