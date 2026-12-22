/** @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  taskMentionFacts,
  useTaskMention,
  useTaskMentionOptions,
} from "./task-mentions";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const { taskRows } = vi.hoisted(() => ({
  taskRows: { current: [] as unknown[] },
}));
vi.mock("./use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-tasks")>()),
  useTasks: () => ({ data: taskRows.current, isLoading: false }),
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u1" ? "Casey Lee" : null),
  }),
}));

const row = (task_id: string, state = "ok") => ({
  task_id,
  state,
  title: task_id,
});

describe("useTaskMention (#6485)", () => {
  it("asks once for every chip that mounts together", async () => {
    const get = vi.fn(
      async (_path: string, init: { params: { query: { ids: string } } }) => ({
        data: init.params.query.ids
          .split(",")
          .map((id) => row(id, id === "b" ? "hidden" : "ok")),
        error: null,
      }),
    );
    const wrapper = createHookWrapper({
      client: { GET: get },
      queryClient: createTestQueryClient(),
      chapterId: "chapter-1",
      displayName: "TaskMentionWrapper",
    });
    const { result } = renderHook(
      () => [useTaskMention("a"), useTaskMention("b"), useTaskMention("a")],
      { wrapper },
    );
    await waitFor(() =>
      expect(result.current.every((q) => q.isSuccess)).toBe(true),
    );
    expect(get).toHaveBeenCalledTimes(1);
    expect(get.mock.calls[0]?.[1].params.query.ids).toBe("a,b");
    expect(result.current[1]?.data?.state).toBe("hidden");
  });

  it("leaves a failed read undefined, never a removed task", async () => {
    const get = vi.fn(async () => ({ data: null, error: { status: 403 } }));
    const wrapper = createHookWrapper({
      client: { GET: get },
      queryClient: createTestQueryClient(),
      chapterId: "chapter-1",
      displayName: "TaskMentionWrapper",
    });
    const { result } = renderHook(() => useTaskMention("a"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});

describe("taskMentionFacts (#6509)", () => {
  const now = new Date("2026-12-02T12:00:00");

  it("names who has it, then its due", () => {
    expect(
      taskMentionFacts(
        { assignee_name: "Casey", done: false, due_date: "2026-11-30" },
        now,
      ),
    ).toEqual([
      { text: "Casey", overdue: false },
      expect.objectContaining({ overdue: true }),
    ]);
  });

  it("reads the due time and status as the chip does", () => {
    // Due at 5 PM today, read at noon the next day: overdue on the chip, so
    // overdue on the row.
    expect(
      taskMentionFacts(
        {
          assignee_name: null,
          done: false,
          due_date: "2026-12-05",
          due_at: "2026-12-01T17:00:00",
          status: "TODO",
        },
        now,
      )[0]?.overdue,
    ).toBe(true);
    expect(
      taskMentionFacts(
        { done: false, due_date: "2026-12-20", status: "OVERDUE" },
        now,
      )[0]?.overdue,
      // By this device's day, as its own words are (#8008).
    ).toBe(false);
  });

  it("says Done for a done task, and nothing for nobody and no due", () => {
    expect(
      taskMentionFacts(
        { assignee_name: null, done: true, due_date: "2026-11-30" },
        now,
      ),
    ).toEqual([{ text: "Done", overdue: false }]);
    expect(
      taskMentionFacts(
        { assignee_name: null, done: false, due_date: null },
        now,
      ),
    ).toEqual([]);
  });
});

describe("useTaskMentionOptions (#6509)", () => {
  it("names who has each task from the roster, with its due time and status", () => {
    taskRows.current = [
      {
        id: "t1",
        title: "Clean kitchen",
        status: "OVERDUE",
        due_date: "2026-12-01",
        due_at: "2026-12-01T17:00:00Z",
        assignee_id: "u1",
      },
      { id: "t2", title: "Clean kitchen", status: "TODO", assignee_id: null },
    ];
    const { result } = renderHook(() => useTaskMentionOptions(""));
    expect(result.current.options).toEqual([
      expect.objectContaining({
        id: "t1",
        assignee_name: "Casey Lee",
        due_at: "2026-12-01T17:00:00Z",
        status: "OVERDUE",
      }),
      expect.objectContaining({ id: "t2", assignee_name: null }),
    ]);
  });
});
