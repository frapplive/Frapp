/**
 * The Tasks view's tick (Paul, 2026-12-15): it saves at once, says so with
 * Undo, and the row stays where it was, ticked, for a moment before it
 * leaves; Undo and the ticked box take it back.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskViewRow, TaskViewSection } from "./calendar-task-view";
import type { TaskRowModel } from "./task-page";
import {
  lingerInView,
  TASK_TICK_LINGER_MS,
  useTaskTicks,
  type LingeringRow,
} from "./task-ticks";
import type { Notice } from "./use-failure-line";

const moves = vi.hoisted(() => ({
  markDone: vi.fn(),
  reopen: vi.fn(),
}));

vi.mock("./use-task-page", () => ({
  useTaskStatusMoves: () => ({
    markDone: moves.markDone,
    reopen: moves.reopen,
    start: vi.fn(),
    pending: false,
  }),
}));

type TaskRowView = Extract<TaskViewRow, { kind: "task" }>;

function row(id: string): TaskRowView {
  return {
    kind: "task",
    key: `task:${id}`,
    taskId: id,
    copies: [id],
    title: `Task ${id}`,
    meta: "Due today",
    overdue: true,
    face: null,
    tick: { id } as TaskRowModel,
    done: false,
    untick: null,
  };
}

function section(key: string, ids: string[]): TaskViewSection {
  return { key, title: key, count: String(ids.length), rows: ids.map(row) };
}

const keys = (sections: TaskViewSection[]) =>
  sections.map((s) => [s.key, s.rows.map((r) => r.key)]);

describe("lingerInView", () => {
  const held = (id: string, at: Partial<LingeringRow> = {}): LingeringRow => ({
    row: { ...row(id), done: true },
    sectionKey: "overdue",
    sectionTitle: "Overdue",
    sectionAt: 0,
    index: 1,
    ...at,
  });

  it("keeps a ticked row where it was, drawn ticked", () => {
    const out = lingerInView([section("overdue", ["a", "c"])], {
      "task:b": held("b"),
    });
    expect(keys(out)).toEqual([["overdue", ["task:a", "task:b", "task:c"]]]);
    expect(out[0]!.rows[1]).toMatchObject({ done: true });
  });

  it("draws the held row over the live one while the write lands", () => {
    const out = lingerInView([section("overdue", ["a", "b"])], {
      "task:b": held("b"),
    });
    expect(out[0]!.rows[1]).toMatchObject({ key: "task:b", done: true });
  });

  it("brings back a section the tick emptied, in its place", () => {
    const out = lingerInView(
      [section("today", ["x"]), section("done", ["b"])],
      { "task:b": held("b", { index: 0 }) },
    );
    // Shown once: in Overdue, where it was, not yet in Done.
    expect(keys(out)).toEqual([
      ["overdue", ["task:b"]],
      ["today", ["task:x"]],
    ]);
  });

  it("changes nothing with nothing held", () => {
    const sections = [section("today", ["x"])];
    expect(lingerInView(sections, {})).toEqual(sections);
  });
});

describe("useTaskTicks", () => {
  let said: Notice[];
  const notify = (notice: Notice) => said.push(notice);

  beforeEach(() => {
    vi.useFakeTimers();
    said = [];
    moves.markDone.mockReset().mockResolvedValue(undefined);
    moves.reopen.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const place = (id: string) => ({
    row: row(id),
    section: section("overdue", [id]),
    sectionAt: 0,
    index: 0,
  });

  it("marks it done, holds the row ticked, and says so with Undo", async () => {
    const { result } = renderHook(() => useTaskTicks(notify));
    const task = { id: "a" } as TaskRowModel;
    await act(() => result.current.tick(task, place("a")));
    expect(moves.markDone).toHaveBeenCalledWith(task, { photoPaths: [] });
    expect(result.current.lingering["task:a"]?.row).toMatchObject({
      done: true,
      overdue: false,
      tick: null,
      untick: task,
    });
    expect(said).toEqual([
      {
        line: "Marked done",
        action: { label: "Undo", onAction: expect.any(Function) },
      },
    ]);
    act(() => vi.advanceTimersByTime(TASK_TICK_LINGER_MS));
    expect(result.current.lingering).toEqual({});
  });

  it("holds a row whose write is still on its way, past its two seconds", async () => {
    let land!: () => void;
    moves.markDone.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        land = resolve;
      }),
    );
    const { result } = renderHook(() => useTaskTicks(notify));
    act(
      () => void result.current.tick({ id: "a" } as TaskRowModel, place("a")),
    );
    act(() => vi.advanceTimersByTime(TASK_TICK_LINGER_MS));
    // Nothing to press on it: neither Mark done again nor Mark not done.
    expect(result.current.lingering["task:a"]?.row).toMatchObject({
      done: true,
      tick: null,
      untick: null,
    });
    await act(async () => land());
    expect(result.current.lingering).toEqual({});
    expect(said.at(-1)).toMatchObject({ line: "Marked done" });
  });

  it("takes it back with Undo", async () => {
    const { result } = renderHook(() => useTaskTicks(notify));
    const task = { id: "a" } as TaskRowModel;
    await act(() => result.current.tick(task, place("a")));
    await act(async () => said[0]!.action!.onAction());
    expect(moves.reopen).toHaveBeenCalledWith(task);
    expect(result.current.lingering).toEqual({});
    expect(said.at(-1)).toEqual({
      line: "Marked not done",
      action: { label: "Undo", onAction: expect.any(Function) },
    });
    // Its own Undo ticks it again, once, and offers no further Undo.
    await act(async () => said.at(-1)!.action!.onAction());
    await act(async () => said.at(-2)!.action!.onAction());
    expect(moves.markDone).toHaveBeenCalledTimes(2);
    expect(said.at(-1)).toEqual({ line: "Marked done" });
  });

  it("asks the server once when a done box is pressed twice", async () => {
    let land!: () => void;
    moves.reopen.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        land = resolve;
      }),
    );
    const { result } = renderHook(() => useTaskTicks(notify));
    const task = { id: "a" } as TaskRowModel;
    act(() => {
      result.current.untickRow("task:a", task);
      result.current.untickRow("task:a", task);
    });
    await act(async () => land());
    expect(moves.reopen).toHaveBeenCalledTimes(1);
    expect(said).toHaveLength(1);
  });

  it("runs a tick's Undo once, whether from its toast or its held box", async () => {
    const { result } = renderHook(() => useTaskTicks(notify));
    const task = { id: "a" } as TaskRowModel;
    await act(() => result.current.tick(task, place("a")));
    await act(async () => result.current.untickRow("task:a", task));
    await act(async () => said[0]!.action!.onAction());
    expect(moves.reopen).toHaveBeenCalledTimes(1);
    expect(result.current.lingering).toEqual({});
  });

  it("lets the row go and says why when Mark done fails", async () => {
    moves.markDone.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useTaskTicks(notify));
    await act(() =>
      result.current.tick({ id: "a" } as TaskRowModel, place("a")),
    );
    expect(result.current.lingering).toEqual({});
    expect(said).toHaveLength(1);
    expect(said[0]!.action).toBeUndefined();
    expect(said[0]!.line).toMatch(/^Couldn't save that\./);
  });
});
