import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { performance } from "node:perf_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localIsoDate } from "@repo/formatting";
import {
  DEFAULT_CALENDAR_PICKS,
  readCalendarEvents,
  type CalendarData,
  type CalendarTask,
} from "@repo/hooks";
import type { TaskViewScope } from "@repo/hooks/calendar-task-view";
import { CalendarPage } from "./calendar-page";

/**
 * The 50-member check (3A10, #7009; #6451's acceptance): Calendar for a
 * chapter of 50 with a busy week in Schedule, a full month in Month, and 60
 * open tasks in Tasks. Each must draw well inside a budget several times
 * what a laptop takes, so it catches a view that went quadratic, not a slow
 * CI runner (`packages/hooks/src/resources-scale.spec.ts` sets its limits
 * the same way).
 */

const BUDGET_MS = 1_500;
const MEMBERS = Array.from({ length: 50 }, (_, i) => `member-${i}`);

// Thursday, December 3, at noon, built from local parts so the days hold
// in any time zone.
const NOW = new Date(2026, 11, 3, 12, 0);
const at = (offset: number, hour: number, minute = 0) =>
  new Date(2026, 11, 3 + offset, hour, minute).toISOString();
const day = (offset: number) =>
  localIsoDate(new Date(2026, 11, 3 + offset, 12, 0));

const state = vi.hoisted(() => ({
  nudge: vi.fn(),
  nudgeMany: vi.fn(),
  data: null as unknown,
  params: new URLSearchParams(),
  tasks: [] as Record<string, unknown>[],
  open: [] as Record<string, unknown>[],
}));

vi.mock("@repo/hooks/shell-look", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useShellLook: () => ({
    access: { permissions: ["members:view", "events:create", "tasks:manage"] },
  }),
}));
vi.mock("@repo/hooks/use-task-nudges", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-nudges")>()),
  useNudgeTask: () => ({ mutate: state.nudge, isPending: false }),
  useNudgeTasks: () => ({ mutate: state.nudgeMany, isPending: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/events",
  useSearchParams: () => state.params,
}));
vi.mock("../shell/read-only-row", () => ({
  ReadOnlyRow: () => null,
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false, chatOnly: false }),
}));
vi.mock("../ui/scroll-within", () => ({ scrollWithin: () => {} }));
// Tasks: the real sections, over 60 seeded reads, for an officer.
vi.mock("@repo/hooks/calendar-task-view", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/calendar-task-view")>();
  const { readTaskRows } = await import("@repo/hooks/task-page");
  return {
    ...real,
    useCalendarTaskView: (scope: TaskViewScope) => ({
      sections: real.calendarTaskView({
        tasks: readTaskRows(state.tasks),
        open: state.open as never,
        scope,
        viewerId: "me",
        canManage: true,
        nameOf: (id: string) => id,
        now: NOW,
      }),
      canManage: true,
      scope,
      scopes: real.taskViewScopes(true),
      loading: false,
      failed: false,
      retrying: false,
      retry: vi.fn(),
    }),
  };
});
vi.mock("@repo/hooks/use-task-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-page")>()),
  useTaskStatusMoves: () => ({ markDone: vi.fn(), pending: false }),
}));
// A task row's right click (#8003) is worked out only when it opens.
vi.mock("@repo/hooks/use-task-row-menu", () => ({
  useTaskRowMenuModel: () => () => null,
  useMarkDoneWithUndo: () => () => undefined,
  useQuickDueMove: () => () => undefined,
}));
vi.mock("@repo/hooks/use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-tasks")>()),
  useConfirmTask: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteTask: () => ({ mutate: vi.fn(), isPending: false }),
  useTasks: () => ({ data: [] }),
  useUpdateTask: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useReleaseTask: () => ({ mutate: vi.fn(), isPending: false }),
  useClaimOpenTask: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-events")>()),
  useDeleteEvent: () => ({ mutate: vi.fn(), isPending: false }),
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
  useMyPermissions: () => ({
    data: { permissions: ["members:view", "events:create", "tasks:manage"] },
  }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

const TYPES = ["chapter", "social", "service", "study"];

/** `perDay` events on each of `days` days from `first`, all four types. */
function events(first: number, days: number, perDay: number) {
  const rows = [];
  for (let d = 0; d < days; d += 1) {
    for (let n = 0; n < perDay; n += 1) {
      const offset = first + d;
      rows.push({
        id: `e-${offset}-${n}`,
        name: `Event ${offset}.${n}`,
        location: "Chapter house",
        start_time: at(offset, 8 + n),
        end_time: at(offset, 9 + n),
        point_value: 5,
        event_type_id: `t-${TYPES[n % TYPES.length]}`,
        is_mandatory: n === 0,
      });
    }
  }
  return rows;
}

/** The viewer's own tasks, a few a day across `days` days from `first`. */
function calendarTasks(first: number, days: number): CalendarTask[] {
  return Array.from({ length: days * 2 }, (_, i) => ({
    kind: "mine",
    key: `task:c-${i}`,
    taskId: `c-${i}`,
    title: `Chore ${i}`,
    day: day(first + Math.floor(i / 2)),
    dueAt: null,
    dueMinute: null,
    timeLabel: null,
    state: "open",
    label: "To do",
    createdBy: null,
  })) as CalendarTask[];
}

/** A whole-chapter calendar: every event shown, every member's birthday. */
function calendar(raw: ReturnType<typeof events>, tasks: CalendarTask[]) {
  const all = readCalendarEvents(raw);
  return {
    picks: { ...DEFAULT_CALENDAR_PICKS, scope: "chapter" },
    setPicks: vi.fn(),
    events: all,
    types: TYPES.map((name, i) => ({
      id: `t-${name}`,
      name,
      color: ["amber", "sky", "green", "rose"][i],
    })),
    tasks,
    // Every member's birthday this month, the worst case for Month.
    birthdays: MEMBERS.map((userId, i) => ({
      kind: "birthdays",
      key: `b-${userId}`,
      title: userId,
      userId,
      day: localIsoDate(new Date(2026, 11, 1 + (i % 31), 12, 0)),
    })),
    attendance: {
      invited: () => true,
      required: (fields: { is_mandatory?: boolean }) =>
        fields.is_mandatory === true,
    },
    requiredEvents: undefined,
    tasksLoading: false,
    loading: false,
    failed: false,
    retrying: false,
    retry: vi.fn(),
  } as unknown as CalendarData;
}

/** 60 open tasks across the chapter's 50 members, due over three weeks. */
function sixtyOpenTasks(): Record<string, unknown>[] {
  return Array.from({ length: 60 }, (_, i) => ({
    id: `t-${i}`,
    title: `Task ${i}`,
    status: i % 10 === 0 ? "OVERDUE" : "TODO",
    stored_status: "TODO",
    due_date: day((i % 21) - 2),
    assignee_id: i < 10 ? "me" : MEMBERS[i % MEMBERS.length],
    created_by: i % 2 === 0 ? "me" : "officer",
    points_awarded: false,
    point_reward: 5,
    proof_kind: "none",
  }));
}

/** Milliseconds `act` takes, the commit included (RTL wraps it in act). */
function timed(act: () => void): number {
  const started = performance.now();
  act();
  return performance.now() - started;
}

beforeEach(() => {
  state.params = new URLSearchParams();
  state.tasks = [];
  state.open = [];
  Element.prototype.scrollTo = vi.fn();
});

afterEach(() => {
  cleanup();
});

describe("Calendar for a 50-member chapter (3A10)", () => {
  it("draws a busy week in Schedule within budget", () => {
    // Eight events a day all week, two of the viewer's tasks a day.
    state.data = calendar(events(0, 7, 8), calendarTasks(0, 7));
    const took = timed(() => render(<CalendarPage />));
    expect(
      screen.getByRole("tab", { name: "Schedule", selected: true }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Event 6\.7,/ })).toBeTruthy();
    expect(took).toBeLessThan(BUDGET_MS);
  });

  it("draws a full month in Month within budget", () => {
    // Every day of December (from the 1st, two days back), five a day.
    state.data = calendar(events(-2, 31, 5), calendarTasks(-2, 31));
    render(<CalendarPage />);
    const took = timed(() =>
      fireEvent.click(screen.getByRole("tab", { name: "Month" })),
    );
    const grid = screen.getByRole("grid", { name: "December" });
    expect(within(grid).getAllByRole("gridcell").length).toBeGreaterThan(27);
    expect(took).toBeLessThan(BUDGET_MS);
  });

  it("draws 60 open tasks in Tasks, all of them shown, within budget", () => {
    state.data = calendar([], []);
    state.tasks = sixtyOpenTasks();
    state.params = new URLSearchParams({ view: "tasks" });
    const first = timed(() => render(<CalendarPage />));
    fireEvent.click(screen.getByRole("radio", { name: "Whole chapter" }));
    const showAll = screen.queryAllByRole("button", { name: /^Show all/ });
    const all = timed(() =>
      showAll.forEach((button) => fireEvent.click(button)),
    );
    expect(
      screen.getAllByRole("link", { name: /^Task \d+$/ }).length,
    ).toBeGreaterThanOrEqual(50);
    expect(first).toBeLessThan(BUDGET_MS);
    expect(all).toBeLessThan(BUDGET_MS);
  });
});
