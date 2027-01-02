import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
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
import {
  TASK_VIEW_WORDS,
  type TaskViewScope,
} from "@repo/hooks/calendar-task-view";
import { recordAt } from "../shell/opens-as";
import { moveTo } from "../shell/screen-history";
import { calendarPostingPath } from "../tasks/task-paths";
import { setAddress } from "@/tests/address-search-params";
import { goBack, inShell, shown as onScreen, spotOf } from "@/tests/in-shell";
import { CalendarPage } from "./calendar-page";
import { CalendarPlace } from "./calendar-place";
import { TasksPage } from "./tasks-page";

/**
 * Calendar (#9143): the days on the wall and what is on from the one picked,
 * what the word beside its name shows and hides, what waits on an officer,
 * and `?day=`; and its Tasks page (`TasksPage`).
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
  permissions: ["members:view", "events:create"] as string[],
  /** They are still being read, for the first time on this device. */
  permissionsOut: false,
  hold: null as string | null,
  chatOnly: false,
  scrolled: [] as (string | null)[],
  tasks: [] as Record<string, unknown>[],
  tasksRead: "read" as "read" | "loading" | "failed",
  retryTasks: vi.fn(),
  /** The page's width, `null` before it is measured. */
  width: null as number | null,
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
  /** A delete that lands at once, of a task or an event. */
  remove: vi.fn(
    (
      target: string | { id: string },
      { onSuccess }: { onSuccess: (ids: string[]) => void },
    ) =>
      onSuccess(
        typeof target === "string" ? [target] : [target.id, ...state.withIt],
      ),
  ),
  /** What else a delete of a whole series takes with it. */
  withIt: [] as string[],
  updateTask:
    vi.fn<(vars: unknown, options: { onSuccess: () => void }) => void>(),
}));

vi.mock("@repo/hooks/shell-look", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useShellLook: () => ({
    access: {
      permissions: state.permissionsOut ? undefined : state.permissions,
    },
  }),
}));
vi.mock("@repo/hooks/use-task-nudges", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-nudges")>()),
  useNudgeTask: () => ({ mutate: state.nudge, isPending: false }),
  useNudgeTasks: () => ({ mutate: state.nudgeMany, isPending: false }),
}));
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("next/navigation", async () => {
  const { useAddressSearchParams } =
    await import("@/tests/address-search-params");
  return {
    usePathname: () => {
      useAddressSearchParams();
      return window.location.pathname;
    },
    useRouter: () => ({
      push: (href: string) => window.history.pushState(null, "", href),
      replace: (href: string) => window.history.replaceState(null, "", href),
    }),
    useSearchParams: useAddressSearchParams,
  };
});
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
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (message: (typeof state.toasts)[number]) => state.toasts.push(message),
  ),
}));
vi.mock("../ui/element-width", () => ({
  useElementWidth: () => ({ ref: { current: null }, width: state.width }),
}));
vi.mock("@repo/ui/web/scroll-within", () => ({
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
          nameFor: (id: string) => id,
          now: NOW,
        }),
        canManage,
        scope,
        scopes: real.taskViewScopes(canManage),
        loading: state.tasksRead === "loading",
        failed: state.tasksRead === "failed",
        retrying: false,
        retry: state.retryTasks,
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
  useDeleteTask: () => ({ mutate: state.remove, isPending: false }),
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
  useMyPermissions: () =>
    state.permissionsOut
      ? { data: undefined, failureCount: 0, fetchStatus: "fetching" }
      : { data: { permissions: state.permissions } },
}));
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-events")>()),
  useDeleteEvent: () => ({ mutate: state.remove, isPending: false }),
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
    taskRows: state.tasks,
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
  // A press opened it, not the Back an earlier test ended on.
  moveTo("/events", { key: null, mode: "replace" });
  state.tasks = [];
  state.tasksRead = "read";
  state.width = null;
  state.data = calendar();
  state.permissions = ["members:view", "events:create"];
  state.permissionsOut = false;
  state.hold = null;
  state.chatOnly = false;
  state.scrolled = [];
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

function draw(page = <CalendarPage />) {
  view = render(page);
  return view;
}

/** The address on screen. */
const address = () => `${window.location.pathname}${window.location.search}`;

/**
 * Calendar in the shell's panes, and what a press opens over it as a page
 * that only says its address. `redraw` draws it again, as a refetch does.
 */
function inPanes(
  on: string,
  form?: "narrow",
): ReturnType<typeof render> & { redraw: () => void } {
  let redraw = () => undefined as void;
  function Place() {
    const [, again] = useState(0);
    useEffect(() => {
      redraw = () => again((count) => count + 1);
    }, []);
    return <CalendarPlace key="place" />;
  }
  const drawn = inShell({
    at: on,
    form,
    draw: ({ address: shownAt }) =>
      recordAt(shownAt) ? <p>{shownAt}</p> : <Place />,
  });
  return { ...drawn, redraw: () => act(() => redraw()) };
}

/** Whether the card that says this is the open one's. */
const lit = (name: RegExp) =>
  screen.getByRole("link", { name }).getAttribute("aria-current") === "true";
/** Goes from one task to another, as a press in the first one's page does. */
const step = (from: string, to: string) =>
  act(() =>
    moveTo(`/events?task=${to}`, { key: `task:${from}`, mode: "push" }),
  );

/** What the word beside Calendar's name shows, and the list it opens. */
const shown = (word: string) => `${CALENDAR_WORDS.shown}, ${word}`;
const openShown = () =>
  userEvent.click(
    screen.getByRole("button", { name: new RegExp(`^${shown("")}`) }),
  );
/** A day on the wall, by what is on it. */
const onWall = (what: RegExp) =>
  screen
    .getAllByRole("button")
    .filter(
      (button) =>
        button.hasAttribute("data-day") &&
        what.test(button.getAttribute("aria-label") ?? ""),
    );
const picked = () =>
  document
    .querySelector('[data-day][aria-pressed="true"]')
    ?.getAttribute("data-day");

describe("the days", () => {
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

  it("opens on today with its tasks, what is overdue, and your events", () => {
    draw();
    const today = screen.getByRole("region", { name: /^Today/ });
    // One overdue task is drawn as itself.
    expect(
      within(today).getByRole("link", { name: /^Return the cash box/ }),
    ).toBeTruthy();
    expect(
      within(today).getByRole("link", {
        name: /Submit your spring housing form/,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /^Power Point Night/ }),
    ).toBeTruthy();
    // Not invited: hidden under Mine.
    expect(screen.queryByText("Open game night")).toBeNull();
    // Required of the viewer is said on its ticket.
    const cleanup = screen.getByRole("link", { name: /^House cleanup/ });
    expect(within(cleanup).getByText("Required")).toBeTruthy();
    expect(cleanup).toHaveAccessibleName(/, Required$/);
    expect(screen.getByText("Jordan Ellis's birthday")).toBeTruthy();
  });

  it("opens an event beside the days, keeping the day picked (#8138)", async () => {
    const on = `/events?day=${day(1)}`;
    inPanes(on);
    await userEvent.click(
      screen.getByRole("link", { name: /^Power Point Night/ }),
    );
    expect(spotOf(screen.getByText("/events?event=power"))).toBe("side");
    expect(spotOf(screen.getByRole("heading", { name: "Calendar" }))).toBe(
      "middle",
    );
    expect(picked()).toBe(day(1));
    await goBack();
    expect(onScreen()).toMatchObject({ address: on, over: null });
  });

  it("holds the ticket of the event open beside it (#8138)", () => {
    inPanes("/events?event=power");
    const held = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "true");
    expect(held.map((link) => link.textContent)).toEqual([
      expect.stringContaining("Power Point Night"),
    ]);
  });

  it("holds the card of a task given to many, whoever's copy is open beside it", async () => {
    const given = {
      ...task("t-a", "Housing form", 0),
      kind: "assigned",
      assignees: ["t-a", "t-b"].map((taskId) => ({
        taskId,
        userId: taskId,
        groupId: "g-1",
        state: "open",
        label: "To do",
      })),
      doneCount: 0,
      progress: "0 of 2 done",
    } as CalendarTask;
    state.data = calendar({ scope: "chapter" }, { tasks: [given] });
    inPanes("/events");
    const held = () => lit(/^Housing form/);
    expect(held()).toBe(false);
    await userEvent.click(screen.getByRole("link", { name: /^Housing form/ }));
    expect(held()).toBe(true);
    step("t-a", "t-b");
    expect(held()).toBe(true);
    step("t-b", "t-else");
    expect(held()).toBe(false);
  });

  it("opens the event's own menu on a right click (#7897)", async () => {
    state.permissions = ["*"];
    draw();
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: screen.getByRole("link", { name: /^Power Point Night/ }),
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

  it.each([
    ["an event", /^Power Point Night/, "/events?event=power", "Delete event"],
    ["a task", /housing form/, "/events?task=housing", "Delete task"],
  ])(
    "closes %s open beside the list once the list deletes it",
    async (_, name, page, row) => {
      state.permissions = ["*", "tasks:manage"];
      state.tasks = [
        taskRead("housing", "Submit your spring housing form", {
          created_by: "me",
        }),
      ];
      inPanes("/events");
      const remove = async () => {
        await userEvent.pointer({
          keys: "[MouseRight]",
          target: screen.getByRole("link", { name }),
        });
        await userEvent.click(screen.getByRole("menuitem", { name: row }));
        await userEvent.click(
          within(screen.getByRole("dialog")).getByRole("button", {
            name: /^Delete/,
          }),
        );
        await act(() => new Promise((done) => setTimeout(done, 20)));
      };
      await userEvent.click(screen.getByRole("link", { name }));
      expect(onScreen().address).toBe(page);
      await remove();
      expect(onScreen()).toMatchObject({ address: "/events", over: null });
      // Something else that is open beside it stays.
      act(() => moveTo("/events?council=v1", { key: null, mode: "push" }));
      await remove();
      expect(onScreen().address).toBe("/events?council=v1");
    },
  );

  it("closes another meeting of a series open beside the list once the list deletes them all", async () => {
    state.permissions = ["*"];
    state.withIt = ["power-later"];
    inPanes("/events");
    act(() =>
      moveTo("/events?event=power-later", {
        key: "event:power-later",
        mode: "push",
      }),
    );
    expect(onScreen().over).not.toBeNull();
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: screen.getByRole("link", { name: /^Power Point Night/ }),
    });
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete event" }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /^Delete/,
      }),
    );
    await waitFor(() =>
      expect(onScreen()).toMatchObject({ address: "/events", over: null }),
    );
    state.withIt = [];
  });

  it("sums several overdue tasks up in one note, which goes to Tasks", async () => {
    state.data = calendar(
      {},
      {
        tasks: [
          task("old", "Return the cash box", -3, "overdue"),
          task("older", "Hand back the keys", -5, "overdue"),
        ],
      },
    );
    draw();
    expect(screen.queryByText("Hand back the keys")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: /^2 overdue tasks/ }),
    );
    // On the member's own, whichever scope they left on.
    expect(address()).toBe("/events?view=tasks&whose=mine");
  });

  it("ticks a task on its day, and offers it back", async () => {
    state.tasks = [
      taskRead("housing", "Submit your spring housing form", {
        due_date: day(0),
      }),
    ];
    state.data = calendar();
    state.toasts = [];
    draw();
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Mark done: Submit your spring housing form",
      }),
    );
    expect(state.markDone).toHaveBeenCalledWith(
      expect.objectContaining({ id: "housing" }),
      { photoPaths: [] },
    );
    expect(state.toasts.at(-1)).toMatchObject({
      line: "Marked done",
      action: { label: "Undo" },
    });
  });

  it("has no box to tick while a change can't be saved", () => {
    state.hold = "You're offline";
    state.tasks = [
      taskRead("housing", "Submit your spring housing form", {
        due_date: day(0),
      }),
    ];
    state.data = calendar();
    draw();
    expect(
      screen.getByRole("link", { name: /^Submit your spring housing form/ }),
    ).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("holds the days under what may wait on the viewer until that is known", () => {
    state.tasks = [
      taskRead("w1", "One", {
        assignee_id: "jordan",
        status: "COMPLETED",
        stored_status: "COMPLETED",
        completed_at: at(0, 0),
        proof_kind: "photo",
      }),
    ];
    state.data = calendar();
    state.width = 500;
    state.permissionsOut = true;
    const officer = draw();
    expect(screen.queryByRole("region", { name: /^Today/ })).toBeNull();
    state.permissionsOut = false;
    state.permissions = ["tasks:manage"];
    officer.rerender(<CalendarPage />);
    expect(screen.getByText(TASK_VIEW_WORDS.waitingOnYou)).toBeTruthy();
    expect(screen.getByRole("region", { name: /^Today/ })).toBeTruthy();
    officer.unmount();
    // Beside them it pushes nothing down.
    state.width = 1200;
    state.permissionsOut = true;
    draw();
    expect(screen.getByRole("region", { name: /^Today/ })).toBeTruthy();
  });

  it("clips what waits on an officer beside the days, two of them, and the way to the rest", async () => {
    const waiting = ["One", "Two", "Three"].map((title, n) =>
      taskRead(`w${n}`, title, {
        assignee_id: "jordan",
        status: "COMPLETED",
        stored_status: "COMPLETED",
        completed_at: at(0, 0),
        proof_kind: "photo",
      }),
    );
    state.tasks = waiting;
    state.data = calendar();
    const member = draw();
    expect(screen.queryByText(TASK_VIEW_WORDS.waitingOnYou)).toBeNull();
    member.unmount();
    state.permissions = ["tasks:manage"];
    draw();
    expect(
      screen.getByRole("link", { name: "One, jordan finished it" }),
    ).toHaveAttribute("href", "/events?task=w0");
    expect(screen.queryByText("Three")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: CALENDAR_WORDS.seeAll }),
    );
    expect(address()).toBe("/events?view=tasks");
  });

  it("says it is loading rather than an empty month (#7607)", () => {
    state.data = calendar({}, { events: [], loading: true });
    draw();
    expect(
      screen.getByRole("status", { name: CALENDAR_WORDS.loading }),
    ).toBeTruthy();
    expect(screen.queryByText(EMPTY_PLACES.calendar.line)).toBeNull();
  });
});

describe("what the word beside its name shows", () => {
  it("shows every event it can see under All", async () => {
    draw();
    await openShown();
    await userEvent.click(
      screen.getByRole("option", { name: CALENDAR_WORDS.chapter }),
    );
    expect(screen.getByRole("link", { name: /^Open game night/ })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: shown(CALENDAR_WORDS.chapter) }),
    ).toBeTruthy();
  });

  it("hides a kind of event, from the days and from the wall", async () => {
    draw();
    expect(onWall(/Power Point Night/)).toHaveLength(1);
    await openShown();
    await userEvent.click(screen.getByRole("checkbox", { name: "Chapter" }));
    expect(
      screen.getByRole("checkbox", { name: "Chapter", checked: false }),
    ).toBeTruthy();
    expect(screen.queryByText("Power Point Night")).toBeNull();
    expect(onWall(/Power Point Night/)).toHaveLength(0);
  });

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

  it("lists what is coming under Required only, then the semester's closed ones with how each went, and no count", async () => {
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
    expect(screen.queryByText(/overdue/)).toBeNull();
    expect(screen.getByText("Earlier this semester")).toBeTruthy();
    expect(screen.getByRole("link", { name: /, Missed$/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /, Attended$/ })).toBeTruthy();
    expect(screen.queryByText(/of \d+/)).toBeNull();
    await openShown();
    expect(
      screen.getByRole("switch", {
        name: CALENDAR_WORDS.requiredOnly,
        checked: true,
      }),
    ).toBeTruthy();
  });
});

describe("the days on the wall", () => {
  it("rings today, and says what is on a day", () => {
    draw();
    expect(screen.getByRole("heading", { name: "December" })).toBeTruthy();
    expect(picked()).toBe(day(0));
    expect(
      document
        .querySelector(`[data-day="${day(0)}"]`)
        ?.getAttribute("aria-current"),
    ).toBe("date");
    expect(onWall(/House cleanup/)[0]?.getAttribute("data-day")).toBe(day(3));
  });

  it("picks a day, and today by picking it", async () => {
    draw();
    await userEvent.click(onWall(/House cleanup/)[0]!);
    expect(address()).toBe(`/events?day=${day(3)}`);
    expect(picked()).toBe(day(3));
    expect(screen.queryByRole("region", { name: /^Today/ })).toBeNull();
    await userEvent.click(
      document.querySelector<HTMLElement>(`[data-day="${day(0)}"]`)!,
    );
    expect(address()).toBe("/events");
  });

  it("keeps what is open beside the days as the day is picked", async () => {
    inPanes("/events?event=power");
    await userEvent.click(onWall(/House cleanup/)[0]!);
    expect(picked()).toBe(day(3));
    expect(spotOf(screen.getByText("/events?event=power"))).toBe("side");
  });

  it("is a week over the days where there is no room beside them, and the month once pulled", async () => {
    state.width = 400;
    draw();
    expect(onWall(/./)).toHaveLength(7);
    await userEvent.click(
      screen.getByRole("button", { name: CALENDAR_WORDS.openMonth }),
    );
    expect(onWall(/./).length).toBeGreaterThanOrEqual(35);
    await userEvent.click(
      screen.getByRole("button", { name: CALENDAR_WORDS.closeMonth }),
    );
    expect(onWall(/./)).toHaveLength(7);
  });

  it("opens on the month a link's day is in, and turns", async () => {
    setAddress("/events?day=2027-01-12");
    draw();
    expect(screen.getByRole("heading", { name: "January 2027" })).toBeTruthy();
    expect(picked()).toBe("2027-01-12");
    await userEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("heading", { name: "February 2027" })).toBeTruthy();
    // Turning the page picks nothing.
    expect(address()).toBe("/events?day=2027-01-12");
  });

  it("reads a date the calendar doesn't have as no day", () => {
    setAddress("/events?day=2026-02-31");
    draw();
    expect(picked()).toBe(day(0));
    expect(screen.getByRole("region", { name: /^Today/ })).toBeTruthy();
  });

  it("is one Tab stop, which the arrows move about in", async () => {
    draw();
    const stops = [...document.querySelectorAll<HTMLElement>("[data-day]")];
    expect(stops.filter((stop) => stop.tabIndex === 0)).toHaveLength(1);
    const at = stops.findIndex((stop) => stop.tabIndex === 0);
    act(() => stops[at]!.focus());
    await userEvent.keyboard("{ArrowRight}{ArrowDown}");
    expect(document.activeElement).toBe(stops[at + 8]);
    await userEvent.keyboard("{ArrowUp}{ArrowLeft}");
    expect(document.activeElement).toBe(stops[at]);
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
    expect(address()).toBe("/events?new=1");
  });

  it("starts New event on the day picked", async () => {
    setAddress(`/events?day=${day(3)}`);
    draw();
    await userEvent.click(screen.getByRole("button", { name: "New event" }));
    expect(address()).toBe(`/events?new=1&day=${day(3)}`);
  });

  it("gives New event the middle, with the days at its side", async () => {
    inPanes("/events");
    await userEvent.click(screen.getByRole("button", { name: "New event" }));
    expect(spotOf(screen.getByText("/events?new=1"))).toBe("middle");
    expect(spotOf(screen.getByRole("heading", { name: "Calendar" }))).toBe(
      "side",
    );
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
  const openTasks = async () => void draw(<TasksPage days="/events" />);
  const whose = () =>
    screen.getByRole("button", {
      name: new RegExp(`^${TASK_VIEW_WORDS.scope}`),
    });
  const pickWhose = async (name: string) => {
    await userEvent.click(whose());
    await userEvent.click(screen.getByRole("option", { name }));
  };

  function headings() {
    return screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
  }

  it("is a page of Calendar's header, which the name before it goes back from, to the day it left", async () => {
    const on = `/events?day=${day(3)}`;
    inPanes(on);
    await userEvent.click(
      screen.getByRole("button", { name: CALENDAR_WORDS.tasks }),
    );
    expect(address()).toBe("/events?view=tasks");
    // A page of its own, not something to close.
    expect(screen.queryByRole("button", { name: /^Close/ })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Calendar" }),
    );
    await waitFor(() => expect(picked()).toBe(day(3)));
    expect(address()).toBe(on);
  });

  it.each([
    ["New task", "/events?new=task", "side"],
    // Minutes are read, in the middle; a task is checked beside Tasks.
    [/^Chapter meeting, /, "/meetings/m-1", "middle"],
    [/^Book the bus/, "/events?task=t-mine", "side"],
  ])("opens %s where it belongs", async (name, opens, spot) => {
    state.permissions = ["members:view", "tasks:manage"];
    state.suggestions = [
      {
        id: "s-1",
        kind: "task",
        status: "pending",
        source: { type: "meeting", id: "m-1" },
        task: { title: "Book the venue" },
      },
    ];
    state.meetings = [
      {
        id: "m-1",
        event_id: "e-1",
        event_name: "Chapter meeting",
        event_start_time: new Date(2026, 11, 1, 19, 0).toISOString(),
      },
    ];
    state.tasks = [taskRead("t-mine", "Book the bus")];
    inPanes("/events?view=tasks");
    await userEvent.click(
      screen.queryByRole("button", { name }) ??
        screen.getByRole("link", { name }),
    );
    expect(spotOf(screen.getByText(opens))).toBe(spot);
    expect(spotOf(screen.getByRole("heading", { name: "Tasks" }))).toBe(
      spot === "side" ? "middle" : "side",
    );
    if (name instanceof RegExp) expect(lit(name)).toBe(true);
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
      screen.getByRole("link", { name: /^Return the cash box/ }),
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
      screen.getByRole("checkbox", { name: "Mark done: Wipe the counters" }),
    );
    expect(state.markDone).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t-plain" }),
      { photoPaths: [] },
    );
    expect(
      screen.queryByRole("checkbox", { name: "Mark done: Wash the rags" }),
    ).toBeNull();
  });

  it("keeps a ticked row in place, ticked, and takes it back with the toast's Undo (Paul, 2026-12-15)", async () => {
    state.tasks = [taskRead("t-plain", "Wipe the counters")];
    state.toasts = [];
    await openTasks();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Mark done: Wipe the counters" }),
    );
    // The read still says open here; the held row is drawn done over it.
    expect(
      await screen.findByRole("checkbox", {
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
    const link = screen.getByRole("link", { name: /^Wipe the counters/ });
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
      await screen.findByRole("checkbox", {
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
    await pickWhose(TASK_VIEW_WORDS.given);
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

  it("nudges everyone about their overdue tasks from the Overdue heading under All, after a confirm naming them (#8003)", async () => {
    state.permissions = ["members:view", "tasks:manage"];
    state.tasks = [
      taskRead("t-late", "Stack the chairs", {
        assignee_id: "jordan",
        created_by: "officer",
        due_date: day(-2),
      }),
    ];
    await openTasks();
    await pickWhose(TASK_VIEW_WORDS.chapter);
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
    await pickWhose(TASK_VIEW_WORDS.given);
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

  it("picks any other due date on a month over the list", async () => {
    state.permissions = ["members:view", "tasks:manage"];
    state.tasks = [
      taskRead("t-given", "Stack the chairs", {
        assignee_id: "jordan",
        created_by: "me",
      }),
    ];
    await openTasks();
    await pickWhose(TASK_VIEW_WORDS.given);
    const on = address();
    const card = screen.getByRole("link", { name: /Stack the chairs/ });
    await userEvent.pointer({ keys: "[MouseRight]", target: card });
    await userEvent.click(screen.getByRole("menuitem", { name: "Due date" }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Pick a date" }),
    );
    const month = await screen.findByRole("dialog", { name: "Due date" });
    // No form took the list's place.
    expect(address()).toBe(on);
    await userEvent.click(
      within(month).getByRole("gridcell", { name: /December 18/ }),
    );
    expect(state.updateTask).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "t-given",
        body: expect.objectContaining({ due_date: "2026-12-18" }),
      }),
      expect.anything(),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("claims from Up for grabs, and opens what was claimed", async () => {
    state.open = [posting("o-1", "Set up chairs")];
    state.claim.mockResolvedValue({ id: "t-new" });
    await openTasks();
    await userEvent.click(
      screen.getByRole("button", { name: "Claim: Set up chairs" }),
    );
    expect(state.claim).toHaveBeenCalledWith("o-1");
    expect(address()).toBe("/events?task=t-new");
  });

  it("greys Claim and leaves no box to tick while a change can't be saved", async () => {
    state.hold = "You're offline";
    state.tasks = [taskRead("t-mine", "Mine")];
    state.open = [posting("o-1", "Set up chairs")];
    await openTasks();
    const claim = screen.getByRole("button", { name: "Claim: Set up chairs" });
    expect(claim).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(claim);
    expect(state.claim).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: /^Mine/ })).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("puts Claim on one up for grabs only for who may", async () => {
    state.permissions = ["members:view", "tasks:manage"];
    state.open = [
      posting("o-1", "Set up chairs"),
      posting("o-2", "Not for you", { viewer_can_claim: false }),
    ];
    await openTasks();
    await pickWhose(TASK_VIEW_WORDS.chapter);
    expect(screen.getAllByRole("button", { name: /^Claim: / })).toHaveLength(1);
    const note = (name: RegExp) =>
      screen.getByRole("link", { name }).parentElement!;
    expect(note(/^Set up chairs/).textContent).toContain(TASK_VIEW_WORDS.claim);
    expect(note(/^Not for you/).textContent).not.toContain(
      TASK_VIEW_WORDS.claim,
    );
  });

  it("says it is loading, that it couldn't load, or that there is nothing", async () => {
    state.tasksRead = "loading";
    await openTasks();
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
    cleanup();
    state.tasksRead = "failed";
    await openTasks();
    expect(screen.getByText(TASK_VIEW_WORDS.cantLoad)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.retryTasks).toHaveBeenCalled();
    cleanup();
    state.tasksRead = "read";
    await openTasks();
    expect(screen.getByText(EMPTY_PLACES.myTasks.line)).toBeTruthy();
  });

  it("offers a member who manages none only Up for grabs besides their own", async () => {
    state.tasks = [taskRead("t-mine", "Mine")];
    state.open = [
      posting("o-1", "Set up chairs"),
      posting("o-2", "Not for you", { viewer_can_claim: false }),
    ];
    await openTasks();
    await userEvent.click(whose());
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual([TASK_VIEW_WORDS.mine, TASK_VIEW_WORDS.upForGrabs]);
    await userEvent.keyboard("{Escape}");
    await pickWhose(TASK_VIEW_WORDS.upForGrabs);
    expect(headings()).toEqual(["Up for grabs"]);
    expect(screen.getByText("Set up chairs")).toBeTruthy();
    expect(screen.queryByText("Not for you")).toBeNull();
    expect(screen.queryByRole("link", { name: "Mine" })).toBeNull();
  });

  it("puts what waits on an officer first, and folds a task given to many into one card", async () => {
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
    await pickWhose(TASK_VIEW_WORDS.given);
    expect(headings()).toEqual(["Waiting on you", "Open"]);
    const waiting = screen.getByRole("link", { name: /^Wash the rags/ });
    expect(waiting).toHaveAttribute("href", "/events?task=t-done");
    await userEvent.pointer({ keys: "[MouseRight]", target: waiting });
    expect(await screen.findByRole("menuitem", { name: "Edit" })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(
      screen.getAllByRole("link", { name: /^Housing form, / }),
    ).toHaveLength(1);
    expect(screen.getByText(/3 people/)).toBeTruthy();
  });

  it("holds that card lit whoever's copy is open beside it", async () => {
    state.permissions = ["members:view", "tasks:manage"];
    state.tasks = ["a", "b", "done"].map((who) =>
      taskRead(`t-g-${who}`, "Housing form", {
        assignee_id: who,
        group_id: "g-1",
        created_by: "me",
        ...(who === "done"
          ? {
              status: "COMPLETED",
              stored_status: "COMPLETED",
              points_awarded: true,
            }
          : {}),
      }),
    );
    inPanes("/events?view=tasks&whose=given");
    const held = () => lit(/^Housing form, /);
    expect(held()).toBe(false);
    await userEvent.click(
      screen.getByRole("link", { name: /^Housing form, / }),
    );
    expect(held()).toBe(true);
    // Another person's, pressed under People on the task's page.
    step("t-g-a", "t-g-b");
    expect(held()).toBe(true);
    step("t-g-b", "t-g-done");
    expect(held()).toBe(true);
    step("t-g-done", "t-else");
    expect(held()).toBe(false);
  });

  it("lists the minutes whose suggested tasks wait after an officer's own (#7460)", async () => {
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
    expect(headings()).toEqual(["This week", "Suggested"]);
    expect(
      screen.getByRole("link", { name: /^Chapter meeting, / }),
    ).toHaveAttribute("href", "/meetings/m-1");
    expect(
      screen.getByRole("link", { name: /^Exec meeting, / }),
    ).toHaveAttribute("href", "/meetings/m-2");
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
    expect(
      screen.getByRole("link", { name: /^Winter Formal, / }),
    ).toHaveAttribute("href", "/events?new=1&suggestion=ly-event");
    expect(
      screen.getByRole("link", { name: /^Book the formal venue, / }),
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

  it("holds the posting a link names, on Up for grabs, past a long section's first rows (#7713)", () => {
    state.open = Array.from({ length: 12 }, (_, index) =>
      posting(`o-${index}`, `Posting ${index}`),
    );
    const path = calendarPostingPath("o-10");
    expect(path).toBe("/events?view=tasks&whose=chapter&posting=o-10");
    inPanes(path);
    expect(whose()).toHaveAccessibleName(
      `${TASK_VIEW_WORDS.scope}, ${TASK_VIEW_WORDS.upForGrabs}`,
    );
    // The section opens whole, so the held row is drawn.
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    const held = screen.getAllByRole("link", { current: true });
    expect(held.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Posting 10"),
    ]);
    expect(state.scrolled).toHaveLength(1);
    expect(state.scrolled).not.toContain(null);
  });

  it("opens a posting on Up for grabs when its address names no scope (#7713 review)", () => {
    state.open = [posting("o-1", "Set up chairs")];
    // The phone's shape of the address, without `whose`.
    inPanes("/events?view=tasks&posting=o-1");
    expect(whose()).toHaveAccessibleName(
      `${TASK_VIEW_WORDS.scope}, ${TASK_VIEW_WORDS.upForGrabs}`,
    );
  });

  it("scrolls to a posting a refetch adds after the section first drew (#7713 review)", () => {
    state.open = Array.from({ length: 12 }, (_, index) =>
      posting(`o-${index}`, `Posting ${index}`),
    );
    const tasks = inPanes("/events?posting=o-new");
    expect(state.scrolled).toEqual([]);
    state.open = [...state.open, posting("o-new", "Fresh posting")];
    tasks.redraw();
    const held = screen.getAllByRole("link", { current: true });
    expect(held.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Fresh posting"),
    ]);
    expect(state.scrolled).toHaveLength(1);
  });

  it("holds no row for a posting that isn't up for grabs (#7713)", () => {
    state.open = [posting("o-1", "Set up chairs")];
    inPanes("/events?posting=o-gone");
    expect(screen.getByText("Set up chairs")).toBeTruthy();
    expect(screen.queryByRole("link", { current: true })).toBeNull();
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
