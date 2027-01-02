import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toTaskRow } from "./task-page";
import { useTaskMenuRows } from "./use-task-menu";

const api = vi.hoisted(() => ({
  del: vi.fn(),
  update: vi.fn(),
  status: vi.fn(),
}));
vi.mock("./use-now", () => ({
  useNow: () => new Date(2026, 11, 3, 12).getTime(),
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({ nameFor: () => "Sam Whitlock" }),
}));
vi.mock("./use-task-nudges", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-task-nudges")>()),
  useNudgeTask: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("./use-open-tasks", () => ({
  useReleaseTask: () => ({ mutate: vi.fn() }),
}));
vi.mock("./use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-tasks")>()),
  useConfirmTask: () => ({ mutate: vi.fn() }),
  useDeleteTask: () => ({ mutate: api.del, isPending: false }),
  useTasks: () => ({ data: [] }),
  useUpdateTask: () => ({ mutate: api.update }),
  useUpdateTaskStatus: () => ({
    mutate: api.status,
    mutateAsync: api.status,
    isPending: false,
  }),
}));

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
});

const task = (extra: Record<string, unknown> = {}) =>
  toTaskRow({
    id: "t-1",
    title: "Wash the rags",
    status: "TODO",
    stored_status: "TODO",
    due_date: "2026-12-06",
    assignee_id: "sam",
    proof_kind: "none",
    ...extra,
  })!;

function open(hold: string | null = null, own: { pickDate?: () => void } = {}) {
  const go = {
    ...own,
    task: vi.fn(),
    edit: vi.fn(),
    reassign: vi.fn(),
    duplicate: vi.fn(),
  };
  const onGone = vi.fn();
  const hook = renderHook(() =>
    useTaskMenuRows({
      hold,
      toast: vi.fn(),
      failed: vi.fn(),
      tellDone: vi.fn(),
      tellMoved: vi.fn(),
      copy: { text: vi.fn(), origin: () => "https://app.test" },
      go,
      onGone,
    }),
  );
  return { hook, go, onGone };
}

describe("a task's menu rows", () => {
  it("holds every write while writes are paused, and still copies and shares", () => {
    const { rowFor } = open("Paused").hook.result.current;
    const held = (key: Parameters<typeof rowFor>[0]) =>
      rowFor(key, task()).disabled ?? false;
    expect(
      (["markDone", "nudge", "dueDate", "edit", "delete"] as const).map(held),
    ).toEqual([true, true, true, true, true]);
    expect((["copyLink", "sendInChat"] as const).map(held)).toEqual([
      false,
      false,
    ]);
  });

  it("reads Nudged, and waits, for a day after a nudge", () => {
    const { rowFor } = open().hook.result.current;
    const nudge = (at: string | null) => {
      const { label, disabled } = rowFor("nudge", task({ last_nudged_at: at }));
      return [label, disabled];
    };
    expect(nudge(null)).toEqual(["Nudge", false]);
    expect(nudge(new Date(2026, 11, 3, 9).toISOString())).toEqual([
      "Nudged",
      true,
    ]);
  });

  it("opens a task that asks for proof instead of marking it done", () => {
    const { hook, go } = open();
    const own = { markDone: vi.fn() };
    hook.result.current
      .rowFor("markDone", task({ proof_kind: "photo" }), own)
      .onSelect();
    expect(go.task).toHaveBeenCalledWith("t-1");
    expect(own.markDone).not.toHaveBeenCalled();
    hook.result.current.rowFor("markDone", task(), own).onSelect();
    expect(own.markDone).toHaveBeenCalledOnce();
  });

  it("moves a repeating task's due on this copy alone, without asking", () => {
    const { hook } = open();
    const repeating = task({
      series: {
        id: "s-1",
        recurrence_rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=SU;TZID=UTC",
        next_due_date: "2026-12-13",
        ended: false,
      },
    });
    act(() => hook.result.current.dueRows(repeating).days[0]!.onSelect());
    expect(api.update.mock.calls.map(([sent]) => sent)).toEqual([
      { id: "t-1", body: { due_date: "2026-12-03", due_at: null } },
    ]);
  });

  it("asks the app's own month for any other day, and Edit where it has none", () => {
    const { hook, go } = open();
    act(() => hook.result.current.dueRows(task()).pick.onSelect());
    expect(go.edit).toHaveBeenCalledWith("t-1");

    const pickDate = vi.fn();
    const own = open(null, { pickDate });
    act(() => own.hook.result.current.dueRows(task()).pick.onSelect());
    expect(pickDate).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t-1" }),
    );
    expect(own.go.edit).not.toHaveBeenCalled();
    act(() => own.hook.result.current.moveDue(task(), "2026-12-20"));
    expect(api.update.mock.calls[0]![0]).toMatchObject({
      id: "t-1",
      body: { due_date: "2026-12-20" },
    });
  });

  it("records a quick due under its own name, never the day", () => {
    const { days } = open().hook.result.current.dueRows(task());
    expect(days.length).toBeGreaterThan(0);
    for (const day of days) expect(day.track).toMatch(/^Due: \w+$/);
  });
});

describe("Delete, asked first", () => {
  const ask = (key: "delete" | "deleteForEveryone") => {
    const opened = open();
    const row = task({ group_id: "g-1" });
    act(() => opened.hook.result.current.rowFor(key, row).onSelect());
    return opened;
  };

  it("deletes one copy or every copy, by which row was pressed", () => {
    const confirm = (key: "delete" | "deleteForEveryone") => {
      const { hook } = ask(key);
      act(() => hook.result.current.deleteQuestion.onConfirm());
      return api.del.mock.lastCall![0];
    };
    expect(confirm("delete")).toBe("t-1");
    expect(confirm("deleteForEveryone")).toEqual({ id: "t-1", scope: "group" });
  });

  it("stays open until the delete lands, then leaves", () => {
    const { hook, onGone } = ask("delete");
    act(() => hook.result.current.deleteQuestion.onConfirm());
    expect(hook.result.current.deleteQuestion.open).toBe(true);
    expect(onGone).not.toHaveBeenCalled();
    act(() => api.del.mock.lastCall![1].onSuccess());
    expect(hook.result.current.deleteQuestion.open).toBe(false);
    expect(onGone).toHaveBeenCalledExactlyOnceWith("t-1");
  });
});
