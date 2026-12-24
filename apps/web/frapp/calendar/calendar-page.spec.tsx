import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import { localIsoDate } from "@repo/formatting";
import {
  CALENDAR_WORDS,
  DEFAULT_CALENDAR_PICKS,
  readCalendarEvents,
  type CalendarData,
  type CalendarPicks,
  type CalendarTask,
} from "@repo/hooks";
import type { RequiredEvent } from "@repo/hooks/use-activity-required-events";
import type { TaskViewScope } from "@repo/hooks/calendar-task-view";
import { calendarPostingPath } from "../tasks/task-paths";
import { CalendarPanelHost } from "./calendar-panel";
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
  nudge: vi.fn(),
  nudgeMany: vi.fn(),
  data: null as unknown,
  params: new URLSearchParams(),
  push: vi.fn(),
  replace: vi.fn(),
  permissions: ["members:view", "events:create"] as string[],
  hold: null as string | null,
  chatOnly: false,
  scrolled: [] as (string | null)[],
  tasks: [] as Record<string, unknown>[],
  open: [] as Record<string, unknown>[],
  suggestions: [] as Record<string, unknown>[],
  meetings: [] as Record<string, unknown>[],
  claim: vi.fn(),
  alreadyPlanned: vi.fn(async () => ({
    ok: true,
    line: "Noted, it's already planned",
  })),
  notThisYear: vi.fn(async () => ({
    ok: true,
    line: "Not suggested again this year",
  })),
  markDone: vi.fn(() => Promise.resolve()),
  reopen: vi.fn(() => Promise.resolve()),
  toasts: [] as {
    line: string;
    action?: { label: string; onAction: () => void };
  }[],
  updateTask:
    vi.fn<(vars: unknown, options: { onSuccess: () => void }) => void>(),
}));

vi.mock("@repo/hooks/shell-look", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useShellLook: () => ({ access: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-task-nudges", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-nudges")>()),
  useNudgeTask: () => ({ mutate: state.nudge, isPending: false }),
  useNudgeTasks: () => ({ mutate: state.nudgeMany, isPending: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
  usePathname: () => "/events",
  useSearchParams: () => state.params,
}));
vi.mock("../shell/read-only-row", () => ({
  ReadOnlyRow: () => (state.chatOnly ? "Read only" : null),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({
    hold: state.hold,
    loading: false,
    chatOnly: state.chatOnly,
  }),
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (message: (typeof state.toasts)[number]) => state.toasts.push(message),
  ),
}));
vi.mock("../ui/scroll-within", () => ({
  scrollWithin: (node: Element | null) =>
    state.scrolled.push(node ? node.id : null),
}));
// Tasks (#7004): the real sections, over the reads set per case.
vi.mock("@repo/hooks/calendar-task-view", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/calendar-task-view")>();
  const { readTaskRows } = await import("@repo/hooks/task-page");
  return {
    ...real,
    useCalendarTaskView: (scope: TaskViewScope) => {
      const canManage = state.permissions.includes("tasks:manage");
      return {
        sections: real.calendarTaskView({
          tasks: readTaskRows(state.tasks),
          open: state.open as never,
          suggestions: state.suggestions as never,
          meetings: state.meetings as never,
          scope,
          viewerId: "me",
          canManage,
          nameOf: (id: string) => id,
          now: NOW,
        }),
        canManage,
        scopes: real.taskViewScopes(canManage),
        loading: false,
        failed: false,
        retrying: false,
        retry: vi.fn(),
      };
    },
  };
});
// This time last year's answers (#7811): their rules are the hook's own.
vi.mock("@repo/hooks/last-year-suggestions", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/last-year-suggestions")
  >()),
  useLastYearDecide: () => ({
    pending: null,
    alreadyPlanned: state.alreadyPlanned,
    notThisYear: state.notThisYear,
  }),
}));
vi.mock("@repo/hooks/use-task-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-page")>()),
  useTaskStatusMoves: () => ({
    markDone: state.markDone,
    reopen: state.reopen,
    start: vi.fn(() => Promise.resolve()),
    pending: false,
  }),
}));
// A task row's right click (#8003): the menu over the same reads.
vi.mock("@repo/hooks/use-task-row-menu", async (importOriginal) => {
  const { readTaskRows, taskScreenControls } =
    await import("@repo/hooks/task-page");
  const { taskRowMenuGroups } = await import("@repo/hooks/task-row-menu");
  return {
    ...(await importOriginal<typeof import("@repo/hooks/use-task-row-menu")>()),
    useTaskRowMenuModel:
      () =>
      (taskId: string, { group = false }: { group?: boolean } = {}) => {
        const task = readTaskRows(state.tasks).find((row) => row.id === taskId);
        if (!task) return null;
        const controls = taskScreenControls({
          row: task,
          viewerId: "me",
          canManage: state.permissions.includes("tasks:manage"),
          toggleRefused: false,
        });
        return { task, groups: taskRowMenuGroups(controls, { group }) };
      },
  };
});
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useClaimOpenTask: () => ({ mutateAsync: state.claim, isPending: false }),
  useReleaseTask: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-tasks")>()),
  useConfirmTask: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteTask: () => ({ mutate: vi.fn(), isPending: false }),
  useTasks: () => ({ data: [] }),
  useUpdateTask: () => ({
    mutate: state.updateTask,
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-now", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-now")>()),
  useNow: () => NOW.getTime(),
}));
vi.mock("@repo/hooks/calendar-view", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/calendar-view")>()),
  useCalendarData: () => state.data,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "me",
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-events")>()),
  useDeleteEvent: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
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
  state.chatOnly = false;
  state.scrolled = [];
  state.tasks = [];
  state.updateTask.mockReset();
  state.markDone.mockClear();
  state.open = [];
  state.suggestions = [];
  state.meetings = [];
  state.claim.mockReset();
  state.markDone.mockClear();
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
  it("says when the filters hid everything, with the way back (#9088)", async () => {
    const none = { events: [], tasks: [], birthdays: [] };
    state.data = calendar({ showTasks: false }, none);
    draw();
    expect(screen.queryByText(EMPTY_PLACES.calendar.line)).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: CALENDAR_WORDS.clearFilters }),
    );
    expect(screen.getByText(EMPTY_PLACES.calendar.line)).toBeInTheDocument();
  });

  it("says today is empty only once the tasks are read", () => {
    const none = { events: [], tasks: [], birthdays: [] };
    state.data = calendar({}, { ...none, tasksLoading: true });
    const drawn = draw();
    expect(screen.queryByText(EMPTY_PLACES.calendar.line)).toBeNull();
    state.data = calendar({}, none);
    drawn.rerender(<CalendarPage />);
    expect(screen.getByText(EMPTY_PLACES.calendar.line)).toBeTruthy();
  });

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
    // Required is a fact on the row: its symbol, its word on hover (#7897).
    expect(
      within(cleanup).getByRole("button", { name: /^Required/ }),
    ).toBeTruthy();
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

  it("opens an event beside the list, keeping its day (#8138)", () => {
    state.params = new URLSearchParams("day=2026-12-18");
    draw();
    expect(
      screen.getByRole("tab", { name: "Month", selected: true }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Power Point Night" })
        .getAttribute("href"),
    ).toBe("/events?day=2026-12-18&event=power");
  });

  it("holds the open event's row grey, as a task's (#8138)", () => {
    view = render(
      <CalendarPanelHost open={{ kind: "event", id: "power" }}>
        <CalendarPage />
      </CalendarPanelHost>,
    );
    const held = screen
      .getAllByRole("listitem")
      .filter((row) => row.getAttribute("aria-current") === "true");
    expect(held.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Power Point Night"),
    ]);
  });

  it("opens the event's own menu on a right click (#7897)", async () => {
    state.permissions = ["*"];
    draw();
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: screen.getByRole("link", { name: "Power Point Night" }),
    });
    expect(
      screen.getAllByRole("menuitem").map((row) => row.textContent?.trim()),
    ).toEqual([
      "Edit event",
      "Duplicate",
      "Copy link",
      "Send in chat",
      "Delete event",
    ]);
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

  it("reads a date the calendar doesn't have as no day", () => {
    state.params = new URLSearchParams({ day: "2026-02-31" });
    draw();
    expect(
      screen.getByRole("tab", { name: "Schedule", selected: true }),
    ).toBeTruthy();
    expect(
      screen.getAllByRole("region")[0]!.getAttribute("aria-label"),
    ).toMatch(/^Today/);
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
  it("says it is loading, with bars on the days, rather than an empty month (#7607)", async () => {
    state.data = calendar({}, { events: [], loading: true });
    view = render(
      <CalendarPanelHost open={null}>
        <CalendarPage />
      </CalendarPanelHost>,
    );
    await userEvent.click(screen.getByRole("tab", { name: "Month" }));
    expect(
      screen.getByRole("status", { name: CALENDAR_WORDS.loading }),
    ).toBeTruthy();
    const bars = () =>
      screen
        .getByRole("grid", { name: "December" })
        .querySelectorAll(".fr\\:rounded-bar").length;
    expect(bars()).toBeGreaterThan(5);

    state.data = calendar({}, { events: [] });
    view.rerender(
      <CalendarPanelHost open={null}>
        <CalendarPage />
      </CalendarPanelHost>,
    );
    expect(bars()).toBe(0);
  });

  it("opens an event beside the month and holds its chip (#8138)", async () => {
    view = render(
      <CalendarPanelHost open={{ kind: "event", id: "power" }}>
        <CalendarPage />
      </CalendarPanelHost>,
    );
    await userEvent.click(screen.getByRole("tab", { name: "Month" }));
    const chip = within(
      screen.getByRole("grid", { name: "December" }),
    ).getByRole("link", { name: "Power Point Night" });
    expect(chip).toHaveAttribute("href", "/events?event=power");
    expect(chip).toHaveAttribute("aria-current", "true");
  });

  it("draws the month with day links, holds the open day, clears day on Schedule, and pages", async () => {
    view = render(
      <CalendarPanelHost open={null}>
        <CalendarPage />
      </CalendarPanelHost>,
    );
    await userEvent.click(screen.getByRole("tab", { name: "Month" }));
    const grid = screen.getByRole("grid", { name: "December" });
    expect(
      within(grid).getByRole("link", { name: "Power Point Night" }),
    ).toBeTruthy();
    const today = within(grid)
      .getAllByRole("gridcell")
      .find((cell) => cell.getAttribute("aria-current") === "date")!;
    expect(
      within(today).getByRole("button", { name: "1 task due" }),
    ).toBeTruthy();
    expect(
      within(today)
        .getByRole("link", { name: /Submit|1 task due/ })
        .getAttribute("href"),
    ).toBe(`/events?day=${day(0)}`);

    // An address with day opens Month on that month with the day held.
    state.params = new URLSearchParams({ day: "2027-01-12" });
    view.rerender(
      <CalendarPanelHost open={{ kind: "day", id: "2027-01-12" }}>
        <CalendarPage />
      </CalendarPanelHost>,
    );
    expect(
      screen.getByRole("tab", { name: "Month", selected: true }),
    ).toBeTruthy();
    const janGrid = screen.getByRole("grid", { name: /January/ });
    const held = within(janGrid)
      .getAllByRole("gridcell")
      .find((cell) => cell.getAttribute("aria-selected") === "true");
    expect(held).toBeTruthy();
    expect(within(held!).getByText("12")).toBeTruthy();

    // Switching off Month replaces the address without day.
    await userEvent.click(screen.getByRole("tab", { name: "Schedule" }));
    expect(state.replace).toHaveBeenCalledWith("/events");

    // Next month still pages.
    state.params = new URLSearchParams();
    view.rerender(
      <CalendarPanelHost open={null}>
        <CalendarPage />
      </CalendarPanelHost>,
    );
    await userEvent.click(screen.getByRole("tab", { name: "Month" }));
    await userEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("grid", { name: /February/ })).toBeTruthy();
  });

  it("opens an event chip's own menu on a right click, as Schedule's (#7925)", async () => {
    state.permissions = ["*"];
    draw();
    await userEvent.click(screen.getByRole("tab", { name: "Month" }));
    const grid = screen.getByRole("grid", { name: "December" });
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: within(grid).getByRole("link", { name: "Power Point Night" }),
    });
    expect(
      screen.getAllByRole("menuitem").map((row) => row.textContent?.trim()),
    ).toEqual([
      "Edit event",
      "Duplicate",
      "Copy link",
      "Send in chat",
      "Delete event",
    ]);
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

  it("takes New event away in a chat only chapter, and says Read only (#8877)", () => {
    state.hold = "Read only";
    state.chatOnly = true;
    draw();
    expect(screen.queryByRole("button", { name: "New event" })).toBeNull();
    expect(screen.getByText("Read only")).toBeInTheDocument();
  });

  it("draws no New event for a member who can't make one", () => {
    state.permissions = ["members:view"];
    draw();
    expect(screen.queryByRole("button", { name: "New event" })).toBeNull();
  });
});

/** A task as `GET /v1/tasks` reads it. */
function taskRead(
  id: string,
  title: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    title,
    status: "TODO",
    stored_status: "TODO",
    due_date: day(2),
    assignee_id: "me",
    created_by: "officer",
    points_awarded: false,
    point_reward: null,
    proof_kind: "none",
    ...extra,
  };
}

function posting(id: string, title: string, extra = {}) {
  return {
    id,
    title,
    status: "open",
    scope: "chapter",
    created_by: "officer",
    due_date: day(3),
    point_reward: 5,
    viewer_can_claim: true,
    ...extra,
  };
}

describe("Tasks (#7004)", () => {
  async function openTasks() {
    draw();
    await userEvent.click(screen.getByRole("tab", { name: "Tasks" }));
  }

  function headings() {
    return screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
  }

  it("opens on Tasks from an old Activity or Tasks link", () => {
    state.params = new URLSearchParams({ view: "tasks" });
    draw();
    expect(
      screen.getByRole("tab", { name: "Tasks", selected: true }),
    ).toBeTruthy();
  });

  it("lists a member's own tasks by when they're due, and Up for grabs last", async () => {
    state.tasks = [
      taskRead("t-late", "Return the cash box", {
        status: "OVERDUE",
        due_date: day(-3),
      }),
      taskRead("t-week", "Submit your housing form"),
      taskRead("t-other", "Someone else's", { assignee_id: "other" }),
    ];
    state.open = [posting("o-1", "Set up chairs")];
    await openTasks();
    expect(headings()).toEqual(["Overdue", "This week", "Up for grabs"]);
    expect(
      screen.getByRole("link", { name: "Return the cash box" }),
    ).toHaveAttribute("href", "/events?task=t-late");
    expect(screen.queryByText("Someone else's")).toBeNull();
  });

  it("ticks a task that asks for no proof, and leaves one that does to its page", async () => {
    state.tasks = [
      taskRead("t-plain", "Wipe the counters"),
      taskRead("t-photo", "Wash the rags", { proof_kind: "photo" }),
    ];
    await openTasks();
    await userEvent.click(
      screen.getByRole("button", { name: "Mark done: Wipe the counters" }),
    );
    expect(state.markDone).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t-plain" }),
      { photoPaths: [] },
    );
    expect(
      screen.queryByRole("button", { name: "Mark done: Wash the rags" }),
    ).toBeNull();
  });

  it("keeps a ticked row in place, ticked, and takes it back with the toast's Undo (Paul, 2026-12-15)", async () => {
    state.tasks = [taskRead("t-plain", "Wipe the counters")];
    state.toasts = [];
    await openTasks();
    const tick = screen.getByRole("button", {
      name: "Mark done: Wipe the counters",
    });
    await userEvent.hover(tick);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Mark done");
    await userEvent.click(tick);
    // The read still says open here; the held row is drawn done over it.
    expect(
      await screen.findByRole("button", {
        name: "Mark not done: Wipe the counters",
      }),
    ).toBeInTheDocument();
    expect(state.toasts.at(-1)).toMatchObject({
      line: "Marked done",
      action: { label: "Undo" },
    });
    await act(async () => state.toasts.at(-1)!.action!.onAction());
    expect(state.reopen).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t-plain" }),
    );
    expect(state.toasts.at(-1)).toMatchObject({
      line: "Marked not done",
      action: { label: "Undo" },
    });
  });

  // Paul, 2026-12-15: "we need right click options for tasks in the
  // calendar". Right click is the task's own menu, only what one may do.
  it("opens a member's own task's menu on a right click (#8003)", async () => {
    state.tasks = [taskRead("t-plain", "Wipe the counters")];
    await openTasks();
    // The row itself takes the right click: nothing between it and its
    // list, so the list's lines between rows stay (review, #8003).
    const link = screen.getByRole("link", { name: "Wipe the counters" });
    expect(link.closest('[role="listitem"]')?.parentElement).toHaveAttribute(
      "role",
      "list",
    );
    await userEvent.pointer({ keys: "[MouseRight]", target: link });
    expect(
      screen.getAllByRole("menuitem").map((row) => row.textContent?.trim()),
    ).toEqual(["Mark done", "Start", "More time", "Copy link", "Send in chat"]);
    state.toasts = [];
    await userEvent.click(screen.getByRole("menuitem", { name: "Mark done" }));
    expect(state.markDone).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t-plain" }),
      { photoPaths: [] },
    );
    // The row's own tick: it stays, ticked, and the toast offers Undo.
    expect(
      await screen.findByRole("button", {
        name: "Mark not done: Wipe the counters",
      }),
    ).toBeInTheDocument();
    expect(state.toasts.at(-1)).toMatchObject({
      line: "Marked done",
      action: { label: "Undo" },
    });
  });

  it("nudges from an officer's right click, and waits a day after (#8003)", async () => {
    state.permissions = ["members:view", "tasks:manage"];
    state.tasks = [
      taskRead("t-given", "Stack the chairs", {
        assignee_id: "jordan",
        created_by: "me",
      }),
      taskRead("t-nudged", "Order shirts", {
        assignee_id: "jordan",
        created_by: "me",
        last_nudged_at: new Date().toISOString(),
      }),
    ];
    await openTasks();
    await userEvent.click(screen.getByRole("radio", { name: "Given by you" }));
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: screen.getByRole("link", { name: /Stack the chairs/ }),
    });
    await userEvent.click(screen.getByRole("menuitem", { name: "Nudge" }));
    expect(state.nudge).toHaveBeenCalledWith("t-given", expect.anything());
    await userEvent.keyboard("{Escape}");
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: screen.getByRole("link", { name: /Order shirts/ }),
    });
    expect(
      screen
        .getByRole("menuitem", { name: "Nudged" })
        .getAttribute("aria-disabled"),
    ).toBe("true");
  });

  it("nudges everyone about their overdue tasks from Whole chapter's Overdue heading, after a confirm naming them (#8003)", async () => {
    state.permissions = ["members:view", "tasks:manage"];
    state.tasks = [
      taskRead("t-late", "Stack the chairs", {
        assignee_id: "jordan",
        created_by: "officer",
        due_date: day(-2),
      }),
    ];
    await openTasks();
    await userEvent.click(screen.getByRole("radio", { name: "Whole chapter" }));
    await userEvent.click(screen.getByRole("button", { name: "Nudge all" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Nudge 1 person?");
    expect(dialog.textContent).toContain("About 1 overdue task");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Nudge" }),
    );
    expect(state.nudgeMany).toHaveBeenCalledWith(
      [["t-late"]],
      expect.anything(),
    );
  });

  it("moves a task's due date from an officer's right click (#8003)", async () => {
    state.permissions = ["members:view", "tasks:manage"];
    state.tasks = [
      taskRead("t-given", "Stack the chairs", {
        assignee_id: "jordan",
        created_by: "me",
      }),
    ];
    await openTasks();
    await userEvent.click(screen.getByRole("radio", { name: "Given by you" }));
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: screen.getByRole("link", { name: /Stack the chairs/ }),
    });
    const rows = screen
      .getAllByRole("menuitem")
      .map((row) => row.textContent?.trim() ?? "");
    // Nudge leads (#8003), then changing it; marking it done for them is a
    // rare row.
    expect(rows.slice(0, 4)).toEqual(["Nudge", "Due date", "Reassign", "Edit"]);
    expect(rows).toContain("Mark done for them");
    expect(rows.at(-1)).toBe("Delete task");
    await userEvent.click(screen.getByRole("menuitem", { name: "Due date" }));
    await userEvent.click(
      await screen.findByRole("menuitemcheckbox", { name: /Tomorrow/ }),
    );
    expect(state.updateTask).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "t-given",
        body: expect.objectContaining({ due_date: day(1) }),
      }),
      expect.anything(),
    );
    // A stray pick is one press to take back: Undo sends the old day.
    state.toasts = [];
    const [, options] = state.updateTask.mock.calls.at(-1)!;
    act(() => options.onSuccess());
    expect(state.toasts.at(-1)).toMatchObject({
      line: "Due date changed",
      action: { label: "Undo" },
    });
    act(() => state.toasts.at(-1)!.action!.onAction());
    expect(state.updateTask).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: "t-given",
        body: expect.objectContaining({ due_date: day(2) }),
      }),
      expect.anything(),
    );
  });

  it("claims from Up for grabs, and opens what was claimed", async () => {
    state.open = [posting("o-1", "Set up chairs")];
    state.claim.mockResolvedValue({ id: "t-new" });
    await openTasks();
    await userEvent.click(screen.getByRole("button", { name: "Claim" }));
    expect(state.claim).toHaveBeenCalledWith("o-1");
    expect(state.push).toHaveBeenCalledWith("/events?task=t-new");
  });

  it("shows a member only Up for grabs under Whole chapter, and no Given by you", async () => {
    state.tasks = [taskRead("t-mine", "Mine")];
    state.open = [
      posting("o-1", "Set up chairs"),
      posting("o-2", "Not for you", { viewer_can_claim: false }),
    ];
    await openTasks();
    expect(screen.queryByRole("radio", { name: "Given by you" })).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Whole chapter" }));
    expect(headings()).toEqual(["Up for grabs"]);
    expect(screen.getByText("Set up chairs")).toBeTruthy();
    expect(screen.queryByText("Not for you")).toBeNull();
    expect(screen.queryByText("Mine")).not.toBeNull(); // the chip, not a row
    expect(screen.queryByRole("link", { name: "Mine" })).toBeNull();
  });

  it("puts what waits on an officer first, and folds a task given to many into one row", async () => {
    state.permissions = ["members:view", "tasks:manage"];
    state.tasks = [
      taskRead("t-done", "Wash the rags", {
        assignee_id: "jordan",
        status: "COMPLETED",
        stored_status: "COMPLETED",
        completed_at: at(0, 0),
        proof_kind: "photo",
        created_by: "me",
      }),
      ...["a", "b", "c"].map((who) =>
        taskRead(`t-g-${who}`, "Housing form", {
          assignee_id: who,
          group_id: "g-1",
          created_by: "me",
          group: {
            id: "g-1",
            audience: "people",
            target_id: null,
            target_name: null,
            total: 3,
            done: 0,
            confirmed: 0,
          },
        }),
      ),
    ];
    await openTasks();
    await userEvent.click(screen.getByRole("radio", { name: "Given by you" }));
    expect(headings()).toEqual(["Waiting on you", "Open"]);
    const waiting = screen.getByRole("link", { name: "Wash the rags" });
    expect(waiting).toHaveAttribute("href", "/events?task=t-done");
    expect(screen.getAllByRole("link", { name: "Housing form" })).toHaveLength(
      1,
    );
    expect(screen.getByText(/3 people/)).toBeTruthy();
  });

  it("leads an officer's Tasks with the minutes whose suggested tasks wait (#7460)", async () => {
    state.permissions = ["members:view", "tasks:manage"];
    state.suggestions = [
      {
        id: "s-1",
        kind: "task",
        status: "pending",
        source: { type: "meeting", id: "m-1" },
        task: { title: "Book the venue" },
      },
      {
        id: "s-2",
        kind: "task",
        status: "pending",
        source: { type: "meeting", id: "m-2" },
        task: { title: "Order shirts" },
      },
    ];
    state.meetings = [
      {
        id: "m-1",
        event_id: "e-1",
        event_name: "Chapter meeting",
        event_start_time: new Date(2026, 11, 1, 19, 0).toISOString(),
      },
      {
        id: "m-2",
        event_id: null,
        event_name: "Exec meeting",
        event_start_time: new Date(2026, 11, 2, 19, 0).toISOString(),
        status: "posted",
      },
    ];
    state.tasks = [taskRead("t-mine", "Book the bus")];
    await openTasks();
    expect(headings()[0]).toBe("Suggested");
    expect(
      screen.getByRole("link", { name: "Chapter meeting" }),
    ).toHaveAttribute("href", "/events?event=e-1");
    // Minutes with no event open on their own page (#7809).
    expect(screen.getByRole("link", { name: "Exec meeting" })).toHaveAttribute(
      "href",
      "/events?meeting=m-2",
    );
    expect(screen.getByText("December 1 · 1 suggested task")).toBeTruthy();
  });

  it("lists This time last year under Suggested, each opening its form, its ⋯ dismissing it (#7811)", async () => {
    state.permissions = [
      "members:view",
      "tasks:manage",
      "events:update",
      "events:create",
    ];
    state.suggestions = [
      {
        id: "ly-event",
        kind: "event",
        status: "pending",
        source: { type: "event", id: "ev-2025" },
        task: null,
        event: {
          name: "Winter Formal",
          last_year_at: new Date(2025, 11, 14, 18).toISOString(),
          last_year_date: null,
          times: 1,
        },
      },
      {
        id: "ly-task",
        kind: "task",
        status: "pending",
        source: { type: "task", id: "t-2025" },
        task: { title: "Book the formal venue", last_year_on: "2025-12-10" },
      },
    ];
    state.meetings = [];
    await openTasks();
    expect(headings()).toContain("This time last year");
    expect(screen.getByRole("link", { name: "Winter Formal" })).toHaveAttribute(
      "href",
      "/events?new=1&suggestion=ly-event",
    );
    expect(
      screen.getByRole("link", { name: "Book the formal venue" }),
    ).toHaveAttribute("href", "/events?new=task&suggestion=ly-task");
    expect(
      screen.getByText(
        "Held on December 14, 2025. I don’t see it on this year’s calendar.",
      ),
    ).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Winter Formal" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Already planned" }),
    );
    expect(state.alreadyPlanned).toHaveBeenCalledWith("ly-event");
    await waitFor(() =>
      expect(state.toasts).toContainEqual(
        expect.objectContaining({
          line: "Noted, it's already planned",
        }),
      ),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "More for Book the formal venue" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Not this year" }),
    );
    expect(state.notThisYear).toHaveBeenCalledWith("ly-task");
  });

  it("shows a member no Suggested section (#7460)", async () => {
    state.suggestions = [
      {
        id: "s-1",
        kind: "task",
        status: "pending",
        source: { type: "meeting", id: "m-1" },
        task: { title: "Book the venue" },
      },
      {
        id: "s-2",
        kind: "task",
        status: "pending",
        source: { type: "meeting", id: "m-2" },
        task: { title: "Order shirts" },
      },
    ];
    state.meetings = [
      {
        id: "m-1",
        event_id: "e-1",
        event_name: "Chapter meeting",
        event_start_time: new Date(2026, 11, 1, 19, 0).toISOString(),
      },
      {
        id: "m-2",
        event_id: null,
        event_name: "Exec meeting",
        event_start_time: new Date(2026, 11, 2, 19, 0).toISOString(),
      },
    ];
    state.tasks = [taskRead("t-mine", "Book the bus")];
    await openTasks();
    expect(headings()).not.toContain("Suggested");
  });

  it("holds the posting a link names, on Whole chapter, past a long section's first rows (#7713)", () => {
    state.open = Array.from({ length: 12 }, (_, index) =>
      posting(`o-${index}`, `Posting ${index}`),
    );
    const path = calendarPostingPath("o-10");
    expect(path).toBe("/events?view=tasks&whose=chapter&posting=o-10");
    state.params = new URLSearchParams(path.split("?")[1]);
    draw();
    expect(
      screen.getByRole("tab", { name: "Tasks", selected: true }),
    ).toBeTruthy();
    expect(
      screen.getByRole("radio", { name: "Whole chapter", checked: true }),
    ).toBeTruthy();
    // The section opens whole, so the held row is drawn.
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    const held = screen
      .getAllByRole("listitem")
      .filter((row) => row.getAttribute("aria-current") === "true");
    expect(held.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Posting 10"),
    ]);
    expect(state.scrolled).toHaveLength(1);
    expect(state.scrolled).not.toContain(null);
  });

  it("opens a posting on Whole chapter when its address names no scope (#7713 review)", () => {
    state.open = [posting("o-1", "Set up chairs")];
    // The phone's shape of the address, without `whose`.
    state.params = new URLSearchParams({ view: "tasks", posting: "o-1" });
    draw();
    expect(
      screen.getByRole("radio", { name: "Whole chapter", checked: true }),
    ).toBeTruthy();
  });

  it("scrolls to a posting a refetch adds after the section first drew (#7713 review)", () => {
    state.open = Array.from({ length: 12 }, (_, index) =>
      posting(`o-${index}`, `Posting ${index}`),
    );
    state.params = new URLSearchParams({ posting: "o-new" });
    const view = draw();
    expect(state.scrolled).toEqual([]);
    state.open = [...state.open, posting("o-new", "Fresh posting")];
    view.rerender(<CalendarPage />);
    const held = screen
      .getAllByRole("listitem")
      .filter((row) => row.getAttribute("aria-current") === "true");
    expect(held.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Fresh posting"),
    ]);
    expect(state.scrolled).toHaveLength(1);
  });

  it("holds no row for a posting that isn't up for grabs (#7713)", () => {
    state.open = [posting("o-1", "Set up chairs")];
    state.params = new URLSearchParams({ posting: "o-gone" });
    draw();
    expect(screen.getByText("Set up chairs")).toBeTruthy();
    expect(
      screen
        .getAllByRole("listitem")
        .some((row) => row.getAttribute("aria-current") === "true"),
    ).toBe(false);
    expect(state.scrolled).toEqual([]);
  });

  it("shows a few rows of a long section, and all of them on Show all", async () => {
    state.tasks = Array.from({ length: 60 }, (_, index) =>
      taskRead(`t-${index}`, `Task ${index}`),
    );
    await openTasks();
    expect(screen.getAllByRole("listitem")).toHaveLength(8);
    await userEvent.click(screen.getByRole("button", { name: "Show all 60" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(60);
  });
});
