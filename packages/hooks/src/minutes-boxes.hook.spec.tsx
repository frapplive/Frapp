/**
 * `useYoursBoxes`: which of the tasks minutes made the reader may tick where
 * they stand. The tick itself is `task-ticks.spec.tsx`'s.
 */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useYoursBoxes } from "./minutes-page";

const state = vi.hoisted(() => ({
  assignee: "me",
  modules: {} as Record<string, boolean>,
}));
vi.mock("./use-user", () => ({ useViewerUserId: () => "me" }));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: { enabled_modules: state.modules } }),
}));
vi.mock("./use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-tasks")>()),
  useTasks: () => ({
    data: [
      {
        id: "t1",
        title: "Order chairs",
        status: "TODO",
        assignee_id: state.assignee,
        is_overdue: false,
        due_date: null,
      },
    ],
  }),
}));
vi.mock("./task-ticks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./task-ticks")>()),
  useHeldTicks: () => ({ held: {}, tick: vi.fn(), untickRow: vi.fn() }),
}));

const boxOf = (isHeld = false) => {
  const row = { taskId: "t1", title: "Order chairs", status: "todo" as const };
  return renderHook(() => useYoursBoxes([row], vi.fn(), isHeld)).result.current(
    row,
  );
};

describe("useYoursBoxes", () => {
  beforeEach(() => {
    state.assignee = "me";
    state.modules = {};
  });

  it("ticks the reader's own copy", () => {
    expect(boxOf()).toMatchObject({ done: false });
  });

  it("only draws the box of a task that is someone else's copy", () => {
    state.assignee = "tess";
    expect(boxOf()).toBe("open");
  });

  it("only draws it while a task can't be changed, or with Tasks off", () => {
    expect(boxOf(true)).toBe("open");
    state.modules = { tasks: false };
    expect(boxOf()).toBe("open");
  });
});
