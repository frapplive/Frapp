import { act, renderHook } from "@testing-library/react";
import { useCallback, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toTaskRow } from "./task-page";
import type { TaskPage, TaskPagePerson, TaskPageSteps } from "./use-task-page";
import {
  EMPTY_TASK_PROOF,
  taskPersonMenuEntries,
  useMarkDoneWithProof,
  useTakeOffTask,
  useTaskPeopleAnswers,
  useTaskStepMoves,
  type TaskPageOpen,
  type TaskProofDraft,
} from "./use-task-page-moves";

const api = vi.hoisted(() => ({
  confirm: vi.fn(),
  takeOff: vi.fn(),
  addStep: vi.fn(),
  status: vi.fn(),
}));
vi.mock("./use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-tasks")>()),
  useConfirmTask: () => ({ mutate: api.confirm }),
  useRemoveFromTaskGroup: () => ({ mutate: api.takeOff, isPending: false }),
  useAddSubtask: () => ({ mutate: api.addStep }),
  useSetSubtaskDone: () => ({ mutate: vi.fn() }),
  useRemoveStepWithUndo: () => ({ remove: vi.fn(), pending: false }),
  // Pending is each caller's own, as a real mutation's is.
  useUpdateTaskStatus: () => {
    const [isPending, setPending] = useState(false);
    const mutateAsync = useCallback(async (sent: unknown) => {
      setPending(true);
      try {
        return await api.status(sent);
      } finally {
        setPending(false);
      }
    }, []);
    return { mutateAsync, isPending };
  },
}));
vi.mock("./use-task-extensions", () => ({
  useApproveTaskExtension: () => ({ mutate: vi.fn() }),
}));

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
});

const person = (extra: Partial<TaskPagePerson> = {}): TaskPagePerson => ({
  taskId: "t-2",
  userId: "sam",
  name: "Sam",
  mark: null,
  line: "To do",
  tone: "quiet" as TaskPagePerson["tone"],
  isViewer: false,
  review: false,
  extensionId: null,
  removable: false,
  nudge: false,
  nudgeWaits: false,
  photo: null,
  ...extra,
});

describe("a person's menu on a task", () => {
  const icons = { nudge: "n", sendBack: "s", decline: "d", takeOff: "t" };
  const menu = (who: TaskPagePerson, hold: string | null = null) => {
    const onOpen = vi.fn();
    const onNudge = vi.fn();
    const entries = taskPersonMenuEntries(who, {
      icons,
      hold,
      onOpen,
      onNudge,
    });
    return { entries, onOpen, onNudge };
  };

  it("puts Take off last, in red, after a line only when rows come before", () => {
    const { entries } = menu(person({ nudge: true, removable: true }));
    expect(
      entries.map((e) => (e === "separator" ? e : [e.icon, e.danger ?? false])),
    ).toEqual([["n", false], "separator", ["t", true]]);
    expect(menu(person({ removable: true })).entries).toHaveLength(1);
    expect(menu(person()).entries).toEqual([]);
  });

  it("holds the paid answers, never Decline or Take off", () => {
    const { entries } = menu(
      person({ nudge: true, review: true, extensionId: "x", removable: true }),
      "Paused",
    );
    expect(
      entries.flatMap((e) => (e === "separator" ? [] : [[e.icon, e.disabled]])),
    ).toEqual([
      ["n", true],
      ["s", true],
      ["d", false],
      ["t", false],
    ]);
  });

  it("opens each question on that person's own part", () => {
    const { entries, onOpen } = menu(
      person({ review: true, extensionId: "x-1", removable: true }),
    );
    for (const e of entries) if (e !== "separator") e.onSelect();
    expect(onOpen.mock.calls.map(([open]) => open)).toEqual([
      { kind: "sendBack", taskId: "t-2", name: "Sam" },
      { kind: "decline", taskId: "t-2", requestId: "x-1", name: "Sam" },
      { kind: "takeOff", taskId: "t-2", userId: "sam", name: "Sam" },
    ]);
  });
});

it("answers one person at a time", () => {
  const hook = renderHook(() => useTaskPeopleAnswers(vi.fn()));
  act(() => hook.result.current.confirm(person()));
  expect(hook.result.current.acting).toBe("confirm:t-2");
  act(() => hook.result.current.confirm(person({ taskId: "t-3" })));
  expect(api.confirm).toHaveBeenCalledOnce();
  act(() => api.confirm.mock.calls[0]![1].onSettled());
  expect(hook.result.current.acting).toBeNull();
});

it("leaves the page only when the part taken off is the one on it", () => {
  const onOff = vi.fn();
  const off = (taskId: string) => {
    const open: TaskPageOpen = {
      kind: "takeOff",
      taskId,
      userId: "sam",
      name: "Sam",
    };
    const hook = renderHook(() =>
      useTakeOffTask({
        taskId: "t-1",
        open,
        say: vi.fn(),
        failed: vi.fn(),
        onOff,
      }),
    );
    hook.result.current.onConfirm();
    api.takeOff.mock.lastCall![1].onSuccess();
  };
  off("t-2");
  expect(onOff).toHaveBeenLastCalledWith(false);
  off("t-1");
  expect(onOff).toHaveBeenLastCalledWith(true);
});

describe("a task's steps", () => {
  const steps = (extra: Partial<TaskPageSteps> = {}): TaskPageSteps => ({
    rows: [],
    canTick: true,
    canEdit: true,
    full: false,
    ...extra,
  });
  const open = (given: TaskPageSteps, hold: string | null = null) =>
    renderHook(() =>
      useTaskStepMoves("t-1", given, {
        hold,
        failed: vi.fn(),
        notify: vi.fn(),
      }),
    ).result.current;

  it("adds a trimmed step and ignores a blank one", () => {
    const moves = open(steps());
    expect(moves.add("  ")).toBe(false);
    expect(moves.add(" Buy soap ")).toBe(true);
    expect(api.addStep).toHaveBeenCalledOnce();
    expect(api.addStep.mock.calls[0]![0]).toEqual({
      taskId: "t-1",
      title: "Buy soap",
    });
  });

  it("offers no add row once full, and nothing while a write is held", () => {
    expect(open(steps({ full: true }))).toMatchObject({
      canAdd: false,
      canEdit: true,
    });
    expect(open(steps(), "Paused")).toMatchObject({
      canTick: false,
      canEdit: false,
      canAdd: false,
    });
  });
});

describe("Mark done with its proof", () => {
  const page = {
    status: "ready",
    task: toTaskRow({
      id: "t-1",
      title: "Wash the rags",
      status: "TODO",
      stored_status: "TODO",
      assignee_id: "me",
      proof_kind: "photo",
    })!,
    sentBack: null,
    mine: true,
    controls: { markDoneHere: true, reopen: false },
  } as unknown as Extract<TaskPage, { status: "ready" }>;
  const open = (
    draft: TaskProofDraft<string>,
    upload: (photos: string[]) => Promise<string[] | null>,
  ) => {
    const onDone = vi.fn();
    const failed = vi.fn();
    const say = vi.fn();
    const hook = renderHook(() =>
      useMarkDoneWithProof(page, draft, {
        upload,
        onDone,
        failed,
        hold: null,
        say,
      }),
    );
    return { hook, onDone, failed, say };
  };

  it("waits for the photo the task asks for", async () => {
    const upload = vi.fn();
    const { hook } = open(EMPTY_TASK_PROOF, upload);
    expect(hook.result.current.unmet).not.toBeNull();
    await act(() => hook.result.current.markDone());
    expect(upload).not.toHaveBeenCalled();
    expect(api.status).not.toHaveBeenCalled();
  });

  it("has nothing to mark while the task is being read", async () => {
    const { result } = renderHook(() =>
      useMarkDoneWithProof(null, EMPTY_TASK_PROOF, {
        upload: vi.fn(),
        onDone: vi.fn(),
        failed: vi.fn(),
        hold: null,
        say: vi.fn(),
      }),
    );
    expect(result.current.tick).toBeNull();
    await act(() => result.current.markDone());
    await act(() => result.current.reopen());
    expect(api.status).not.toHaveBeenCalled();
  });

  it("ticks the box on its note, which says what it waits for", async () => {
    const waiting = open(EMPTY_TASK_PROOF, vi.fn());
    act(() => waiting.hook.result.current.tick!.onPress());
    expect(waiting.say).toHaveBeenCalledWith(waiting.hook.result.current.unmet);
    expect(api.status).not.toHaveBeenCalled();
    const { hook, onDone, say } = open(
      { ...EMPTY_TASK_PROOF, photos: ["a.jpg"] },
      async () => ["path/a.jpg"],
    );
    await act(async () => hook.result.current.tick!.onPress());
    expect(onDone).toHaveBeenCalledOnce();
    expect(say).not.toHaveBeenCalled();
  });

  it("marks nothing when the photos didn't go up", async () => {
    const { hook, onDone, failed } = open(
      { ...EMPTY_TASK_PROOF, photos: ["a.jpg"] },
      async () => null,
    );
    await act(() => hook.result.current.markDone());
    expect(api.status).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
    expect(hook.result.current.sending).toBe(false);
  });

  it("keeps the draft and says so when marking it done fails", async () => {
    api.status.mockRejectedValue(new Error("offline"));
    const { hook, onDone, failed } = open(
      { ...EMPTY_TASK_PROOF, photos: ["a.jpg"] },
      async () => ["path/a.jpg"],
    );
    await act(() => hook.result.current.markDone());
    expect(api.status).toHaveBeenCalled();
    expect(failed).toHaveBeenCalledOnce();
    expect(onDone).not.toHaveBeenCalled();
    expect(hook.result.current.sending).toBe(false);
  });

  // The row reads as done the moment Mark done is pressed, so Mark not done
  // is on screen while the first write is still out.
  it("holds Mark not done until Mark done has landed", async () => {
    let land = () => {};
    api.status.mockReturnValue(
      new Promise<void>((resolve) => {
        land = resolve;
      }),
    );
    const { hook } = open(
      { ...EMPTY_TASK_PROOF, photos: ["a.jpg"] },
      async () => ["path/a.jpg"],
    );
    expect(hook.result.current.moving).toBe(false);
    let marking = Promise.resolve();
    await act(async () => {
      marking = hook.result.current.markDone();
    });
    expect(hook.result.current.moving).toBe(true);
    await act(async () => {
      land();
      await marking;
    });
    expect(hook.result.current.moving).toBe(false);
  });
});
