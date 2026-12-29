import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Text } from "react-native";
import { EMPTY_PLACES } from "@repo/validation";
import type { CalendarData, CalendarPicks, CalendarTask } from "@repo/hooks";
import type { RequiredEvent } from "@repo/hooks/use-activity-required-events";

// Thursday, December 3, at noon, built from local parts so the days hold
// in any time zone (CI runs them in Tokyo too).
const NOW = new Date(2026, 11, 3, 12, 0);
const at = (offset: number, hour: number) =>
  new Date(2026, 11, 3 + offset, hour, 0).toISOString();
const pad = (value: number) => String(value).padStart(2, "0");
const day = (offset: number) => {
  const d = new Date(2026, 11, 3 + offset, 12, 0);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const state = vi.hoisted(() => ({
  nudge: vi.fn(),
  nudgeMany: vi.fn(),
  data: null as unknown,
  pushed: [] as string[],
  manage: false,
  tasks: [] as Record<string, unknown>[],
  tasksRead: "read" as "read" | "loading" | "failed",
  open: [] as Record<string, unknown>[],
  suggestions: [] as Record<string, unknown>[],
  meetings: [] as Record<string, unknown>[],
  claim: vi.fn(),
  /** The chapter's own colour, `null` for one that picked none. */
  markDone: vi.fn(() => Promise.resolve()),
  reopen: vi.fn(() => Promise.resolve()),
  updateTask: vi.fn(),
  toasts: [] as {
    line: string;
    action?: { label: string; onAction: () => void };
  }[],
  permissions: [] as string[],
  /** They are still being read, for the first time on this device. */
  permissionsOut: false,
  hold: null as string | null,
  chatOnly: false,
  scrolledTo: [] as unknown[],
}));

vi.mock("@repo/hooks/place-reads", () => ({
  useWarmPlace: () => () => {},
  useWarmRecord: () => () => {},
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
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (message: (typeof state.toasts)[number]) => state.toasts.push(message),
  ),
}));
vi.mock("expo-router", () => ({
  router: { push: (path: string) => state.pushed.push(path) },
  useRouter: () => ({ push: (path: string) => state.pushed.push(path) }),
  useFocusEffect: () => undefined,
}));
// Tasks (#7004): the real sections, over the reads set per case.
vi.mock("@repo/hooks/calendar-task-view", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/calendar-task-view")>();
  const { readTaskRows } = await import("@repo/hooks/task-page");
  return {
    ...real,
    useCalendarTaskView: (scope: "mine" | "given" | "chapter") => ({
      sections: real.calendarTaskView({
        tasks: readTaskRows(state.tasks),
        open: state.open as never,
        suggestions: state.suggestions as never,
        meetings: state.meetings as never,
        scope,
        viewerId: "me",
        canManage: state.manage,
        nameFor: (id: string) => id,
        now: NOW,
      }),
      canManage: state.manage,
      scope,
      scopes: real.taskViewScopes(state.manage),
      loading: state.tasksRead === "loading",
      failed: state.tasksRead === "failed",
      retrying: false,
      retry: vi.fn(),
    }),
  };
});
// This time last year's answers (#7811): their rules are the hook's own.
vi.mock("@repo/hooks/last-year-suggestions", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/last-year-suggestions")
  >()),
  useLastYearDecide: () => ({
    pending: null,
    alreadyPlanned: vi.fn(),
    notThisYear: vi.fn(),
  }),
}));
// A held posting (#7713) scrolls the screen to its row.
vi.mock("@/frapp/ui/screen", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/frapp/ui/screen")>()),
  useScrollToView: () => (node: unknown) => state.scrolledTo.push(node),
}));
// New event and New task (#7008): who may make one, and the plan's hold.
vi.mock("@/frapp/shell/read-only-row", async () => {
  const { Text } = await import("react-native");
  return {
    ReadOnlyRow: () => (state.chatOnly ? <Text>Read only</Text> : null),
  };
});
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({
    hold: state.hold,
    loading: false,
    chatOnly: state.chatOnly,
  }),
}));
vi.mock("@repo/hooks/use-task-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-page")>()),
  useTaskStatusMoves: () => ({
    markDone: state.markDone,
    reopen: state.reopen,
    pending: false,
  }),
}));
// A task row's long press (#8003): the menu over the same reads.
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
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-events")>()),
  useDeleteEvent: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-tasks")>()),
  useConfirmTask: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteTask: () => ({ mutate: vi.fn(), isPending: false }),
  useTasks: () => ({ data: [] }),
  useUpdateTask: () => ({ mutate: state.updateTask, isPending: false }),
}));
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useReleaseTask: () => ({ mutate: vi.fn(), isPending: false }),
  useClaimOpenTask: () => ({ mutateAsync: state.claim, isPending: false }),
}));
vi.mock("@repo/hooks/use-ai-suggestions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-ai-suggestions")>()),
  // This time last year's Create task accepts through it (#7811).
  useAcceptAiSuggestion: () => ({ mutateAsync: vi.fn() }),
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
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "me",
  useMyPermissions: () =>
    state.permissionsOut
      ? { data: undefined, failureCount: 0, fetchStatus: "fetching" }
      : { data: { permissions: state.permissions } },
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
import { CalendarScreen } from "@/frapp/calendar/calendar-screen";
import { TasksScreen } from "@/frapp/calendar/tasks-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { expectSettles } from "@/test/settles";
import { viewWord } from "@/test/view-word";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";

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
  taskState = "open",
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
    state: taskState,
    label: "To do",
    createdBy: null,
  } as CalendarTask;
}

const INVITED = new Set(["power", "required"]);
let tree: ReactTestRenderer | undefined;

function calendar(
  picks: Partial<CalendarPicks> = {},
  extra: Partial<CalendarData> = {},
): CalendarData {
  const events = readCalendarEvents([
    event("power", "Power Point Night", 1, 20),
    event("open", "Open game night", 1, 21),
    event("required", "House cleanup", 3, 14, { is_mandatory: true }),
  ]);
  return {
    picks: { ...DEFAULT_CALENDAR_PICKS, ...picks },
    setPicks: vi.fn((change: Partial<CalendarPicks>) => {
      state.data = calendar({ ...picks, ...change }, extra);
      tree?.update(
        <FrappUi>
          <CalendarScreen />
        </FrappUi>,
      );
    }),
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
    birthdays: [],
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

/**
 * Calendar on the phone (#9143) and the Tasks page it opens: the same days,
 * rows and words as web, from `@repo/hooks/calendar-view`.
 */
describe("the phone's Calendar", () => {
  beforeEach(() => {
    state.data = calendar();
    state.pushed = [];
    state.manage = false;
    state.tasks = [];
    state.tasksRead = "read";
    state.open = [];
    state.suggestions = [];
    state.meetings = [];
    state.claim.mockReset();
    state.markDone.mockClear();
    state.permissions = [];
    state.permissionsOut = false;
    state.hold = null;
    state.chatOnly = false;
    state.pushed = [];
    state.scrolledTo = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (screen = <CalendarScreen />) => {
    act(() => tree?.unmount());
    await act(async () => {
      tree = create(<FrappUi>{screen}</FrappUi>);
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  /** By its label, else by its own words where it has none. */
  const named = (start: string) =>
    pressables().find((node) =>
      (node.props.accessibilityLabel as string | undefined)?.startsWith(start),
    ) ??
    pressables().find(
      (node) =>
        node.props.accessibilityLabel === undefined &&
        node.findAllByType(Text)[0]?.props.children === start,
    );
  const ending = (end: string) =>
    pressables().find((node) =>
      (node.props.accessibilityLabel as string | undefined)?.endsWith(end),
    );
  const press = async (start: string) => {
    const node = named(start);
    if (!node) throw new Error(`Nothing to press named "${start}"`);
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };

  const page = viewWord(() => tree!);
  const busy = () =>
    tree!.root.findAll(
      (node) =>
        (node.props.accessibilityState as { busy?: boolean } | undefined)
          ?.busy === true,
    ).length > 0;
  /** The days on the wall a screen reader finds, by what is on them. */
  const dayWith = (what: string) => {
    const [found] = tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityState?.selected !== undefined &&
          (node.props.accessibilityLabel as string | undefined)?.includes(
            `: `,
          ) === true &&
          node.props.accessibilityLabel.includes(what),
      )
      .filter((node) => {
        for (let at = node.parent; at; at = at.parent)
          if (at.props.importantForAccessibility === "no-hide-descendants")
            return false;
        return true;
      });
    return found;
  };
  const shown = `${CALENDAR_WORDS.shown}, `;

  it("goes quiet once drawn (#8114)", () =>
    expectSettles(
      <FrappUi>
        <CalendarScreen />
      </FrappUi>,
    ));

  it("opens on this week, with today's tasks, what is overdue and your events under it", async () => {
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("December");
    expect(text).toContain("Today");
    // One overdue task is drawn as itself.
    expect(text).toContain("Return the cash box");
    expect(text).toContain("Submit your spring housing form");
    expect(text).toContain("Power Point Night");
    expect(text).not.toContain("Open game night");
    // Required of the viewer is said on its ticket.
    expect(ending(", Required")).toBeTruthy();
    // On this week and today there is nowhere to go back to.
    expect(named(CALENDAR_WORDS.today)).toBeUndefined();
    expect(dayWith("House cleanup")).toBeUndefined();
  });

  it("opens an event's own menu on a long press (#7897)", async () => {
    state.permissions = ["*"];
    await draw();
    const row = named("Power Point Night");
    expect(
      row?.props.accessibilityActions.map((a: { label: string }) => a.label),
    ).toEqual([
      "Edit event",
      "Duplicate",
      "Copy link",
      "Send in chat",
      "Delete event",
    ]);
  });

  it("opens an event's page", async () => {
    await draw();
    await press("Power Point Night");
    expect(state.pushed).toEqual(["/event?id=power"]);
  });

  it("says today is empty only once the tasks are read", async () => {
    const none = { events: [], tasks: [], birthdays: [] };
    state.data = calendar({}, { ...none, tasksLoading: true });
    await draw();
    expect(screenText(tree!)).not.toContain(EMPTY_PLACES.calendar.line);
    act(() => tree?.unmount());
    state.data = calendar({}, none);
    await draw();
    expect(screenText(tree!)).toContain(EMPTY_PLACES.calendar.line);
  });

  it("offers New event to who may make one, and New task on Tasks (#7008)", async () => {
    await draw();
    expect(named("New event")).toBeUndefined();
    act(() => tree?.unmount());
    state.permissions = [
      "events:create",
      "events:update",
      "tasks:create",
      "tasks:manage",
      "members:view",
    ];
    await draw();
    await press("New event");
    expect(state.pushed).toEqual(["/event-new"]);
    await draw(<TasksScreen />);
    expect(named("New event")).toBeUndefined();
    await press("New task");
    expect(state.pushed).toEqual(["/event-new", "/task-new"]);
  });

  it("takes New event away in a chat only chapter, and says Read only (#8877)", async () => {
    state.permissions = ["events:create", "events:update", "members:view"];
    state.hold = "Read only";
    state.chatOnly = true;
    await draw();
    expect(named("New event")).toBeUndefined();
    expect(screenText(tree!)).toContain("Read only");
  });

  it("greys New event while a change can't be saved", async () => {
    state.permissions = ["events:create", "events:update", "members:view"];
    state.hold = "You're offline";
    await draw();
    expect(named("New event")?.props.accessibilityHint).toBe(state.hold);
    await press("New event");
    expect(state.pushed).toEqual([]);
  });

  it("sums several overdue tasks up in one note, which opens Tasks", async () => {
    state.data = calendar(
      {},
      {
        tasks: [
          task("old", "Return the cash box", -3, "overdue"),
          task("older", "Hand back the keys", -5, "overdue"),
        ],
      },
    );
    await draw();
    expect(screenText(tree!)).not.toContain("Hand back the keys");
    await press("2 overdue tasks");
    // On the member's own, whichever scope they left on.
    expect(state.pushed).toEqual(["/tasks?whose=mine"]);
  });

  it("ticks a task on its day, and says what the box does", async () => {
    state.tasks = [
      taskRead("housing", "Submit your spring housing form", {
        due_date: day(0),
      }),
    ];
    state.data = calendar();
    state.toasts = [];
    await draw();
    await press("Mark done: Submit your spring housing form");
    expect(state.markDone).toHaveBeenCalledWith(
      expect.objectContaining({ id: "housing" }),
      { photoPaths: [] },
    );
    expect(state.toasts.at(-1)).toMatchObject({
      line: "Marked done",
      action: { label: "Undo" },
    });
  });

  it("has no box to tick while a change can't be saved", async () => {
    state.hold = "You're offline";
    state.tasks = [
      taskRead("housing", "Submit your spring housing form", {
        due_date: day(0),
      }),
    ];
    state.data = calendar();
    await draw();
    expect(named("Submit your spring housing form")).toBeDefined();
    expect(named("Mark done: Submit your spring housing form")).toBeUndefined();
  });

  it("says it is loading rather than an empty week", async () => {
    state.data = calendar({}, { loading: true });
    await draw();
    expect(busy()).toBe(true);
    expect(screenText(tree!)).not.toContain(CALENDAR_WORDS.nothingToday);
  });

  it("holds the days under what may wait on the viewer until that is known", async () => {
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
    state.permissionsOut = true;
    await draw();
    expect(busy()).toBe(true);
    state.permissionsOut = false;
    await draw();
    expect(busy()).toBe(false);
  });

  it("clips what waits on an officer over today, and nowhere else", async () => {
    state.permissions = ["tasks:manage"];
    state.tasks = ["One", "Two", "Three"].map((title, n) =>
      taskRead(`w${n}`, title, {
        assignee_id: "jordan",
        status: "COMPLETED",
        stored_status: "COMPLETED",
        completed_at: at(0, 0),
        proof_kind: "photo",
      }),
    );
    state.data = calendar();
    await draw();
    expect(screenText(tree!)).toContain(TASK_VIEW_WORDS.waitingOnYou);
    // With nothing else on the calendar, too.
    expect(named("One, jordan finished it")).toBeDefined();
    // Two stand here, and the page has them all.
    expect(named("Three")).toBeUndefined();
    await press(CALENDAR_WORDS.seeAll);
    expect(state.pushed).toEqual(["/tasks"]);
    await draw(<CalendarScreen initialDay={day(3)} />);
    expect(screenText(tree!)).not.toContain(TASK_VIEW_WORDS.waitingOnYou);
    state.permissions = [];
    await draw(<CalendarScreen initialDay={day(0)} />);
    expect(screenText(tree!)).not.toContain(TASK_VIEW_WORDS.waitingOnYou);
  });

  const taskRead = (
    id: string,
    title: string,
    extra: Record<string, unknown> = {},
  ) => ({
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
  });

  const openTasks = () => draw(<TasksScreen />);

  it("lists a member's tasks by when they're due, opens one, and ticks one that needs no proof", async () => {
    state.tasks = [
      taskRead("t-late", "Return the cash box", {
        status: "OVERDUE",
        due_date: day(-3),
      }),
      taskRead("t-photo", "Wash the rags", { proof_kind: "photo" }),
    ];
    await openTasks();
    const text = screenText(tree!);
    expect(text.indexOf("Overdue")).toBeLessThan(text.indexOf("This week"));
    await press("Wash the rags");
    expect(state.pushed).toEqual(["/task?id=t-photo"]);
    expect(named("Mark done: Wash the rags")).toBeUndefined();
    state.toasts = [];
    await press("Mark done: Return the cash box");
    expect(state.markDone).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t-late" }),
      { photoPaths: [] },
    );
    // It stays where it was, ticked, and the toast offers Undo (Paul, 2026-12-15).
    expect(named("Mark not done: Return the cash box")).toBeDefined();
    expect(state.toasts.at(-1)).toMatchObject({
      line: "Marked done",
      action: { label: "Undo" },
    });
    await act(async () => state.toasts.at(-1)!.action!.onAction());
    expect(state.reopen).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t-late" }),
    );
  });

  it("says it is loading, that it couldn't load, or that there is nothing", async () => {
    state.tasksRead = "loading";
    await openTasks();
    expect(busy()).toBe(true);
    state.tasksRead = "failed";
    await draw(<TasksScreen key="failed" />);
    expect(screenText(tree!)).toContain(TASK_VIEW_WORDS.cantLoad);
    state.tasksRead = "read";
    await draw(<TasksScreen key="read" />);
    expect(screenText(tree!)).toContain(EMPTY_PLACES.myTasks.line);
  });

  it("holds the tick while a change can't be saved, as web does", async () => {
    state.hold = "You're offline";
    state.tasks = [taskRead("t-late", "Return the cash box")];
    await openTasks();
    expect(named("Mark done: Return the cash box")).toBeUndefined();
    expect(named("Return the cash box")).toBeDefined();
  });

  // Paul, 2026-12-15: right click on web is a long press here (#8003). Its
  // Mark done is the row's own tick: the row stays, ticked, with Undo.
  it("opens a member's own task's menu on a long press, and its Mark done is the tick (#8003)", async () => {
    state.tasks = [taskRead("t-plain", "Wipe the counters")];
    state.toasts = [];
    state.markDone.mockClear();
    await openTasks();
    const row = named("Wipe the counters");
    const actions: { name: string; label: string }[] =
      row?.props.accessibilityActions ?? [];
    expect(actions.map((a) => a.label)).toEqual([
      "Mark done",
      "Start",
      "More time",
      "Copy link",
      "Send in chat",
    ]);
    await act(async () =>
      row?.props.onAccessibilityAction({
        nativeEvent: { actionName: actions[0]!.name },
      }),
    );
    expect(state.markDone).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t-plain" }),
      { photoPaths: [] },
    );
    expect(named("Mark not done: Wipe the counters")).toBeDefined();
    expect(state.toasts.at(-1)).toMatchObject({
      line: "Marked done",
      action: { label: "Undo" },
    });
  });

  // An officer's long press leads with changing the task, and Due date's
  // days open in their own short sheet, as web's submenu (#8003).
  it("moves a task's due date from an officer's long press (#8003)", async () => {
    state.permissions = ["members:view", "tasks:manage"];
    state.manage = true;
    state.updateTask.mockClear();
    state.tasks = [
      taskRead("t-given", "Stack the chairs", {
        assignee_id: "jordan",
        created_by: "me",
      }),
    ];
    await openTasks();
    await page.pick(TASK_VIEW_WORDS.given);
    const row = named("Stack the chairs");
    const actions: { name: string; label: string }[] =
      row?.props.accessibilityActions ?? [];
    const labels = actions.map((a) => a.label);
    // Due date's own rows are the menu's next step; a screen reader is offered
    // each by its whole name.
    expect(labels.slice(0, 3)).toEqual([
      "Nudge",
      "Due date: Today",
      "Due date: Tomorrow",
    ]);
    expect(labels).toContain("Mark done for them");
    expect(labels.at(-1)).toBe("Delete task");
    await act(async () =>
      row?.props.onAccessibilityAction({
        nativeEvent: { actionName: actions[0]!.name },
      }),
    );
    // Nudge leads (#8003): one push to the member.
    expect(state.nudge).toHaveBeenCalledWith("t-given", expect.anything());
    await act(async () =>
      row?.props.onAccessibilityAction({
        nativeEvent: { actionName: actions[2]!.name },
      }),
    );
    expect(state.updateTask).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "t-given",
        body: expect.objectContaining({ due_date: day(1) }),
      }),
      expect.anything(),
    );
  });

  it("puts Claim on one up for grabs only for who may", async () => {
    state.manage = true;
    state.open = [true, false].map((can, n) => ({
      id: `o-${n}`,
      title: can ? "Set up chairs" : "Not for you",
      status: "open",
      scope: "chapter",
      due_date: day(3),
      viewer_can_claim: can,
    }));
    await openTasks();
    await page.pick(TASK_VIEW_WORDS.chapter);
    const text = screenText(tree!);
    expect(text).toContain("Not for you");
    const [first, second] = ["Set up chairs", "Not for you"].map((title) =>
      text.indexOf(title),
    );
    expect(text.slice(first, second)).toContain(TASK_VIEW_WORDS.claim);
    expect(text.slice(second)).not.toContain(TASK_VIEW_WORDS.claim);
    expect(
      pressables().filter(
        (node) => node.props.accessibilityLabel === "Claim: Set up chairs",
      ),
    ).toHaveLength(1);
    expect(named("Claim: Not for you")).toBeUndefined();
  });

  it.each([
    ["claims", null],
    ["greys Claim while a change can't be saved", "You're offline"],
  ])("shows a member only Up for grabs, and %s", async (_, hold) => {
    state.hold = hold;
    state.tasks = [taskRead("t-mine", "Mine to do")];
    state.open = [
      {
        id: "o-1",
        title: "Set up chairs",
        status: "open",
        scope: "chapter",
        due_date: day(3),
        viewer_can_claim: true,
      },
    ];
    state.claim.mockResolvedValue({ id: "t-new" });
    await openTasks();
    // A member who manages none is offered only what they can see of the
    // chapter's.
    expect(await page.views()).toEqual([
      TASK_VIEW_WORDS.mine,
      TASK_VIEW_WORDS.upForGrabs,
    ]);
    await page.pick(TASK_VIEW_WORDS.upForGrabs);
    const text = screenText(tree!);
    expect(text).toContain("Up for grabs");
    expect(text).not.toContain("Mine to do");
    if (hold) {
      expect(named("Claim")?.props.accessibilityHint).toBe(hold);
      await press("Claim");
      expect(state.claim).not.toHaveBeenCalled();
      return;
    }
    await press("Claim");
    expect(state.claim).toHaveBeenCalledWith("o-1");
    expect(state.pushed).toEqual(["/task?id=t-new"]);
  });

  it("holds the posting a link names, on Up for grabs, past a long section's first rows (#7713)", async () => {
    state.tasks = [taskRead("t-mine", "Mine to do")];
    state.open = Array.from({ length: 12 }, (_, index) => ({
      id: `o-${index}`,
      title: `Posting ${index}`,
      status: "open",
      scope: "chapter",
      due_date: day(3),
      viewer_can_claim: true,
    }));
    await draw(<TasksScreen posting="o-10" />);
    const text = screenText(tree!);
    expect(text).toContain("Up for grabs");
    expect(text).not.toContain("Mine to do");
    // The section opens whole, so the held row is drawn.
    expect(text).toContain("Posting 11");
    const selected = tree!.root.findAll(
      (node) =>
        (node.props.accessibilityState as { selected?: boolean } | undefined)
          ?.selected === true &&
        typeof node.props.accessibilityLabel === "string",
    );
    expect(
      new Set(
        selected
          .map((node) => node.props.accessibilityLabel as string)
          .filter((label) => label.startsWith("Posting")),
      ),
    ).toEqual(new Set(["Posting 10, Due Sunday"]));
    // Scrolled to once, on its first layout.
    const laidOut = tree!.root.findAll(
      (node) =>
        node.props.collapsable === false &&
        typeof node.props.onLayout === "function",
    );
    for (const node of [...laidOut, ...laidOut])
      act(() => node.props.onLayout());
    expect(state.scrolledTo).toHaveLength(1);
  });

  it("puts what waits on an officer first", async () => {
    state.manage = true;
    state.tasks = [
      taskRead("t-done", "Wash the rags", {
        assignee_id: "jordan",
        status: "COMPLETED",
        stored_status: "COMPLETED",
        completed_at: at(0, 0),
        proof_kind: "photo",
      }),
      taskRead("t-mine", "Book the bus"),
    ];
    await openTasks();
    const text = screenText(tree!);
    expect(text.indexOf("Waiting on you")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("Waiting on you")).toBeLessThan(
      text.indexOf("Book the bus"),
    );
  });

  it("lists the minutes whose suggested tasks wait after an officer's own, and opens their event (#7460)", async () => {
    state.manage = true;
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
    const text = screenText(tree!);
    expect(text.indexOf("Suggested")).toBeGreaterThan(
      text.indexOf("Book the bus"),
    );
    expect(text).toContain("December 1 · 1 suggested task");
    await press("Chapter meeting");
    await press("Exec meeting");
    // Minutes with no event open on their own screen (#7809).
    expect(state.pushed).toEqual(["/event?id=e-1", "/meeting?id=m-2"]);
  });

  it("lists This time last year under Suggested, a tap opening its form (#7811)", async () => {
    state.manage = true;
    state.permissions = [...state.permissions, "events:create", "members:view"];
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
        task: {
          title: "Book the formal venue",
          last_year_on: "2025-12-10",
          due_date: "2026-12-20",
        },
      },
    ];
    state.meetings = [];
    await openTasks();
    const text = screenText(tree!);
    expect(text).toContain("This time last year");
    expect(text).toContain(
      "Held on December 14, 2025. I don’t see it on this year’s calendar.",
    );
    await press("Winter Formal");
    await press("Book the formal venue");
    expect(state.pushed).toEqual([
      "/event-new?suggestion=ly-event",
      "/task-new?suggestion=1",
    ]);
    const { handedSuggestionChange } =
      await import("@/frapp/events/suggestion-change");
    expect(handedSuggestionChange()?.seed).toMatchObject({
      title: "Book the formal venue",
      due: "2026-12-20",
    });
  });

  it("shows everyone's from the word on the calendar's band", async () => {
    await draw();
    await press(shown);
    await press(CALENDAR_WORDS.chapter);
    // Picked, it is put away and says so.
    expect(screenText(tree!)).not.toContain(CALENDAR_WORDS.requiredOnly);
    expect(named(shown)?.props.accessibilityLabel).toBe(
      `${shown}${CALENDAR_WORDS.chapter}`,
    );
    expect(screenText(tree!)).toContain("Open game night");
  });

  it("takes a kind off the calendar, and stays open for the next", async () => {
    await draw();
    await press(shown);
    const box = () => named("Tasks")!;
    expect(box().props.accessibilityState).toEqual({ checked: true });
    await press("Tasks");
    expect(box().props.accessibilityState).toEqual({ checked: false });
    expect(screenText(tree!)).not.toContain("Submit your spring housing form");
    expect(screenText(tree!)).toContain("Power Point Night");
  });

  it("goes to Tasks from the same word", async () => {
    await draw();
    await press(shown);
    await press(CALENDAR_WORDS.goToTasks);
    expect(state.pushed).toEqual(["/tasks"]);
    expect(screenText(tree!)).not.toContain(CALENDAR_WORDS.requiredOnly);
  });

  it("lists the semester's required events with how each went, and nothing else", async () => {
    state.data = calendar(
      { required: true },
      {
        requiredEvents: [
          {
            event: event("a", "Chapter a", -4, 18),
            status: "ABSENT",
            marked_by: null,
            excuse_pending: false,
          } as unknown as RequiredEvent,
        ],
      },
    );
    await draw();
    expect(screenText(tree!)).toContain(CALENDAR_WORDS.earlier);
    expect(ending(", Missed")).toBeDefined();
    expect(screenText(tree!)).not.toContain("Return the cash box");
    // Its dots are the same events: the open one has none to name it.
    await press(CALENDAR_WORDS.openMonth);
    expect(dayWith("House cleanup")).toBeDefined();
    expect(dayWith("Power Point Night")).toBeUndefined();
  });

  it("starts the list at the day picked, and New event with it", async () => {
    state.permissions = ["events:create", "events:update", "members:view"];
    await draw();
    await press(CALENDAR_WORDS.openMonth);
    await act(async () => dayWith("House cleanup")!.props.onPress());
    const text = screenText(tree!);
    expect(text).toContain("House cleanup");
    expect(text).not.toContain("Power Point Night");
    expect(text).not.toContain("Return the cash box");
    await press("New event");
    expect(state.pushed).toEqual([`/event-new?day=${day(3)}`]);
    await press(CALENDAR_WORDS.today);
    expect(screenText(tree!)).toContain("Power Point Night");
  });

  it("turns its page without moving the list, by the week or the month", async () => {
    await draw();
    await press(CALENDAR_WORDS.nextWeek);
    expect(dayWith("House cleanup")).toBeDefined();
    expect(screenText(tree!)).toContain("Power Point Night");
    await press(CALENDAR_WORDS.openMonth);
    await press(CALENDAR_WORDS.nextMonth);
    expect(screenText(tree!)).toContain("January");
    expect(screenText(tree!)).toContain("Power Point Night");
    await press(CALENDAR_WORDS.closeMonth);
    expect(named(CALENDAR_WORDS.nextWeek)).toBeDefined();
  });

  it("opens the month on a pull down and closes it on one up, holding the page still meanwhile", async () => {
    await draw();
    const pull = async (words: string, velocityY: number) => {
      const { handlers } = tree!.root
        .findAll((node) => (node.type as unknown) === "GestureDetector")
        .find(
          (node) =>
            node.findAllByProps({ accessibilityLabel: words }).length > 0,
        )!.props.gesture as {
        handlers: Record<string, (event: object) => void>;
      };
      const still = () =>
        tree!.root.findAllByProps({ scrollEnabled: false }).length > 0;
      expect(still()).toBe(false);
      await act(async () => handlers.onStart!({}));
      expect(still()).toBe(true);
      await act(async () => {
        handlers.onEnd!({ velocityY });
        handlers.onFinalize!({});
      });
      expect(still()).toBe(false);
    };
    await pull(CALENDAR_WORDS.openMonth, 1000);
    expect(named(CALENDAR_WORDS.nextMonth)).toBeDefined();
    await pull(CALENDAR_WORDS.closeMonth, -1000);
    expect(named(CALENDAR_WORDS.nextWeek)).toBeDefined();
  });

  it("comes back to the page and day it was left on, and Today goes home (#8644)", async () => {
    await draw();
    await press(CALENDAR_WORDS.openMonth);
    await press(CALENDAR_WORDS.nextMonth);
    await draw();
    expect(screenText(tree!)).toContain("January");
    await press(CALENDAR_WORDS.today);
    expect(screenText(tree!)).toContain("December");
    expect(named(CALENDAR_WORDS.today)).toBeUndefined();
    // A link's day wins over where it was left.
    await draw(<CalendarScreen initialDay="2027-03-09" />);
    expect(screenText(tree!)).toContain("March");
  });

  it("draws a birthday as a line with a cake, and names it on its day", async () => {
    state.data = calendar(
      {},
      {
        birthdays: [
          {
            kind: "birthdays",
            key: "b1",
            title: "Jordan Ellis",
            userId: "u1",
            day: day(1),
          },
        ],
      },
    );
    await draw();
    expect(screenText(tree!)).toContain("Jordan Ellis's birthday");
    expect(dayWith("Jordan Ellis's birthday")).toBeDefined();
  });

  it("says the calendar couldn't load", async () => {
    state.data = calendar({}, { failed: true });
    await draw();
    expect(screenText(tree!)).toContain("The calendar couldn't load.");
  });

  it("says when the filters hid everything, with the way back (#9088)", async () => {
    state.data = calendar(
      { showTasks: false },
      { events: [], tasks: [], birthdays: [] },
    );
    await draw();
    expect(screenText(tree!)).toContain("Nothing fits these filters.");
    expect(screenText(tree!)).not.toContain(EMPTY_PLACES.calendar.line);
    expect(named("Clear filters")).toBeDefined();
  });
});
