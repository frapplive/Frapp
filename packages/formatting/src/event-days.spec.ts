import { describe, expect, it } from "vitest";
import { datedEventDays, eventDayKeys, eventsByDay } from "./event-days";

/** A timed event at a local wall-clock time, so the spec reads in any zone. */
const timed = (id: string, day: number, hour: number) => ({
  id,
  start_time: new Date(2026, 10, day, hour).toISOString(),
  timing: "timed",
});

// Stored with a saver's midnight five hours west of UTC: never read for its day.
const formal = {
  id: "formal",
  start_time: "2026-11-20T05:00:00.000Z",
  timing: "all_day",
  start_date: "2026-11-20",
  end_date: "2026-11-22",
};
const tbd = {
  id: "tbd",
  start_time: "2026-11-21T05:00:00.000Z",
  timing: "time_tbd",
  start_date: "2026-11-21",
  end_date: null,
};

describe("which days an event sits on (#6098)", () => {
  it("files a timed event on its start's local day", () => {
    expect(eventDayKeys(timed("a", 9, 19))).toEqual(["2026-11-09"]);
  });

  it("files a dated event on each of its own days, never by its instants", () => {
    expect(eventDayKeys(formal)).toEqual([
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
    ]);
    expect(eventDayKeys(tbd)).toEqual(["2026-11-21"]);
  });

  it("leads each day with its dated events, timed ones after in order", () => {
    const byDay = eventsByDay([timed("early", 21, 9), formal, tbd]);
    expect(byDay.get("2026-11-21")?.map((event) => event.id)).toEqual([
      "formal",
      "tbd",
      "early",
    ]);
    expect(byDay.get("2026-11-22")?.map((event) => event.id)).toEqual([
      "formal",
    ]);
    expect(byDay.has("2026-11-23")).toBe(false);
  });
});

describe("an event running past midnight (#5879)", () => {
  // 12:02 AM on Sunday, November 22, 2026; the event began at 11:57 PM.
  const justAfterMidnight = new Date(2026, 10, 22, 0, 2);
  const overnight = {
    id: "overnight",
    timing: "timed",
    start_time: new Date(2026, 10, 21, 23, 57).toISOString(),
    end_time: new Date(2026, 10, 22, 0, 57).toISOString(),
  };
  const later = {
    ...timed("later", 22, 9),
    end_time: new Date(2026, 10, 22, 10).toISOString(),
  };

  it("is filed under today too while it lasts, after the dated ones and before later ones", () => {
    const byDay = eventsByDay([overnight, formal, later], justAfterMidnight);
    expect(byDay.get("2026-11-22")?.map((event) => event.id)).toEqual([
      "formal",
      "overnight",
      "later",
    ]);
    expect(byDay.get("2026-11-21")?.map((event) => event.id)).toEqual([
      "formal",
      "overnight",
    ]);
  });

  it("stays only on the day it started once check-in has closed, or with no clock", () => {
    // It ended at 12:57; check-in takes 15 minutes' grace, to 1:12.
    const graceOpen = new Date(2026, 10, 22, 1, 10);
    expect(
      eventsByDay([overnight], graceOpen)
        .get("2026-11-22")
        ?.map((e) => e.id),
    ).toEqual(["overnight"]);
    const over = new Date(2026, 10, 22, 1, 13);
    expect(eventsByDay([overnight], over).get("2026-11-22")).toBeUndefined();
    expect(
      eventsByDay([overnight], over)
        .get("2026-11-21")
        ?.map((e) => e.id),
    ).toEqual(["overnight"]);
    expect(
      eventsByDay([overnight])
        .get("2026-11-21")
        ?.map((e) => e.id),
    ).toEqual(["overnight"]);
  });
});

describe("datedEventDays: a loosely typed row's dated days (#6098, #7000)", () => {
  it("answers a dated row's own days", () => {
    expect(datedEventDays(formal)).toEqual([
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
    ]);
  });

  it("answers null, never an empty list, for a timed row", () => {
    expect(datedEventDays(timed("a", 9, 19))).toBeNull();
  });

  it("answers null for anything that isn't a row", () => {
    expect(datedEventDays(null)).toBeNull();
    expect(datedEventDays("2026-11-20")).toBeNull();
  });

  it("drops malformed fields rather than reading them", () => {
    expect(
      datedEventDays({ timing: "all_day", start_date: 20261120 }),
    ).toBeNull();
  });
});
