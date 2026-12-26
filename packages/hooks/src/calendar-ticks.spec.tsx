/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { heldOnDays, useDayTicks } from "./calendar-ticks";
import type { ScheduleDay, ScheduleRow } from "./calendar-view";

const moves = vi.hoisted(() => ({
  markDone: vi.fn(async () => {}),
  reopen: vi.fn(async () => {}),
}));
vi.mock("./use-task-page", async (original) => ({
  ...(await original<object>()),
  useTaskStatusMoves: () => moves,
}));

type DayTask = Extract<ScheduleRow, { kind: "task" }>;

const task = (id: string, kind = "mine") =>
  ({
    kind: "task",
    key: `task:${id}`,
    task: { kind, taskId: id, title: id },
    meta: "",
    late: false,
  }) as unknown as DayTask;
const day = (on: string, rows: ScheduleRow[]): ScheduleDay => ({
  day: on,
  heading: on,
  date: "",
  rows,
});
/** A row of `GET /v1/tasks`. */
const read = (id: string, change: object = {}) => ({
  id,
  title: id,
  status: "TODO",
  stored_status: "TODO",
  assignee_id: "me",
  created_by: "boss",
  due_date: "2026-12-24",
  proof_kind: "none",
  ...change,
});

describe("a tick on Calendar's days", () => {
  beforeEach(() => vi.clearAllMocks());

  const ticksOn = (days: ScheduleDay[], tasks: unknown[]) =>
    renderHook(
      ({ on, rows }: { on: ScheduleDay[]; rows: unknown[] }) =>
        useDayTicks(on, rows, vi.fn()),
      { initialProps: { on: days, rows: tasks } },
    );

  it("is on their own task done in one press, and no other", () => {
    const rows = [task("own"), task("proof"), task("given", "assigned")];
    const on = day("2026-12-24", rows);
    const { result } = ticksOn(
      [on],
      [read("own"), read("proof", { proof_kind: "photo" }), read("given")],
    );
    expect(rows.map((row) => result.current.boxOf(on, row)?.label)).toEqual([
      "Mark done: own",
      undefined,
      undefined,
    ]);
  });

  it("holds the note where it was, ticked, once the read has it done", async () => {
    const [first, second] = [task("a"), task("b")];
    const on = day("2026-12-24", [first, second]);
    const { result, rerender } = ticksOn([on], [read("a"), read("b")]);
    await act(async () => result.current.boxOf(on, first)!.onPress());
    expect(moves.markDone).toHaveBeenCalledTimes(1);
    rerender({ on: [day("2026-12-24", [second])], rows: [read("b")] });
    const [shown] = result.current.days;
    expect(shown!.rows).toEqual([first, second]);
    expect(result.current.boxOf(shown!, first)).toMatchObject({
      done: true,
      label: "Mark not done: a",
    });
  });

  it("takes a tick back once it has saved, never while it is saving", async () => {
    let saved = () => {};
    moves.markDone.mockImplementationOnce(
      () => new Promise<void>((done) => (saved = done)),
    );
    const row = task("a");
    const on = day("2026-12-24", [row]);
    const { result } = ticksOn([on], [read("a")]);
    act(() => result.current.boxOf(on, row)!.onPress());
    await act(async () => result.current.boxOf(on, row)!.onPress());
    expect(moves.reopen).not.toHaveBeenCalled();
    await act(async () => saved());
    await act(async () => result.current.boxOf(on, row)!.onPress());
    expect(moves.reopen).toHaveBeenCalledTimes(1);
  });
});

describe("the days with what was ticked", () => {
  const friday = { day: "2026-12-25", heading: "Friday", date: "" };

  it("bring back a day the tick emptied, in its place", () => {
    const days = [day("2026-12-24", []), day("2026-12-26", [task("x")])];
    const held = heldOnDays(days, [{ day: friday, row: task("a"), index: 0 }]);
    expect(held.map((one) => [one.day, one.rows.length])).toEqual([
      ["2026-12-24", 0],
      ["2026-12-25", 1],
      ["2026-12-26", 1],
    ]);
  });

  it("have it once while the read still lists it", () => {
    const row = task("a");
    const held = heldOnDays(
      [day("2026-12-25", [row])],
      [{ day: friday, row, index: 0 }],
    );
    expect(held[0]!.rows).toHaveLength(1);
  });
});
