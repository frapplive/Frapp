/** @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { taskMentionOptionFacts, useTaskMention } from "./task-mentions";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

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

describe("taskMentionOptionFacts (#6509)", () => {
  const now = new Date("2026-12-02T12:00:00");

  it("names who has it, then its due", () => {
    expect(
      taskMentionOptionFacts(
        { assignee_name: "Casey", done: false, due_date: "2026-11-30" },
        now,
      ),
    ).toEqual([
      { text: "Casey", overdue: false },
      expect.objectContaining({ overdue: true }),
    ]);
  });

  it("says Done for a done task, and nothing for nobody and no due", () => {
    expect(
      taskMentionOptionFacts(
        { assignee_name: null, done: true, due_date: "2026-11-30" },
        now,
      ),
    ).toEqual([{ text: "Done", overdue: false }]);
    expect(
      taskMentionOptionFacts(
        { assignee_name: null, done: false, due_date: null },
        now,
      ),
    ).toEqual([]);
  });
});
