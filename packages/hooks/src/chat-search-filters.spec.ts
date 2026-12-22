import { afterEach, describe, expect, it, vi } from "vitest";
import { searchDateBounds } from "./chat-search-filters";

/** Local midnight of a calendar day, as the instant the request carries. */
function midnight(year: number, month: number, day: number): string {
  return new Date(year, month - 1, day).toISOString();
}

describe("searchDateBounds", () => {
  const now = new Date(2026, 10, 10, 15, 30);

  it("sends no bound for any time", () => {
    expect(searchDateBounds({ preset: "any" }, now)).toEqual({});
  });

  it("starts today at the member's own midnight", () => {
    expect(searchDateBounds({ preset: "today" }, now)).toEqual({
      after: midnight(2026, 11, 10),
    });
  });

  it("starts the last 7 and 30 days at a local midnight", () => {
    expect(searchDateBounds({ preset: "7d" }, now)).toEqual({
      after: midnight(2026, 11, 3),
    });
    expect(searchDateBounds({ preset: "30d" }, now)).toEqual({
      after: midnight(2026, 10, 11),
    });
  });

  it("includes the whole last day of a custom range", () => {
    // `before` is exclusive in the API, so the bound is the next midnight.
    expect(
      searchDateBounds(
        { preset: "custom", from: "2026-11-01", to: "2026-11-05" },
        now,
      ),
    ).toEqual({ after: midnight(2026, 11, 1), before: midnight(2026, 11, 6) });
  });

  it("reads a backwards range in order and an empty field as no bound", () => {
    expect(
      searchDateBounds(
        { preset: "custom", from: "2026-11-05", to: "2026-11-01" },
        now,
      ),
    ).toEqual({ after: midnight(2026, 11, 1), before: midnight(2026, 11, 6) });
    expect(
      searchDateBounds({ preset: "custom", to: "2026-11-05" }, now),
    ).toEqual({ before: midnight(2026, 11, 6) });
    expect(searchDateBounds({ preset: "custom" }, now)).toEqual({});
  });

  it("sends no bound for a year still being typed", () => {
    // A date field reports 0002, 0020, 0202 on the way to 2026.
    expect(
      searchDateBounds({ preset: "custom", from: "0202-11-01" }, now),
    ).toEqual({});
  });

  it("ignores custom dates left behind under a preset", () => {
    expect(
      searchDateBounds({ preset: "today", from: "2026-01-01" }, now),
    ).toEqual({ after: midnight(2026, 11, 10) });
  });
});

describe("searchDateBounds away from UTC", () => {
  // CI runs web specs in UTC, where local midnight is UTC midnight and every
  // day is 24 hours, so the cases above cannot tell the two apart.
  afterEach(() => vi.unstubAllEnvs());

  it("uses the member's midnight, not UTC's", () => {
    vi.stubEnv("TZ", "America/New_York");
    const now = new Date("2026-11-10T20:30:00Z"); // 3:30 PM in New York

    expect(searchDateBounds({ preset: "today" }, now)).toEqual({
      after: "2026-11-10T05:00:00.000Z",
    });
    expect(
      searchDateBounds(
        { preset: "custom", from: "2026-11-01", to: "2026-11-05" },
        now,
      ),
    ).toEqual({
      // Nov 1 was still daylight time (UTC-4); Nov 6 is standard (UTC-5).
      after: "2026-11-01T04:00:00.000Z",
      before: "2026-11-06T05:00:00.000Z",
    });
  });

  it("counts calendar days across a clock change, not 24-hour blocks", () => {
    vi.stubEnv("TZ", "America/New_York");
    const now = new Date("2026-11-10T20:30:00Z");

    // Oct 11 was daylight time: its midnight is 04:00Z, which 30 x 24h misses.
    expect(searchDateBounds({ preset: "30d" }, now)).toEqual({
      after: "2026-10-11T04:00:00.000Z",
    });
  });
});
