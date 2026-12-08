import { describe, expect, it } from "vitest";

import type { SentryError } from "../sentry.js";
import { ERRORS_FIRST, errorsData } from "./error-pages.js";

const NOW = new Date("2026-12-08T17:00:00Z");
const error = (n: number, over: Partial<SentryError> = {}): SentryError =>
  ({
    sentryId: `70000000${String(n).padStart(2, "0")}`,
    shortId: `FRAPP-API-${n}`,
    title: `Error ${n}`,
    level: "error",
    status: "unresolved",
    substatus: "new",
    project: "frapp-api",
    events: 3,
    users: 1,
    firstSeen: new Date("2026-12-08T15:00:00Z"),
    lastSeen: NOW,
    environment: "production",
    webUrl: `https://frapp-live.sentry.io/issues/70000000${String(n).padStart(2, "0")}/`,
    seenNewAt: new Date("2026-12-08T15:00:00Z"),
    githubIssue: null,
    ...over,
  }) as SentryError;
const CAN = { can: true, why: "" };

describe("Health › Errors' read", () => {
  it("ends each row in its issue, the press that files it, or why it cannot be filed here", () => {
    const rows = [error(1, { githubIssue: 5 }), error(2)];
    expect(errorsData({ total: 2, rows }, CAN, NOW, false, true).rows.map((row) => row.action)).toEqual([
      { kind: "issue", label: "Issue #5", href: "/issues/5" },
      { kind: "file", label: "File and plan it" },
    ]);
    const cannot = errorsData({ total: 1, rows: [error(2)] }, { can: false, why: "The console is not connected to GitHub" }, NOW, false, true);
    expect(cannot.rows[0]?.action).toEqual({ kind: "words", words: "Can't file from here", why: "The console is not connected to GitHub" });
    expect(cannot.rows[0]).toMatchObject({ symbol: "bad", word: "Error", title: "Error 2", href: "https://frapp-live.sentry.io/issues/7000000002/", facts: "FRAPP-API-2 · frapp-api · production · 3 events · 1 person · new 2h ago" });
  });

  it("shows the first few with Show all, and all of them with what is left out", () => {
    const rows = Array.from({ length: 7 }, (_, index) => error(index + 1));
    const first = errorsData({ total: 7, rows }, CAN, NOW, false, true);
    expect([first.rows.length, first.more, first.tail]).toEqual([ERRORS_FIRST, { label: "Show all 7", href: "/health/errors?errors=all" }, null]);
    const all = errorsData({ total: 120, rows }, CAN, NOW, true, true);
    expect([all.rows.length, all.more, all.tail]).toEqual([7, null, "The newest 7"]);
    expect(errorsData({ total: 7, rows }, CAN, NOW, true, true).tail).toBeNull();
  });

  it("says Sentry is not connected, or that nothing is new, in one line instead of rows", () => {
    expect(errorsData({ total: 0, rows: [] }, CAN, NOW, false, false).note).toBe("Sentry is not connected.");
    expect(errorsData({ total: 0, rows: [] }, CAN, NOW, false, true).note).toBe("No new errors in the last 7 days.");
    expect(errorsData({ total: 1, rows: [error(1)] }, CAN, NOW, false, true).note).toBeNull();
  });
});
