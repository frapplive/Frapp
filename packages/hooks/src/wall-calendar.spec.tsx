/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarData } from "./calendar-view";
import { dropAllKeptDrafts } from "./kept-drafts";
import { useWallCalendar, useWallPage } from "./wall-calendar";

const NOW = new Date(2026, 11, 24, 9);
const TODAY = "2026-12-24";

beforeEach(() => dropAllKeptDrafts());

/** The page as a screen holds it, with the day picked beside it. */
function wall(start = TODAY, asked = false) {
  const onDay = vi.fn();
  const view = renderHook(
    ({ day }: { day: string }) => useWallPage(day, onDay, NOW, { asked }),
    { initialProps: { day: start } },
  );
  return {
    onDay,
    move: (day: string) => view.rerender({ day }),
    unmount: view.unmount,
    get now() {
      return view.result.current;
    },
  };
}

describe("the wall's page", () => {
  it("turns a week at a time, and a month at a time pulled down", () => {
    const page = wall();
    act(() => page.now.turn(1));
    expect(page.now.page).toBe("2026-12-31");
    act(() => page.now.setOpen(true));
    act(() => page.now.turn(1));
    expect(page.now.page).toBe("2027-01-01");
    act(() => page.now.turn(1));
    expect(page.now.page).toBe("2027-02-01");
    // Turning it picks nothing: the list under it stays where it is.
    expect(page.onDay).not.toHaveBeenCalled();
  });

  it("is on the day picked again, turned back to where that is", () => {
    const page = wall();
    act(() => page.now.setOpen(true));
    act(() => page.now.turn(1));
    act(() => page.now.turn(-1));
    expect(page.now.page).toBe(TODAY);
    expect(page.now.toToday).toBeUndefined();
    act(() => page.now.setOpen(false));
    act(() => page.now.turn(1));
    act(() => page.now.turn(-1));
    expect(page.now.toToday).toBeUndefined();
  });

  it("offers the way to today from another page, and from another day", () => {
    const page = wall();
    expect(page.now.toToday).toBeUndefined();
    act(() => page.now.turn(-1));
    act(() => page.now.toToday?.());
    expect(page.now.page).toBe(TODAY);
    expect(page.onDay).toHaveBeenLastCalledWith(null);
    page.move("2026-12-29");
    expect(page.now.toToday).toBeDefined();
  });

  it("picks today as no day at all, so tomorrow opens on tomorrow", () => {
    const page = wall();
    act(() => page.now.pick("2026-12-29"));
    expect(page.onDay).toHaveBeenLastCalledWith("2026-12-29");
    act(() => page.now.pick(TODAY));
    expect(page.onDay).toHaveBeenLastCalledWith(null);
  });

  it("is where it was left, until an address names a day", () => {
    const first = wall();
    act(() => first.now.turn(1));
    first.unmount();
    expect(wall().now.page).toBe("2026-12-31");
    expect(wall("2026-12-02", true).now.page).toBe("2026-12-02");
  });

  it("follows the day an address moves to while it is open", () => {
    const page = wall();
    act(() => page.now.turn(1));
    page.move("2026-12-02");
    expect(page.now.page).toBe("2026-12-02");
  });
});

describe("the wall's days", () => {
  const event = (id: string, day: string, type: string | null) => ({
    id,
    name: id,
    location: null,
    start_time: `${day}T18:00:00`,
    end_time: `${day}T19:00:00`,
    point_value: null,
    event_type_id: type,
    attendance: {},
  });
  const data = {
    events: [
      event("Study hall", "2026-12-25", "t"),
      event("Dinner", "2026-12-25", null),
      event("Mixer", "2026-12-26", "t"),
      event("Photos", "2026-12-26", "t"),
      event("Meeting", "2026-12-26", "t"),
      event("Late show", "2026-12-26", "t"),
    ],
    tasks: [
      { kind: "mine", key: "a", state: "open", day: "2026-12-25" },
      { kind: "mine", key: "b", state: "open", day: "2026-12-25" },
    ],
    birthdays: [
      { kind: "birthdays", key: "c", title: "Jo", day: "2026-12-25" },
    ],
    types: [{ id: "t", name: "Study", color: "teal" }],
    picks: {
      scope: "chapter",
      required: false,
      hiddenTypes: new Set(),
      showTasks: true,
      showBirthdays: true,
    },
    attendance: { invited: () => true, required: () => false },
  } as unknown as CalendarData;
  const shown = (page: string, day = TODAY) =>
    renderHook(() => useWallCalendar(data, NOW, { page, day })).result.current;

  it("name the month they are in, and hold up the week of the page", () => {
    const { title, weeks } = shown("2027-01-01");
    expect(title).toBe("January 2027");
    const [week] = weeks.filter((one) => one.shown);
    expect(week!.days.map(({ number, outside }) => [number, outside])).toEqual([
      ["27", true],
      ["28", true],
      ["29", true],
      ["30", true],
      ["31", true],
      ["1", false],
      ["2", false],
    ]);
  });

  it("have a dot for each event, and one for tasks and birthdays, three at most", () => {
    const days = shown(TODAY, "2026-12-25").weeks.flatMap((week) => week.days);
    const on = (day: string) => days.find((one) => one.day === day)!;
    expect(on("2026-12-25").dots).toEqual(["teal", "plain", "plain"]);
    expect(on("2026-12-26").dots).toEqual(["teal", "teal", "teal"]);
    expect(on(TODAY)).toMatchObject({ dots: [], today: true, picked: false });
    expect(on("2026-12-25").picked).toBe(true);
  });

  it("say aloud everything that is on them", () => {
    const days = shown(TODAY).weeks.flatMap((week) => week.days);
    const said = days.find((one) => one.day === "2026-12-25")!.label;
    expect(said).toMatch(
      /^Friday, December 25: Study hall, Dinner, Jo.*2 tasks due$/,
    );
  });
});
