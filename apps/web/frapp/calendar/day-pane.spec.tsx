import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CALENDAR_PICKS,
  readCalendarEvents,
  type CalendarData,
  type CalendarTask,
} from "@repo/hooks";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import {
  CalendarPanelHost,
  PANEL_LIST_MARK,
  usePanelDayBack,
  useRegisterDayItems,
  type PanelItem,
} from "./calendar-panel";
import { DayPane } from "./day-pane";

/**
 * Day pane beside Calendar's Month (#8480): tasks above events in
 * `calendarDay`'s order, row links keeping `day`, Escape and X dropping `day`,
 * weekday back crumb from an opened item, and the empty day's picture, line,
 * permissions, and paid-write hold.
 */

// Tuesday, December 8, 2026 at noon local time.
const NOW = new Date(2026, 11, 8, 12, 0);
const TODAY = "2026-12-08";
const OTHER_DAY = "2026-12-10";

const at = (dayOfMonth: number, hour: number) =>
  new Date(2026, 11, dayOfMonth, hour, 0).toISOString();

const state = vi.hoisted(() => ({
  data: null as unknown,
  params: new URLSearchParams(),
  push: vi.fn(),
  replace: vi.fn(),
  permissions: ["members:view", "events:create", "tasks:manage"] as string[],
  hold: null as string | null,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/events",
  useRouter: () => ({ push: state.push, replace: state.replace }),
  useSearchParams: () => state.params,
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("../events/event-menu", () => ({
  useEventMenu: () => ({ itemsFor: () => [], dialogs: null }),
}));
vi.mock("../tasks/task-menu", () => ({
  TaskMenuHost: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  useTaskRowMenu: () => [],
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useNow: () => NOW.getTime(),
  useCalendarData: () => state.data,
  useMyPermissions: () => ({
    data: { permissions: state.permissions },
  }),
  useMemberDisplayNames: () => new Map(),
  useViewerUserId: () => "me",
}));

function makeData(
  events: Record<string, unknown>[],
  tasks: CalendarTask[] = [],
  birthdays: CalendarData["birthdays"] = [],
): CalendarData {
  return {
    events: readCalendarEvents(events),
    birthdays,
    tasks,
    types: [],
    picks: DEFAULT_CALENDAR_PICKS,
    setPicks: vi.fn(),
    requiredEvents: [],
    words: { point: "point", points: "points" },
    tasksLoading: false,
    attendance: { invited: () => true, required: () => false },
    minutesLines: new Map(),
    loading: false,
    failed: false,
    retrying: false,
    retry: vi.fn(),
  };
}

beforeEach(() => {
  state.params = new URLSearchParams(`day=${TODAY}`);
  state.push.mockReset();
  state.replace.mockReset();
  state.permissions = ["members:view", "events:create", "tasks:manage"];
  state.hold = null;
  state.data = makeData([]);
});

afterEach(cleanup);

describe("DayPane", () => {
  it("lists tasks above events in calendarDay's order and keeps day on row links", () => {
    state.data = makeData(
      [
        {
          id: "e-late",
          name: "Evening chapter",
          event_type: "meeting",
          start_time: at(8, 19),
          end_time: at(8, 20),
        },
        {
          id: "e-early",
          name: "Morning coffee",
          event_type: "social",
          start_time: at(8, 9),
          end_time: at(8, 10),
        },
      ],
      [
        {
          kind: "mine",
          key: "mine:t1",
          taskId: "t1",
          title: "Book the room",
          day: TODAY,
          dueAt: at(8, 17),
          dueMinute: 17 * 60,
          timeLabel: "5 PM",
          state: "open",
          label: "To do",
          createdBy: "exec",
        },
      ],
    );

    render(
      <CalendarPanelHost open={{ kind: "day", id: TODAY }}>
        <DayPane day={TODAY} />
      </CalendarPanelHost>,
    );

    expect(
      screen.getByRole("heading", { name: "Tuesday, December 8" }),
    ).toBeTruthy();

    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.textContent)).toEqual([
      expect.stringContaining("Book the room"),
      expect.stringContaining("Morning coffee"),
      expect.stringContaining("Evening chapter"),
    ]);
    expect(links[0]!.getAttribute("href")).toBe(`/events?day=${TODAY}&task=t1`);
    expect(links[1]!.getAttribute("href")).toBe(
      `/events?day=${TODAY}&event=e-early`,
    );
    expect(links[2]!.getAttribute("href")).toBe(
      `/events?day=${TODAY}&event=e-late`,
    );
  });

  it("drops day on Escape and on X", async () => {
    render(
      <CalendarPanelHost open={{ kind: "day", id: TODAY }}>
        <DayPane day={TODAY} />
      </CalendarPanelHost>,
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(state.replace).toHaveBeenLastCalledWith("/events");

    state.replace.mockClear();
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    expect(state.replace).toHaveBeenLastCalledWith("/events");
  });

  it("draws a weekday back crumb on an item opened with day, returning to /events?day=D", async () => {
    state.params = new URLSearchParams(`day=${TODAY}&event=e1`);

    function DockedItem() {
      const back = usePanelDayBack();
      return (
        <Pane width="side" aria-label="Evening chapter">
          <PaneHeader compact title="Evening chapter" back={back} />
        </Pane>
      );
    }

    render(
      <CalendarPanelHost open={{ kind: "event", id: "e1" }}>
        <DockedItem />
      </CalendarPanelHost>,
    );

    const backButton = screen.getByRole("button", { name: "Back to Tuesday" });
    await userEvent.click(backButton);
    expect(state.replace).toHaveBeenLastCalledWith(`/events?day=${TODAY}`);
  });

  it("draws DayArt, Nothing on this day / today, and permission-gated New buttons", async () => {
    // Non-today empty day with both permissions.
    state.params = new URLSearchParams(`day=${OTHER_DAY}`);
    const { container } = render(
      <CalendarPanelHost open={{ kind: "day", id: OTHER_DAY }}>
        <DayPane day={OTHER_DAY} />
      </CalendarPanelHost>,
    );

    expect(screen.getByText("Nothing on this day.")).toBeTruthy();
    const svg = container.querySelector("svg[viewBox='0 0 176 160']");
    expect(svg).toBeTruthy();
    expect(svg!.getAttribute("aria-hidden")).toBe("true");
    expect(svg!.textContent).toContain("10");

    await userEvent.click(screen.getByRole("button", { name: "New task" }));
    expect(state.push).toHaveBeenLastCalledWith(
      `/events?new=task&day=${OTHER_DAY}`,
    );
    await userEvent.click(screen.getByRole("button", { name: "New event" }));
    expect(state.push).toHaveBeenLastCalledWith(
      `/events?new=1&day=${OTHER_DAY}`,
    );

    // Today empty day says "Nothing on today."
    cleanup();
    state.params = new URLSearchParams(`day=${TODAY}`);
    render(
      <CalendarPanelHost open={{ kind: "day", id: TODAY }}>
        <DayPane day={TODAY} />
      </CalendarPanelHost>,
    );
    expect(screen.getByText("Nothing on today.")).toBeTruthy();
  });

  it("doesn't say a day is empty before its tasks are read", () => {
    state.params = new URLSearchParams(`day=${TODAY}`);
    state.data = { ...(state.data as object), tasksLoading: true };
    const { container } = render(
      <CalendarPanelHost open={{ kind: "day", id: TODAY }}>
        <DayPane day={TODAY} />
      </CalendarPanelHost>,
    );
    expect(screen.queryByText("Nothing on today.")).toBeNull();
    expect(container.querySelector("svg[viewBox='0 0 176 160']")).toBeNull();
  });

  it("gates New task and New event by permissions and greys both under the paid-write hold", () => {
    // Tasks only (tasks:manage + members:view)
    state.permissions = ["tasks:manage", "members:view"];
    render(
      <CalendarPanelHost open={{ kind: "day", id: OTHER_DAY }}>
        <DayPane day={OTHER_DAY} />
      </CalendarPanelHost>,
    );
    expect(screen.getByRole("button", { name: "New task" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New event" })).toBeNull();

    // Events only (events:create + members:view)
    cleanup();
    state.permissions = ["events:create", "members:view"];
    render(
      <CalendarPanelHost open={{ kind: "day", id: OTHER_DAY }}>
        <DayPane day={OTHER_DAY} />
      </CalendarPanelHost>,
    );
    expect(screen.queryByRole("button", { name: "New task" })).toBeNull();
    expect(screen.getByRole("button", { name: "New event" })).toBeTruthy();

    // Plain member sees neither button.
    cleanup();
    state.permissions = ["members:view"];
    render(
      <CalendarPanelHost open={{ kind: "day", id: OTHER_DAY }}>
        <DayPane day={OTHER_DAY} />
      </CalendarPanelHost>,
    );
    expect(screen.queryByRole("button", { name: "New task" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New event" })).toBeNull();

    // Paid-write hold greys both buttons (aria-disabled).
    cleanup();
    state.permissions = ["members:view", "events:create", "tasks:manage"];
    state.hold = "Plan on hold";
    render(
      <CalendarPanelHost open={{ kind: "day", id: OTHER_DAY }}>
        <DayPane day={OTHER_DAY} />
      </CalendarPanelHost>,
    );
    expect(
      screen
        .getByRole("button", { name: "New task" })
        .getAttribute("aria-disabled"),
    ).toBe("true");
    expect(
      screen
        .getByRole("button", { name: "New event" })
        .getAttribute("aria-disabled"),
    ).toBe("true");
  });

  it("steps through the day's registered order when the open item is on that day, and falls back to drawn items otherwise", () => {
    const dayItems: PanelItem[] = [
      { kind: "task", id: "t1" },
      { kind: "event", id: "e-early" },
      { kind: "event", id: "e-late" },
    ];

    function Host({ open }: { open: PanelItem }) {
      function List() {
        useRegisterDayItems(dayItems);
        return (
          <div {...{ [PANEL_LIST_MARK]: "" }}>
            <a href={`/events?day=${TODAY}&event=e-other-1`}>Other 1</a>
            <a href={`/events?day=${TODAY}&event=e-other-2`}>Other 2</a>
          </div>
        );
      }
      return (
        <CalendarPanelHost open={open}>
          <List />
        </CalendarPanelHost>
      );
    }

    // Open item is on the open day: Down steps to the day's next row and keeps `day`,
    // Up steps to the day's previous row and keeps `day`.
    state.params = new URLSearchParams(`day=${TODAY}&event=e-early`);
    const { rerender } = render(
      <Host open={{ kind: "event", id: "e-early" }} />,
    );

    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(state.replace).toHaveBeenLastCalledWith(
      `/events?day=${TODAY}&event=e-late`,
    );

    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(state.replace).toHaveBeenLastCalledWith(
      `/events?day=${TODAY}&task=t1`,
    );

    // Open item is NOT on the open day (e.g. a chip clicked from another day in Month):
    // Down falls back to the drawn list and keeps `day`.
    state.replace.mockClear();
    state.params = new URLSearchParams(`day=${TODAY}&event=e-other-1`);
    rerender(<Host open={{ kind: "event", id: "e-other-1" }} />);

    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(state.replace).toHaveBeenLastCalledWith(
      `/events?day=${TODAY}&event=e-other-2`,
    );
  });
});
