/**
 * New errors from Sentry (src/sentry.ts) as Health shows them: the Errors
 * tab's read (web/pages/health-tabs.tsx draws it) and the "Sentry" line on
 * Overview. A row's title opens the error in Sentry; its press files it as a
 * GitHub issue, or its link opens the one that holds it.
 */

import { NEW_DAYS, READ_EVERY_MS, type SentryError, type SentryState } from "../sentry.js";
import { agoInline, count, writtenDate } from "./pages.js";
import type { ErrorAction, ErrorsData, HealthLine, StatusSymbol } from "../../web/routes.js";
import { healthLine } from "./health-lines.js";

/** Where a press files an error: `/errors/<Sentry's id>/file`. */
export const FILE_ERROR_PATH = /^\/errors\/([0-9]{1,20})\/file$/;
/** How many rows "New errors" shows before "Show all", and the most "Show all" lists. */
export const ERRORS_FIRST = 5;
export const ERRORS_ALL = 100;

import { ERRORS_PATH } from "../../web/routes.js";
export { ERRORS_PATH };

/** Where an error's row is on Health: on the page that lists them all, so the row is there whatever its place. */
export const errorHref = (sentryId: string) => `${ERRORS_PATH}?errors=all#error-${sentryId}`;

/** An error's symbol and word by its level. */
const symbolOf = (error: Pick<SentryError, "level">): [StatusSymbol, string] =>
  error.level === "fatal" || error.level === "error" ? ["bad", error.level === "fatal" ? "Fatal" : "Error"] : error.level === "warning" ? ["wt", "Warning"] : ["idle", "Info"];

const people = (n: number) => `${count(n)} ${n === 1 ? "person" : "people"}`;
const events = (n: number) => `${count(n)} ${n === 1 ? "event" : "events"}`;

/** "FRAPP-API-1A · frapp-api · production · 3 events · 1 person · new 2h ago": the facts under a row's title. */
function errorFacts(error: SentryError, now: Date): string {
  const back = error.seenNewAt.getTime() > error.firstSeen.getTime() + 60_000;
  return [error.shortId, error.project, ...(error.environment ? [error.environment] : []), events(error.events), people(error.users), `${back ? "back" : "new"} ${agoInline(error.seenNewAt, now)}`].join(" · ");
}

/** The row's one action: the issue that holds it, or the press that files it, or why it cannot be filed from here. */
function actionOf(error: SentryError, write: { can: boolean; why: string }): ErrorAction {
  if (error.githubIssue !== null) return { kind: "issue", label: `Issue #${error.githubIssue}`, href: `/issues/${error.githubIssue}` };
  if (!write.can) return { kind: "words", words: "Can't file from here", why: write.why };
  return { kind: "file", label: "File and plan it" };
}

/** `GET /health/errors.json`: unresolved errors new or back in the last week, newest first (#7184). */
export function errorsData(errors: { total: number; rows: SentryError[] }, write: { can: boolean; why: string }, now: Date, all: boolean, connected: boolean): ErrorsData {
  const rows = all ? errors.rows : errors.rows.slice(0, ERRORS_FIRST);
  return {
    note: rows.length ? null : connected ? `No new errors in the last ${NEW_DAYS} days.` : "Sentry is not connected.",
    total: errors.total,
    rows: rows.map((error) => {
      const [symbol, word] = symbolOf(error);
      return { id: error.sentryId, symbol, word, title: error.title, href: error.webUrl, facts: errorFacts(error, now), action: actionOf(error, write) };
    }),
    more: errors.total > rows.length && !all ? { label: `Show all ${count(errors.total)}`, href: `${ERRORS_PATH}?errors=all` } : null,
    tail: errors.total > rows.length && all ? `The newest ${count(rows.length)}` : null,
  };
}

/** Health's "Sentry" lines: whether the console reads it, how current that is, and when Sentry last called. */
export function sentryLines(state: SentryState | null, blocked: string | null, webhook: boolean, now: Date): HealthLine[] {
  if (!state) return [blocked ? healthLine("bad", "Can't connect", "Sentry", `Can't connect: ${blocked}`) : healthLine("idle", "Not connected", "Sentry", "Not connected")];
  const read = state.lastReadAt ? `read ${agoInline(state.lastReadAt, now)}` : "not read yet";
  const failing = state.lastError !== null && state.lastErrorAt !== null && (!state.lastReadAt || state.lastErrorAt >= state.lastReadAt);
  // Three timed reads missed in a row is behind.
  const every = webhook ? READ_EVERY_MS.webhook : READ_EVERY_MS.timer;
  const behind = state.lastReadAt !== null && now.getTime() - state.lastReadAt.getTime() > 3 * every;
  const how = webhook ? "webhook, and a read every five minutes" : "a read every minute";
  const reading = failing
    ? healthLine("bad", "Failing", "Sentry", `Failing: ${state.lastError ?? ""} Last ${read}`)
    : !state.lastReadAt
      ? healthLine("run", "Starting", "Sentry", "First read under way")
      : behind
        ? healthLine("wt", "Behind", "Sentry", `Behind: last ${read}`)
        : healthLine("ok", "Current", "Sentry", `By ${how}, ${read}`);
  if (!webhook) return [reading];
  const delivery = state.lastDeliveryAt
    ? healthLine("ok", "Received", "Last Sentry delivery", writtenDate(state.lastDeliveryAt))
    : healthLine("wt", "None yet", "Last Sentry delivery", "None yet");
  return [reading, delivery];
}
