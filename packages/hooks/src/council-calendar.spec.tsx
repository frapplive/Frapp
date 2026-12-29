// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  events: undefined as unknown[] | undefined,
  event: undefined as unknown,
  council: "council-1",
  read: null as string | null,
}));
vi.mock("./use-council-events", () => ({
  useCouncilEvents: () => ({ data: state.events, isError: false }),
  useCouncilEvent: (id: string | null) => {
    state.read = id;
    const data = id ? state.event : undefined;
    return {
      data,
      failureCount: 0,
      errorUpdateCount: 0,
      fetchStatus: id && !data ? "fetching" : "idle",
    };
  },
}));

vi.mock("./use-frapp-client", async (original) => ({
  ...(await original<typeof import("./use-frapp-client")>()),
  useActiveChapterId: () => state.council,
}));

import { useCalendarMonth, useCalendarSchedule } from "./calendar-view";
import {
  useCouncilCalendarData,
  useCouncilNext,
  councilNextSmallTicket,
  councilNextTicket,
} from "./council-calendar";

const NOON = new Date(2026, 11, 28, 12);
const event = (name: string, day: number, from: number, to: number) => ({
  id: name,
  name,
  description: null,
  location: "Harlan 110",
  starts_at: new Date(2026, 11, day, from).toISOString(),
  ends_at: new Date(2026, 11, day, to).toISOString(),
  chapter_ids: null,
  need_kind: "number",
  need_value: 6,
  need_roles: [],
  check_in_open: true,
  check_in_used: true,
});
const TRAINING = event("Risk management training", 28, 11, 15);
const MEETING = event("Presidents' meeting", 30, 18, 19);

const next = () => {
  const { row, here } = renderHook(() => useCouncilNext({ counted: true }))
    .result.current;
  return row && councilNextTicket(row, here, NOON);
};

/** A council's own events on the calendar every chapter has (#9148). */
describe("a council's calendar", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOON });
    state.events = [MEETING, TRAINING];
    state.event = undefined;
  });
  afterEach(() => vi.useRealTimers());

  it("puts each event on its day, with what it asks and its kind's color", () => {
    const { result } = renderHook(() => {
      const data = useCouncilCalendarData();
      return {
        days: useCalendarSchedule(data, NOON, "2026-12-28").days,
        month: useCalendarMonth(data, NOON, "2026-12-28"),
      };
    });
    expect(result.current.days.map(({ day }) => day)).toEqual([
      "2026-12-28",
      "2026-12-30",
    ]);
    expect(result.current.days[1]!.rows).toMatchObject([
      {
        place: "Harlan 110 · 6 from each chapter",
        color: "sand",
        picture: "gavel",
      },
    ]);
    const wall = result.current.month.weeks.flat();
    expect(wall.find(({ day }) => day === "2026-12-30")?.events).toMatchObject([
      { color: "sand" },
    ]);
  });

  it("says who is here on the one that is on", () => {
    state.event = {
      ...TRAINING,
      people: 9,
      chapters: [
        { needed: 6, here: 8 },
        { needed: 6, here: 1 },
      ],
    };
    const drawn = next();
    expect(state.read).toBe(TRAINING.id);
    expect(drawn?.ticket).toMatchObject({
      title: TRAINING.name,
      place: "Harlan 110 · 7 of 12 here",
      until: "Now, until 3:00 PM",
      day: undefined,
      next: true,
    });
  });

  it("holds a page back for who is here, but never one already drawn", () => {
    const draw = () => renderHook(() => useCouncilNext({ counted: true }));
    expect(draw().result.current.state).toBe("coming");

    // Seven o'clock comes with the page up: its event goes on.
    state.events = [MEETING];
    const { result, rerender } = draw();
    expect(result.current.state).toBe("in");
    state.events = [TRAINING];
    rerender();
    expect(state.read).toBe(TRAINING.id);
    expect(result.current).toMatchObject({ state: "in", here: null });

    // Another council's page is a new one.
    state.council = "council-2";
    rerender();
    expect(result.current.state).toBe("coming");
    state.council = "council-1";
  });

  it("says the day of the one ahead, and reads nothing more", () => {
    state.events = [MEETING];
    const drawn = next();
    expect(state.read).toBeNull();
    expect(drawn?.ticket).toMatchObject({
      day: "Wednesday",
      place: "Harlan 110 · 6 from each chapter",
    });
    expect(drawn?.label).toMatch(/^Wednesday, Presidents' meeting, /);
  });

  it("has none once every event is over", () => {
    state.events = [event("Kickoff", 27, 9, 10)];
    expect(next()).toBeNull();
  });

  it("says until when, or which day, on the sidebar's small one", () => {
    const small = () =>
      councilNextSmallTicket(
        renderHook(() => useCouncilNext()).result.current.row!,
        NOON,
      );
    expect(small().ticket.place).toBe("Until 3:00 PM · Harlan 110");
    expect(state.read).toBeNull();
    state.events = [MEETING];
    expect(small().ticket.place).toBe("Wednesday · Harlan 110");
  });
});
