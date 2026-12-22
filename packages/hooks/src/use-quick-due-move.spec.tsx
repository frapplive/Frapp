import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toTaskRow } from "./task-page";
import type { TaskTickNotice } from "./task-ticks";
import { useQuickDueMove } from "./use-task-row-menu";
import type { useTasks, useUpdateTask } from "./use-tasks";

const NOW = new Date("2026-12-21T15:00:00.000Z");

let tasks: Record<string, unknown>[];

function raw(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    title: "Bring a dish",
    status: "TODO",
    display_status: "TODO",
    assignee_id: `user-${id}`,
    due_date: "2026-12-28",
    due_at: null,
    group_id: "g1",
    created_at: "2026-12-01T12:00:00.000Z",
    ...over,
  };
}

/** Moves the first copy to December 30 and says what was sent and shown. */
function move() {
  const mutate = vi.fn(
    (_write: unknown, { onSuccess }: { onSuccess: () => void }) => onSuccess(),
  );
  const said: TaskTickNotice[] = [];
  const { result } = renderHook(() =>
    useQuickDueMove(
      (notice) => said.push(notice),
      { mutate } as unknown as ReturnType<typeof useUpdateTask>,
      { data: tasks } as unknown as ReturnType<typeof useTasks>,
    ),
  );
  result.current(toTaskRow(tasks[0]!)!, "2026-12-30", NOW);
  return { said, sent: () => mutate.mock.calls.map(([write]) => write) };
}

beforeEach(() => {
  tasks = [raw("a"), raw("b")];
});

describe("a due move on a task given to several people (#8626)", () => {
  it("moves everyone's copy, and Undo puts everyone's back", () => {
    const { said, sent } = move();
    expect(sent()).toEqual([
      {
        id: "a",
        body: { due_date: "2026-12-30", due_at: null, scope: "group" },
      },
    ]);
    said[0]!.action!.onAction();
    expect(sent()[1]).toEqual({
      id: "a",
      body: { due_date: "2026-12-28", due_at: null, scope: "group" },
    });
  });

  it("offers no Undo where someone was given more time", () => {
    tasks = [raw("a"), raw("b", { due_date: "2027-01-04" })];
    const { said } = move();
    expect(said).toHaveLength(1);
    expect(said[0]!.action).toBeUndefined();
  });

  it("moves one person's task as before", () => {
    tasks = [raw("a", { group_id: null })];
    const { said, sent } = move();
    expect(sent()).toEqual([
      { id: "a", body: { due_date: "2026-12-30", due_at: null } },
    ]);
    expect(said[0]!.action).toBeDefined();
  });
});
