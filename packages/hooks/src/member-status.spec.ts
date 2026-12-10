import { describe, expect, it, test } from "vitest";
import {
  dndEndsAt,
  endOfToday,
  initialLineDuration,
  lineEndsAt,
  lineProblem,
  lineWrite,
  nextStatusChangeAt,
  ownStatusAt,
  tomorrowMorning,
  untilLabel,
} from "./member-status";

const NOW = Date.parse("2026-11-09T15:30:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

describe("ownStatusAt", () => {
  test("a member who never saved is Online with no line", () => {
    expect(ownStatusAt({}, NOW)).toEqual({
      status: "online",
      statusEndsAt: null,
      line: null,
      lineEndsAt: null,
    });
  });

  test("a status and line before their end times hold", () => {
    const own = ownStatusAt(
      {
        status: "dnd",
        status_expires_at: iso(NOW + 1000),
        custom_status: "In class",
        custom_status_expires_at: iso(NOW + 2000),
      },
      NOW,
    );
    expect(own).toEqual({
      status: "dnd",
      statusEndsAt: NOW + 1000,
      line: "In class",
      lineEndsAt: NOW + 2000,
    });
    expect(nextStatusChangeAt(own)).toBe(NOW + 1000);
  });

  // The server's own read rule, applied to what a tab already holds.
  test("past their end times, the status reads Online and the line none", () => {
    const own = ownStatusAt(
      {
        status: "dnd",
        status_expires_at: iso(NOW),
        custom_status: "In class",
        custom_status_expires_at: iso(NOW - 1),
      },
      NOW,
    );
    expect(own).toEqual({
      status: "online",
      statusEndsAt: null,
      line: null,
      lineEndsAt: null,
    });
    expect(nextStatusChangeAt(own)).toBeNull();
  });

  test("an unknown stored status reads Online rather than inventing one", () => {
    expect(ownStatusAt({ status: "away" }, NOW).status).toBe("online");
  });
});

describe("end times", () => {
  test("DND for 1 and 8 hours, and no end for until I turn it off", () => {
    const now = new Date(NOW);
    expect(dndEndsAt("1h", now)).toBe(iso(NOW + 60 * 60 * 1000));
    expect(dndEndsAt("8h", now)).toBe(iso(NOW + 8 * 60 * 60 * 1000));
    expect(dndEndsAt(null, now)).toBeNull();
  });

  test("until tomorrow is 8:00 AM on the next local day", () => {
    const now = new Date(2026, 10, 9, 23, 30);
    const end = tomorrowMorning(now);
    expect([end.getFullYear(), end.getMonth(), end.getDate()]).toEqual([
      2026, 10, 10,
    ]);
    expect([end.getHours(), end.getMinutes()]).toEqual([8, 0]);
    expect(dndEndsAt("tomorrow", now)).toBe(end.toISOString());
  });

  // After midnight, "tomorrow" means this morning, not the morning after.
  test("until tomorrow, picked after midnight, ends at 8:00 AM that morning", () => {
    const end = tomorrowMorning(new Date(2026, 10, 10, 0, 30));
    expect([end.getDate(), end.getHours()]).toEqual([10, 8]);
    const atEight = tomorrowMorning(new Date(2026, 10, 10, 8, 0));
    expect([atEight.getDate(), atEight.getHours()]).toEqual([11, 8]);
  });

  test("Today ends at the next local midnight", () => {
    const now = new Date(2026, 10, 9, 15, 30);
    const end = endOfToday(now);
    expect([end.getDate(), end.getHours(), end.getMinutes()]).toEqual([
      10, 0, 0,
    ]);
    expect(lineEndsAt("today", now)).toBe(end.toISOString());
  });

  test("the line's fixed durations, and Don't clear", () => {
    const now = new Date(NOW);
    expect(lineEndsAt("30m", now)).toBe(iso(NOW + 30 * 60 * 1000));
    expect(lineEndsAt("1h", now)).toBe(iso(NOW + 60 * 60 * 1000));
    expect(lineEndsAt("4h", now)).toBe(iso(NOW + 4 * 60 * 60 * 1000));
    expect(lineEndsAt(null, now)).toBeNull();
  });

  // The API's instant rule needs an explicit offset; `Z` is one.
  test("every end time carries an explicit offset", () => {
    expect(dndEndsAt("1h", new Date(NOW))).toMatch(/Z$/);
    expect(lineEndsAt("today", new Date(NOW))).toMatch(/Z$/);
  });
});

describe("lineProblem", () => {
  test("80 code points pass and 81 don't, counted as the API counts", () => {
    expect(lineProblem("x".repeat(80), 80)).toBeNull();
    expect(lineProblem("x".repeat(81), 80)).toMatch(/80 characters/);
    // One emoji is two UTF-16 units but one code point.
    expect(lineProblem("😀".repeat(80), 80)).toBeNull();
  });

  test("a pasted line break is refused", () => {
    expect(lineProblem("one\ntwo", 80)).toMatch(/one line/);
    expect(lineProblem("one\u2028two", 80)).toMatch(/one line/);
    // C1, as the API's \p{Cc} refuses: U+0085 is a line break.
    expect(lineProblem("one\u0085two", 80)).toMatch(/one line/);
  });

  test("surrounding spaces don't count against the cap", () => {
    expect(lineProblem(`  ${"x".repeat(80)}  `, 80)).toBeNull();
  });
});

describe("untilLabel", () => {
  test("writes a later day's weekday out, never abbreviated", () => {
    const now = new Date(2026, 10, 9, 10, 0);
    const end = new Date(2026, 10, 10, 8, 0).getTime();
    expect(untilLabel(end, now)).toMatch(/^Until Tuesday,? 8:00\sAM$/);
  });
});

describe("lineWrite and initialLineDuration (Done on a custom line)", () => {
  const now = new Date("2026-12-10T15:00:00");
  const base = { current: "At practice", now };
  it("an unchanged Done writes nothing", () => {
    expect(
      lineWrite({
        ...base,
        typed: "At practice ",
        touchedClearAfter: false,
        clearAfter: "today",
      }),
    ).toBeNull();
    expect(
      lineWrite({
        current: null,
        typed: "",
        touchedClearAfter: true,
        clearAfter: "1h",
        now,
      }),
    ).toBeNull();
  });
  it("a changed Clear after alone is written", () => {
    expect(
      lineWrite({
        ...base,
        typed: "At practice",
        touchedClearAfter: true,
        clearAfter: "1h",
      }),
    ).toEqual({
      line: "At practice",
      endsAt: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
    });
  });
  it("changed text is written with the pick, and a blank line clears", () => {
    expect(
      lineWrite({
        ...base,
        typed: "Studying",
        touchedClearAfter: false,
        clearAfter: null,
      }),
    ).toEqual({ line: "Studying", endsAt: null });
    expect(
      lineWrite({
        ...base,
        typed: "  ",
        touchedClearAfter: false,
        clearAfter: "today",
      }),
    ).toEqual({ line: null, endsAt: null });
  });
  it("starts on Don't clear for a line that never clears, else Today", () => {
    expect(initialLineDuration({ line: "x", lineEndsAt: null })).toBeNull();
    expect(initialLineDuration({ line: "x", lineEndsAt: 1 })).toBe("today");
    expect(initialLineDuration(null)).toBe("today");
  });
});
