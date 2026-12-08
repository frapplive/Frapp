import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localIsoDate } from "@repo/formatting";
import {
  DEFAULT_CALENDAR_PICKS,
  readCalendarEvents,
  type CalendarData,
  type CalendarPicks,
  type CalendarTask,
} from "@repo/hooks";
import type { RequiredEvent } from "@repo/hooks/use-activity-required-events";
import { CalendarPage } from "./calendar-page";

/**
 * Calendar in the new look (#7002, #7003): Schedule's days and rows, the
 * overdue row, Mine and Whole chapter, Required with how each went, the
 * event types filter, Month's grid, and `?day=`.
 */

// Thursday, December 3, at noon, built from local parts so the days hold
// in any time zone.
const NOW = new Date(2026, 11, 3, 12, 0);
const at = (offset: number, hour: number) =>
  new Date(2026, 11, 3 + offset, hour, 0).toISOString();
const day = (offset: number) =>
  localIsoDate(new Date(2026, 11, 3 + offset, 12, 0));

const state = vi.hoisted(() => ({
  data: null as unknown,
  params: new URLSearchParams(),
  push: vi.fn(),
  permissions: ["members:view", "events:create"] as string[],
  hold: null as string | null,
  scrolled: [] as (string | null)[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push }),
  useSearchParams: () => state.params,
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("../ui/scroll-within", () => ({
  scrollWithin: (node: Element | null) =>
    state.scrolled.push(node ? node.id : null),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useNow: () => NOW.getTime(),
  useCalendarData: () => state.data,
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

function event(
  id: string,
  name: string,
  offset: number,
  hour: number,
  extra = {},
) {
  return {
    id,
    name,
    location: "Chapter house",
    start_time: at(offset, hour),
    end_time: at(offset, hour + 1),
    point_value: 5,
    event_type_id: "t-chapter",
    is_mandatory: false,
    ...extra,
  };
}

function task(
  id: string,
  title: string,
  offset: number,
  state = "open",
): CalendarTask {
  return {
    kind: "mine",
    key: `task:${id}`,
    taskId: id,
    title,
    day: day(offset),
    dueAt: null,
    dueMinute: null,
    timeLabel: null,
    state,
    label: "To do",
    createdBy: null,
  } as CalendarTask;
}

const INVITED = new Set(["power", "required"]);

function calendar(
  picks: Partial<CalendarPicks> = {},
  extra: Partial<CalendarData> = {},
): CalendarData {
  const setPicks = vi.fn((change: Partial<CalendarPicks>) => {
    state.data = calendar({ ...picks, ...change }, extra);
    view?.rerender(<CalendarPage />);
  });
  const events = readCalendarEvents([
    event("power", "Power Point Night", 1, 20),
    event("open", "Open game night", 1, 21),
    event("required", "House cleanup", 3, 14, { is_mandatory: true }),
  ]);
  return {
    picks: { ...DEFAULT_CALENDAR_PICKS, ...picks },
    setPicks,
    events,
    types: [
      { id: "t-chapter", name: "Chapter", color: "amber" },
      { id: "t-social", name: "Social", color: "sky" },
    ],
    tasks: [
      task("housing", "Submit your spring housing form", 0),
      task("old", "Return the cash box", -3, "overdue"),
    ],
    birthdays: [
      {
        kind: "birthdays",
        key: "b1",
        title: "Jordan Ellis",
        userId: "u1",
        day: day(4),
      },
    ],
    attendance: {
      invited: (fields) =>
        events.some((e) => e.attendance === fields && INVITED.has(e.id)),
      required: (fields) => fields.is_mandatory === true,
    },
    requiredEvents: undefined,
    tasksLoading: false,
    loading: false,
    failed: false,
    retrying: false,
    retry: vi.fn(),
    ...extra,
  } as CalendarData;
}

let view: ReturnType<typeof render> | null = null;

beforeEach(() => {
  state.params = new URLSearchParams();
  state.data = calendar();
  state.push.mockReset();
  state.permissions = ["members:view", "events:create"];
  state.hold = null;
  state.scrolled = [];
  Element.prototype.scrollTo = vi.fn();
});

afterEach(() => {
  cleanup();
  view = null;
});

function draw() {
  view = render(<CalendarPage />);
  return view;
}

describe("Schedule", () => {
  it("opens on Today with its tasks, the overdue row, and Mine's events", () => {
    draw();
    expect(
      screen.getByRole("tab", { name: "Schedule", selected: true }),
    ).toBeTruthy();
    const today = screen.getByRole("region", { name: /^Today/ });
    expect(within(today).getByText("1 overdue task")).toBeTruthy();
    expect(within(today).getByText(/^It was due /)).toBeTruthy();
    expect(
      within(today).getByRole("link", {
        name: /Submit your spring housing form/,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Power Point Night" }),
    ).toBeTruthy();
    // Not invited: hidden under Mine.
    expect(screen.queryByText("Open game night")).toBeNull();
    // Required of the viewer says so.
    const cleanup = screen
      .getByRole("link", { name: "House cleanup" })
      .closest("[role=listitem]") as HTMLElement;
    expect(within(cleanup).getByText("Required")).toBeTruthy();
    expect(screen.getByText("Jordan Ellis's birthday")).toBeTruthy();
  });

  it("shows every event it can see under Whole chapter", async () => {
    draw();
    await userEvent.click(screen.getByRole("radio", { name: "Whole chapter" }));
    expect(screen.getByRole("link", { name: "Open game night" })).toBeTruthy();
  });

  it("hides an event type from the filter", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "2 event types shown" }),
    );
    await userEvent.click(screen.getByRole("checkbox", { name: /Chapter/ }));
    expect(
      screen.queryByRole("link", { name: "Power Point Night" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "1 of 2 event types shown" }),
    ).toBeTruthy();
  });

  it("opens an event on its page", () => {
    draw();
    expect(
      screen
        .getByRole("link", { name: "Power Point Night" })
        .getAttribute("href"),
    ).toBe("/events?event=power");
  });

  it("goes to Tasks from the overdue row", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: "1 overdue task" }),
    );
    expect(
      screen.getByRole("tab", { name: "Tasks", selected: true }),
    ).toBeTruthy();
  });

  it("lands on the day a link names", () => {
    state.params = new URLSearchParams({ day: day(3) });
    draw();
    expect(state.scrolled).toEqual([`calendar-day-${day(3)}`]);
  });

  it("reads a date the calendar doesn't have as no day", () => {
    state.params = new URLSearchParams({ day: "2026-02-31" });
    draw();
    expect(state.scrolled).toEqual([]);
    expect(
      screen.getAllByRole("region")[0]!.getAttribute("aria-label"),
    ).toMatch(/^Today/);
  });

  it("lists a past day a link names", () => {
    state.params = new URLSearchParams({ day: day(-2) });
    draw();
    expect(
      screen.getAllByRole("region")[0]!.getAttribute("aria-label"),
    ).not.toMatch(/^Today/);
  });
});

describe("Required", () => {
  const required = (
    id: string,
    offset: number,
    status: RequiredEvent["status"],
  ) =>
    ({
      event: event(id, `Chapter ${id}`, offset, 18),
      status,
      marked_by: null,
      excuse_pending: false,
    }) as unknown as RequiredEvent;

  it("lists what is coming, then the semester's closed ones with how each went, and no count", () => {
    state.data = calendar(
      { required: true },
      {
        requiredEvents: [
          required("a", -7, "PRESENT"),
          required("b", -4, "ABSENT"),
          required("c", 3, null),
        ],
      },
    );
    draw();
    expect(
      screen.getByRole("button", { name: "Required", pressed: true }),
    ).toBeTruthy();
    expect(screen.queryByText(/overdue/)).toBeNull();
    expect(screen.getByText("Earlier this semester")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Missed" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Attended" })).toBeTruthy();
    expect(screen.queryByText(/of \d+/)).toBeNull();
  });
});

describe("Month", () => {
  it("draws the month with each day's events and tasks, and a day opens it in Schedule", async () => {
    draw();
    await userEvent.click(screen.getByRole("tab", { name: "Month" }));
    const grid = screen.getByRole("grid", { name: "December" });
    expect(
      within(grid).getByRole("link", { name: "Power Point Night" }),
    ).toBeTruthy();
    const today = within(grid)
      .getAllByRole("gridcell")
      .find((cell) => cell.getAttribute("aria-current") === "date")!;
    expect(within(today).getByText("1 task due")).toBeTruthy();
    expect(
      within(today)
        .getByRole("link", { name: /Submit|1 task due/ })
        .getAttribute("href"),
    ).toBe(`/events?day=${day(0)}`);
    // Pressing a day goes back to Schedule, even the day already named.
    state.params = new URLSearchParams({ day: day(0) });
    view!.rerender(<CalendarPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Month" }));
    await userEvent.click(
      screen
        .getAllByRole("gridcell")
        .find((cell) => cell.getAttribute("aria-current") === "date")!
        .querySelector("a")!,
    );
    expect(
      screen.getByRole("tab", { name: "Schedule", selected: true }),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("tab", { name: "Month" }));
    await userEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("grid", { name: /January/ })).toBeTruthy();
  });
});

describe("states", () => {
  it("says the calendar couldn't load", () => {
    state.data = calendar({}, { failed: true });
    draw();
    expect(screen.getByText("The calendar couldn't load.")).toBeTruthy();
  });

  it("draws New event for who may make one, which opens today's form", async () => {
    draw();
    await userEvent.click(screen.getByRole("button", { name: "New event" }));
    expect(state.push).toHaveBeenCalledWith("/events?new=1");
  });

  it("draws no New event for a member who can't make one", () => {
    state.permissions = ["members:view"];
    draw();
    expect(screen.queryByRole("button", { name: "New event" })).toBeNull();
  });
});
