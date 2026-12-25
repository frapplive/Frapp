import { performance } from "node:perf_hooks";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarData, CalendarTask } from "@repo/hooks";

/**
 * The 50-member check on the phone (3A10, #7009; #6451's acceptance), as
 * web's `calendar/calendar-scale.spec.tsx`: a busy week, a full month pulled
 * down and 60 open tasks on Tasks, for a chapter of 50. The
 * budget is several times what a laptop takes, so it catches a view that
 * went quadratic, not a slow CI runner.
 */

const BUDGET_MS = 1_500;

// Thursday, December 3, at noon, built from local parts so the days hold
// in any time zone (CI runs them in Tokyo too).
const NOW = new Date(2026, 11, 3, 12, 0);
const at = (offset: number, hour: number) =>
  new Date(2026, 11, 3 + offset, hour, 0).toISOString();
const pad = (value: number) => String(value).padStart(2, "0");
const localDay = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = (offset: number) => localDay(new Date(2026, 11, 3 + offset, 12, 0));

const state = vi.hoisted(() => ({
  nudge: vi.fn(),
  nudgeMany: vi.fn(),
  data: null as unknown,
  tasks: [] as Record<string, unknown>[],
}));

vi.mock("@repo/hooks/place-reads", () => ({
  useWarmPlace: () => () => {},
  useWarmRecord: () => () => {},
}));
vi.mock("@repo/hooks/shell-look", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useShellLook: () => ({ access: { permissions: [] } }),
}));
vi.mock("@repo/hooks/use-task-nudges", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-nudges")>()),
  useNudgeTask: () => ({ mutate: state.nudge, isPending: false }),
  useNudgeTasks: () => ({ mutate: state.nudgeMany, isPending: false }),
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/chat/open-link", () => ({ openBodyLink: () => {} }));
vi.mock("expo-router", () => ({
  router: { push: () => {} },
  useRouter: () => ({ push: () => {} }),
  useFocusEffect: () => undefined,
}));
vi.mock("@repo/hooks/calendar-task-view", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/calendar-task-view")>();
  const { readTaskRows } = await import("@repo/hooks/task-page");
  return {
    ...real,
    useCalendarTaskView: (scope: "mine" | "given" | "chapter") => ({
      sections: real.calendarTaskView({
        tasks: readTaskRows(state.tasks),
        open: [],
        scope,
        viewerId: "me",
        canManage: true,
        nameFor: (id: string) => id,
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
// New event and New task (#7008): a member, so neither is drawn.
vi.mock("@/frapp/shell/read-only-row", () => ({
  ReadOnlyRow: () => null,
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false, chatOnly: false }),
}));
// A task row's long press (#8003) needs the tasks read; none here.
vi.mock("@repo/hooks/use-task-row-menu", () => ({
  useTaskRowMenuModel: () => () => null,
  useMarkDoneWithUndo: () => () => undefined,
  useQuickDueMove: () => () => undefined,
}));
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-events")>()),
  useDeleteEvent: () => ({ mutate: vi.fn(), isPending: false }),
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
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "me",
  useMyPermissions: () => ({ data: { permissions: [] } }),
}));
vi.mock("@repo/hooks/use-chapter-accent", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapter-accent")>()),
  useChapterAccent: () => null,
}));
vi.mock("@repo/hooks/use-now", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-now")>()),
  useNow: () => NOW.getTime(),
}));
vi.mock("@repo/hooks/calendar-view", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/calendar-view")>()),
  useCalendarData: () => state.data,
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

import {
  CALENDAR_WORDS,
  DEFAULT_CALENDAR_PICKS,
  readCalendarEvents,
} from "@repo/hooks";
import { viewWord } from "@/test/view-word";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import { CalendarScreen } from "@/frapp/calendar/calendar-screen";
import { TasksScreen } from "@/frapp/calendar/tasks-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const MEMBERS = Array.from({ length: 50 }, (_, i) => `member-${i}`);
const TYPES = ["chapter", "social", "service", "study"];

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

function calendar(raw: ReturnType<typeof events>, tasks: CalendarTask[]) {
  return {
    picks: { ...DEFAULT_CALENDAR_PICKS, scope: "chapter" },
    setPicks: vi.fn(),
    events: readCalendarEvents(raw),
    types: TYPES.map((name, i) => ({
      id: `t-${name}`,
      name,
      color: ["amber", "sky", "green", "rose"][i],
    })),
    tasks,
    taskRows: [],
    birthdays: MEMBERS.map((userId, i) => ({
      kind: "birthdays",
      key: `b-${userId}`,
      title: userId,
      userId,
      day: localDay(new Date(2026, 11, 1 + (i % 31), 12, 0)),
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

let tree: ReactTestRenderer | undefined;

async function timedDraw(node: React.ReactElement): Promise<number> {
  const started = performance.now();
  await act(async () => {
    tree = create(<FrappUi>{node}</FrappUi>);
  });
  return performance.now() - started;
}

const pressables = () =>
  tree!.root.findAll((node) => (node.type as unknown) === "Pressable");

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  state.tasks = [];
});

describe("the phone's Calendar for a 50-member chapter (3A10)", () => {
  it("draws a busy week within budget", async () => {
    state.data = calendar(events(0, 7, 8), calendarTasks(0, 7));
    const took = await timedDraw(<CalendarScreen />);
    expect(screenText(tree!)).toContain("Event 6.7");
    expect(took).toBeLessThan(BUDGET_MS);
  });

  it("draws a full month pulled down within budget", async () => {
    state.data = calendar(events(-2, 31, 5), calendarTasks(-2, 31));
    const took = await timedDraw(<CalendarScreen />);
    const started = performance.now();
    await act(async () =>
      pressables()
        .find(
          (node) => node.props.accessibilityLabel === CALENDAR_WORDS.openMonth,
        )!
        .props.onPress(),
    );
    const opened = performance.now() - started;
    expect(screenText(tree!)).toContain("December");
    expect(took).toBeLessThan(BUDGET_MS);
    expect(opened).toBeLessThan(BUDGET_MS);
  });

  it("draws 60 open tasks in Tasks, all of them shown, within budget", async () => {
    state.data = calendar([], []);
    state.tasks = sixtyOpenTasks();
    const first = await timedDraw(<TasksScreen />);
    await viewWord(() => tree!).pick(TASK_VIEW_WORDS.chapter);
    const started = performance.now();
    for (;;) {
      const more = pressables().find((node) =>
        (node.props.accessibilityLabel as string | undefined)?.startsWith(
          "Show all",
        ),
      );
      if (!more) break;
      await act(async () => more.props.onPress());
    }
    const all = performance.now() - started;
    const text = screenText(tree!);
    expect(
      MEMBERS.slice(10).filter((_, i) => text.includes(`Task ${i + 10}`)),
    ).toHaveLength(40);
    expect(first).toBeLessThan(BUDGET_MS);
    expect(all).toBeLessThan(BUDGET_MS);
  });
});

describe("an old day's link (3A10)", () => {
  it("opens with that day picked", async () => {
    state.data = calendar(events(9, 1, 2), []);
    await timedDraw(<CalendarScreen initialDay={day(9)} />);
    expect(screenText(tree!)).toContain("Event 9.1");
  });
});
