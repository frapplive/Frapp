import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TASK_NUDGE_WORDS } from "@repo/validation";
import {
  TASK_VIEW_SECTION_ROWS,
  TASK_VIEW_WORDS,
  type TaskNudgeAll,
  type TaskViewRow,
  type TaskViewScope,
  type TaskViewSection,
} from "./calendar-task-view";
import { toTaskRow } from "./task-page";
import {
  taskBlocks,
  taskRowLead,
  tasksEmptyPlace,
  useNudgeAll,
  useTaskRowClaim,
  useTasksViewSection,
} from "./use-tasks-view";

type Handlers = {
  onSuccess: (data: unknown) => void;
  onError: (error: unknown) => void;
};
const hooks = vi.hoisted(() => ({
  nudge: { mutate: vi.fn(), isPending: false },
  claim: { mutateAsync: vi.fn(), isPending: false },
}));
vi.mock("./use-task-nudges", () => ({ useNudgeTasks: () => hooks.nudge }));
vi.mock("./use-open-tasks", () => ({ useClaimOpenTask: () => hooks.claim }));

const toasts = {
  toast: vi.fn(),
  errorToast: vi.fn(() => 1),
  dismissToast: vi.fn(() => true),
};
const last = (mutation: { mutate: ReturnType<typeof vi.fn> }) =>
  mutation.mutate.mock.lastCall![1] as Handlers;

beforeEach(() => {
  hooks.nudge.mutate.mockReset();
  hooks.claim.mutateAsync.mockReset();
  hooks.nudge.isPending = false;
  hooks.claim.isPending = false;
  for (const say of Object.values(toasts)) say.mockClear();
});
afterEach(cleanup);

it("never says the chapter's board is clear to someone who can't see it (#9088)", () => {
  expect(tasksEmptyPlace("chapter", { canManage: true })).toBe("chapterTasks");
  expect(tasksEmptyPlace("chapter", { canManage: false })).toBe("openTasks");
  expect(tasksEmptyPlace("given", { canManage: true })).toBe("givenTasks");
  expect(tasksEmptyPlace("mine", { canManage: true })).toBe("myTasks");
});

describe("how the page is drawn", () => {
  const sections = (...keys: string[]): TaskViewSection[] =>
    keys.map((key) => ({ key, title: key, count: null, rows: [] }));
  const drawn = (...keys: string[]) => {
    const { main, aside } = taskBlocks(sections(...keys));
    const say = (blocks: typeof main) =>
      blocks.map(
        ({ look, sections: on }) =>
          `${look}: ${on.map(({ section, at }) => `${section.key} ${at}`).join(", ")}`,
      );
    return { main: say(main), aside: say(aside) };
  };

  it("puts one's own on one pad, each knowing its place in the view", () => {
    expect(
      drawn("waiting", "mine:overdue", "mine:later", "done", "up-for-grabs"),
    ).toEqual({
      main: ["notes: waiting 0", "pad: mine:overdue 1, mine:later 2, done 3"],
      aside: ["flyers: up-for-grabs 4"],
    });
  });

  it("keeps other people's as rows, a heading each", () => {
    expect(drawn("chapter:overdue", "chapter:today", "suggested")).toEqual({
      main: ["rows: chapter:overdue 0", "rows: chapter:today 1"],
      aside: ["rows: suggested 2"],
    });
  });

  it("leaves nothing aside when there is nothing for it to stand beside", () => {
    expect(drawn("up-for-grabs", "last-year")).toEqual({
      main: ["flyers: up-for-grabs 0", "rows: last-year 1"],
      aside: [],
    });
  });
});

describe("a section's rows", () => {
  const posting = (id: number) =>
    ({
      kind: "open",
      key: `open-${id}`,
      openTaskId: `p${id}`,
      title: `Posting ${id}`,
      meta: "",
      canClaim: true,
    }) as TaskViewRow;
  // Its own key each time: Show all is kept for the visit.
  let next = 0;
  const section = (count: number): TaskViewSection => ({
    key: `spec-${next++}`,
    title: "Up for grabs",
    count: String(count),
    rows: Array.from({ length: count }, (_, id) => posting(id)),
  });
  const open = (
    of: TaskViewSection,
    held?: string,
    scope: TaskViewScope = "mine",
  ) => renderHook(() => useTasksViewSection(of, scope, held)).result;

  it("draws every row of a short one, with nothing more to show", () => {
    const result = open(section(TASK_VIEW_SECTION_ROWS));
    expect(result.current.rows).toHaveLength(TASK_VIEW_SECTION_ROWS);
    expect(result.current.more).toBeNull();
    expect(result.current.holds).toBe(false);
  });

  it("shows all of a long one and fewer again, kept for that scope alone", () => {
    const long = section(20);
    const result = open(long);
    expect(result.current.rows).toHaveLength(TASK_VIEW_SECTION_ROWS);
    expect(result.current.more?.label).toBe(TASK_VIEW_WORDS.showAll(20));
    act(() => result.current.more!.toggle());
    expect(result.current.rows).toHaveLength(20);
    expect(result.current.more?.label).toBe(TASK_VIEW_WORDS.showFewer);

    expect(open(long).current.rows).toHaveLength(20);
    expect(open(long, undefined, "chapter").current.rows).toHaveLength(
      TASK_VIEW_SECTION_ROWS,
    );
    expect(open(section(20)).current.rows).toHaveLength(TASK_VIEW_SECTION_ROWS);

    act(() => result.current.more!.toggle());
    expect(result.current.rows).toHaveLength(TASK_VIEW_SECTION_ROWS);
  });

  it("opens whole for a held posting past the first few", () => {
    const near = open(section(20), "p2").current;
    expect(near).toMatchObject({ holds: true });
    expect(near.rows).toHaveLength(TASK_VIEW_SECTION_ROWS);
    const far = open(section(20), "p15").current;
    expect(far).toMatchObject({ holds: true });
    expect(far.rows).toHaveLength(20);
    expect(far.more?.label).toBe(TASK_VIEW_WORDS.showFewer);
  });
});

describe("what leads a task's row", () => {
  const task = toTaskRow({
    id: "t1",
    title: "Wash the rags",
    status: "TODO",
    stored_status: "TODO",
    due_date: "2026-12-06",
    assignee_id: "me",
  })!;
  type TaskRow = Extract<TaskViewRow, { kind: "task" }>;
  const row = (over: Partial<TaskRow> = {}): TaskRow => ({
    kind: "task",
    key: "t1",
    taskId: "t1",
    title: "Wash the rags",
    meta: "",
    overdue: true,
    face: null,
    tick: null,
    done: false,
    untick: null,
    ...over,
  });

  it("is the circle that takes a done one back, then a done circle", () => {
    expect(
      taskRowLead(row({ done: true, untick: task, tick: task }), true),
    ).toEqual({ kind: "tick", task, done: true });
    // A done circle is never drawn overdue.
    expect(taskRowLead(row({ done: true, tick: task }), true)).toEqual({
      kind: "circle",
      done: true,
      overdue: false,
    });
  });

  it("is the tick on one's own, where the row can run it", () => {
    expect(taskRowLead(row({ tick: task, face: "u1" }), true)).toEqual({
      kind: "tick",
      task,
      done: false,
    });
    expect(taskRowLead(row({ tick: task, face: "u1" }), false)).toEqual({
      kind: "face",
      userId: "u1",
    });
  });

  it("is whose it is, else a circle in its own tone", () => {
    expect(taskRowLead(row({ face: "u1" }), true)).toEqual({
      kind: "face",
      userId: "u1",
    });
    for (const overdue of [true, false]) {
      expect(taskRowLead(row({ overdue }), true)).toEqual({
        kind: "circle",
        done: false,
        overdue,
      });
    }
  });
});

describe("Nudge all", () => {
  const two: TaskNudgeAll = {
    taskIds: ["a", "b", "c"],
    byPerson: [["a", "b"], ["c"]],
    people: ["Maya Kim", "Theo Park"],
  };
  const one: TaskNudgeAll = {
    taskIds: ["c"],
    byPerson: [["c"]],
    people: ["Theo Park"],
  };
  const none: TaskNudgeAll = { taskIds: [], byPerson: [], people: [] };
  const open = (nudge: TaskNudgeAll, held = false) =>
    renderHook((now: TaskNudgeAll) => useNudgeAll(now, { held, toasts }), {
      initialProps: nudge,
    });

  it("waits once everyone was nudged, and while writes are on hold", () => {
    expect(open(two).result.current).toMatchObject({
      label: TASK_NUDGE_WORDS.nudgeAll,
      disabled: false,
      asking: false,
    });
    expect(open(none).result.current).toMatchObject({
      label: TASK_NUDGE_WORDS.noneLeft,
      disabled: true,
    });
    expect(open(two, true).result.current).toMatchObject({
      label: TASK_NUDGE_WORDS.nudgeAll,
      disabled: true,
    });
  });

  it("asks first, and sends what it named even when the list changes under it", () => {
    const { result, rerender } = open(two);
    act(() => result.current.confirm.onConfirm());
    expect(hooks.nudge.mutate).not.toHaveBeenCalled();

    act(() => result.current.ask());
    rerender(one);
    expect(result.current.asking).toBe(true);
    expect(result.current.confirm).toMatchObject({
      title: TASK_NUDGE_WORDS.confirmTitle(2),
      line: expect.stringContaining(TASK_NUDGE_WORDS.confirmTasks(3)),
      commit: TASK_NUDGE_WORDS.nudge,
      pending: false,
    });
    expect(result.current.confirm.line).toContain("Maya");
    act(() => result.current.confirm.onConfirm());
    expect(hooks.nudge.mutate).toHaveBeenCalledWith(
      two.byPerson,
      expect.anything(),
    );
    act(() => last(hooks.nudge).onSuccess({ people: 2 }));
    expect(result.current.asking).toBe(false);
    expect(toasts.toast).toHaveBeenCalledWith({
      line: TASK_NUDGE_WORDS.sentMany(2),
      track: "tasks-view: sent many",
    });
  });

  it("closes and says so when it fails, and closes on Cancel", () => {
    const { result } = open(two);
    act(() => result.current.ask());
    act(() => result.current.confirm.onConfirm());
    act(() => last(hooks.nudge).onError(new TypeError("Failed to fetch")));
    expect(result.current.asking).toBe(false);
    expect(toasts.errorToast).toHaveBeenCalledWith({
      line: expect.stringContaining(TASK_NUDGE_WORDS.failed),
    });
    act(() => result.current.ask());
    act(() => result.current.cancel());
    expect(result.current.asking).toBe(false);
  });

  it("is pending while it sends", () => {
    hooks.nudge.isPending = true;
    expect(open(two).result.current.confirm.pending).toBe(true);
  });
});

describe("Claim on a row", () => {
  const claimed = async () => {
    const openTask = vi.fn();
    const { result } = renderHook(() => useTaskRowClaim({ toasts, openTask }));
    await act(async () => result.current.claim("p1"));
    expect(hooks.claim.mutateAsync).toHaveBeenCalledWith("p1");
    return openTask;
  };

  it("says it is claimed and opens the task it became", async () => {
    hooks.claim.mutateAsync.mockResolvedValue({ task: { id: "t9" }, id: "t9" });
    const openTask = await claimed();
    expect(toasts.toast).toHaveBeenCalledWith({
      line: TASK_VIEW_WORDS.claimed,
    });
    expect(openTask).toHaveBeenCalledWith("t9");
  });

  it("stays put when the answer names no task", async () => {
    hooks.claim.mutateAsync.mockResolvedValue(undefined);
    const openTask = await claimed();
    expect(toasts.toast).toHaveBeenCalledOnce();
    expect(openTask).not.toHaveBeenCalled();
  });

  it("says why one was lost", async () => {
    hooks.claim.mutateAsync.mockRejectedValue(new TypeError("Failed to fetch"));
    const openTask = await claimed();
    expect(toasts.errorToast).toHaveBeenCalledWith({
      line: expect.stringContaining(TASK_VIEW_WORDS.failed),
      track: "tasks-view: claim problem",
    });
    expect(toasts.toast).not.toHaveBeenCalled();
    expect(openTask).not.toHaveBeenCalled();
  });

  it("is pending while it is out", () => {
    hooks.claim.isPending = true;
    const { result } = renderHook(() =>
      useTaskRowClaim({ toasts, openTask: vi.fn() }),
    );
    expect(result.current.claiming).toBe(true);
  });
});
