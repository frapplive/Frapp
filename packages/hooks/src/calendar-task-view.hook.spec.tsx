/**
 * `useCalendarTaskView` itself (#7460): Suggested reads the suggestions and
 * the minutes that name them only for an officer and only while the Tasks
 * view shows, and the view waits for them so nothing moves as they land.
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  suggestions: undefined as unknown,
  suggestionsLoading: false,
  meetings: undefined as unknown,
  meetingsLoading: false,
  suggestionsCalls: [] as unknown[],
  meetingsCalls: [] as unknown[],
  chatOnly: false,
}));
/** A read on its first try, or not out. */
const reading = vi.hoisted(() => (out: boolean) => ({
  errorUpdateCount: 0,
  failureCount: 0,
  fetchStatus: out ? "fetching" : "idle",
}));

vi.mock("./chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./chapter-gates")>()),
  useChatOnly: () => state.chatOnly,
}));

vi.mock("./tenant-kind", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./tenant-kind")>()),
  useServesChapterFeatures: () => true,
}));
vi.mock("./use-point-words", () => ({
  usePointWords: () => ({ point: "point", points: "points" }),
}));
vi.mock("./use-ai-suggestions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-ai-suggestions")>()),
  useAiSuggestions: (options: unknown) => {
    state.suggestionsCalls.push(options);
    return {
      data: state.suggestions,
      ...reading(state.suggestionsLoading),
      refetch: vi.fn(),
    };
  },
}));
vi.mock("./use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-meetings")>()),
  useMeetings: (options: unknown) => {
    state.meetingsCalls.push(options);
    return {
      data: state.meetings,
      isError: false,
      ...reading(state.meetingsLoading),
      refetch: vi.fn(),
    };
  },
}));
vi.mock("./use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-tasks")>()),
  useTasks: () => ({ data: [], isError: false, isFetching: false }),
}));
vi.mock("./use-frapp-client", async (importOriginal) => {
  const real = await importOriginal<typeof import("./use-frapp-client")>();
  return {
    ...real,
    useActiveChapterId: () => real.useClientScopeIfAny().chapterId,
  };
});
vi.mock("./use-open-tasks", () => ({
  useOpenTasks: () => ({ data: [], refetch: vi.fn() }),
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({ nameFor: () => null }),
}));
vi.mock("./use-now", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-now")>()),
  useNow: () => Date.now(),
}));
vi.mock("./shell-look", () => ({
  useShellLook: () => ({ access: { permissions: state.permissions } }),
}));
vi.mock("./use-user", () => ({
  useMyPermissions: () => ({
    data: { permissions: state.permissions },
    ...reading(false),
  }),
  useViewerUserId: () => "me",
}));

import { useCalendarTaskView, useDueTaskCount } from "./calendar-task-view";
import { TASK_LIST_PAGE_SIZE } from "@repo/validation";
import { taskKeys, useUpdateTaskStatus } from "./use-tasks";

const SUGGESTION = {
  id: "s1",
  kind: "task",
  status: "pending",
  source: { type: "meeting", id: "m1" },
  task: { title: "Book the venue" },
};
const MEETING = {
  id: "m1",
  event_id: "e1",
  event_name: "Chapter meeting",
  event_start_time: new Date().toISOString(),
  status: "posted",
};

beforeEach(() => {
  state.chatOnly = false;
  state.permissions = ["tasks:manage"];
  state.suggestions = { items: [SUGGESTION], has_more: false };
  state.suggestionsLoading = false;
  state.meetings = [MEETING];
  state.meetingsLoading = false;
  state.suggestionsCalls = [];
  state.meetingsCalls = [];
});

describe("useCalendarTaskView's Suggested (#7460)", () => {
  it("leads an officer's Tasks with the minutes whose suggestions wait", () => {
    const { result } = renderHook(() => useCalendarTaskView("mine"));
    expect(result.current.sections[0]?.rows[0]).toMatchObject({
      kind: "suggested",
      title: "Chapter meeting",
      opening: { kind: "event", eventId: "e1" },
    });
    expect(state.suggestionsCalls.at(-1)).toEqual({ enabled: true });
    expect(state.meetingsCalls.at(-1)).toEqual({ enabled: true });
  });

  it("reads nothing for a member, and shows them none", () => {
    state.permissions = [];
    const { result } = renderHook(() => useCalendarTaskView("mine"));
    expect(result.current.sections).toEqual([]);
    expect(state.suggestionsCalls.at(-1)).toEqual({ enabled: false });
    expect(state.meetingsCalls.at(-1)).toEqual({ enabled: false });
  });

  it("reads nothing for an officer of a chat only chapter (#8877)", () => {
    state.chatOnly = true;
    const { result } = renderHook(() => useCalendarTaskView("mine"));
    expect(result.current.sections).toEqual([]);
    expect(state.suggestionsCalls.at(-1)).toEqual({ enabled: false });
    expect(state.meetingsCalls.at(-1)).toEqual({ enabled: false });
  });

  it("holds the view on loading until Suggested and its minutes are read", () => {
    state.suggestionsLoading = true;
    state.suggestions = undefined;
    expect(
      renderHook(() => useCalendarTaskView("mine")).result.current.loading,
    ).toBe(true);
    state.suggestionsLoading = false;
    state.suggestions = { items: [SUGGESTION], has_more: false };
    state.meetings = undefined;
    state.meetingsLoading = true;
    const waiting = renderHook(() => useCalendarTaskView("mine")).result
      .current;
    expect(waiting.loading).toBe(true);
    expect(waiting.sections).toEqual([]);
  });

  it("never goes back to loading once it is drawn, whoever reads the minutes or the suggestions again", () => {
    state.suggestions = { items: [], has_more: false };
    state.meetings = undefined;
    const view = renderHook(() => useCalendarTaskView("mine"));
    expect(view.result.current.loading).toBe(false);
    // The app reads every minutes ahead: a read this view never asked for.
    state.meetingsLoading = true;
    view.rerender();
    expect(view.result.current.loading).toBe(false);
    expect(
      renderHook(() => useCalendarTaskView("mine")).result.current.loading,
    ).toBe(false);
    state.suggestions = undefined;
    state.suggestionsLoading = true;
    view.rerender();
    expect(view.result.current.loading).toBe(false);
  });
});

describe("useCalendarTaskView's This time last year (#7811)", () => {
  const LAST_YEAR = {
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
  };

  it("reads the suggestions for an officer who may edit events but not manage tasks, and lists last year's", () => {
    state.permissions = ["events:update"];
    state.suggestions = { items: [LAST_YEAR], has_more: false };
    const { result } = renderHook(() => useCalendarTaskView("mine"));
    expect(state.suggestionsCalls.at(-1)).toEqual({ enabled: true });
    // No minutes are read for them: Suggested is a task manager's.
    expect(state.meetingsCalls.at(-1)).toEqual({ enabled: false });
    expect(result.current.sections.map((s) => s.key)).toEqual(["last-year"]);
  });
});

describe("a list left on by someone who has since lost it", () => {
  it("shows their own in its place, and says so", () => {
    state.permissions = [];
    const { result } = renderHook(() => useCalendarTaskView("given"));
    expect(result.current.scope).toBe("mine");
    expect(result.current.scopes.map(({ value }) => value)).not.toContain(
      "given",
    );
  });

  it("is kept while it is offered", () => {
    state.permissions = ["tasks:manage"];
    const { result } = renderHook(() => useCalendarTaskView("given"));
    expect(result.current.scope).toBe("given");
  });
});

describe("useDueTaskCount (#8448)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function localDay(year: number, monthIndex: number, day: number): string {
    const d = new Date(year, monthIndex, day);
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${dd}`;
  }

  function taskRow(
    id: string,
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      id,
      title: `Task ${id}`,
      assignee_id: "me",
      status: "TODO",
      stored_status: "TODO",
      due_date: null,
      due_at: null,
      created_at: "2026-12-01T00:00:00.000Z",
      ...overrides,
    };
  }

  it("requests GET /v1/tasks with scope=mine_open and never without it", async () => {
    const GET = vi.fn().mockResolvedValue({ data: [], error: undefined });
    const queryClient = createTestQueryClient();

    const { result } = renderHook(() => useDueTaskCount(), {
      wrapper: createHookWrapper({
        client: { GET },
        queryClient,
        chapterId: "chapter-1",
      }),
    });

    await waitFor(() => expect(GET).toHaveBeenCalledTimes(1));
    expect(GET).toHaveBeenCalledWith(
      "/v1/tasks",
      expect.objectContaining({
        params: { query: { scope: "mine_open", limit: TASK_LIST_PAGE_SIZE } },
      }),
    );
    expect(result.current).toBe(0);
  });

  it("counts the same scoped rows as dueTasks, including a date-only task due today in the evening west of Greenwich (#8008)", async () => {
    // 2026-12-03 21:00 local: west of Greenwich, UTC is already 2026-12-04. An
    // API from before #8008 sends `status: "OVERDUE"` with `stored_status: "TODO"`.
    const evening = new Date(2026, 11, 3, 21, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(evening);

    const rows = [
      // Overdue
      taskRow("late", { due_date: localDay(2026, 11, 1) }),
      // Date-only, due today, that the server already calls OVERDUE
      taskRow("today-west", {
        due_date: localDay(2026, 11, 3),
        status: "OVERDUE",
        stored_status: "TODO",
      }),
      // Timed task due earlier today
      taskRow("morning", {
        due_at: new Date(2026, 11, 3, 9, 0, 0).toISOString(),
      }),
      // Future and undated — not counted
      taskRow("soon", { due_date: localDay(2026, 11, 5) }),
      taskRow("open-ended", { due_date: null }),
    ];
    const GET = vi.fn().mockResolvedValue({ data: rows, error: undefined });
    const queryClient = createTestQueryClient();

    const { result, unmount } = renderHook(() => useDueTaskCount(), {
      wrapper: createHookWrapper({
        client: { GET },
        queryClient,
        chapterId: "chapter-1",
      }),
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(result.current).toBe(3);
    unmount();
  });

  it("does not re-render on a tick that leaves the count unchanged, and re-renders when a task moves into Today", async () => {
    // One minute before local midnight on 2026-12-03.
    const beforeMidnight = new Date(2026, 11, 3, 23, 59, 0);
    vi.useFakeTimers();
    vi.setSystemTime(beforeMidnight);

    const rows = [taskRow("tomorrow", { due_date: localDay(2026, 11, 4) })];
    const GET = vi.fn().mockResolvedValue({ data: rows, error: undefined });
    const queryClient = createTestQueryClient();

    let renders = 0;
    const { result, unmount } = renderHook(
      () => {
        renders += 1;
        return useDueTaskCount();
      },
      {
        wrapper: createHookWrapper({
          client: { GET },
          queryClient,
          chapterId: "chapter-1",
        }),
      },
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(result.current).toBe(0);
    const rendersAtZero = renders;

    // 23:59:30 — still 2026-12-03, count stays 0, caller must not re-render.
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(result.current).toBe(0);
    expect(renders).toBe(rendersAtZero);

    // 00:00:00 on 2026-12-04 — task moves into Today, count becomes 1.
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(result.current).toBe(1);
    expect(renders).toBe(rendersAtZero + 1);

    // 00:00:30 — count stays 1, caller must not re-render.
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(result.current).toBe(1);
    expect(renders).toBe(rendersAtZero + 1);
    unmount();
  });

  it("raises the count immediately on Undo after a refetch drops the completed row from ownOpen", async () => {
    const today = localDay(
      new Date().getFullYear(),
      new Date().getMonth(),
      new Date().getDate(),
    );
    const task = taskRow("t1", { due_date: today });
    const queryClient = createTestQueryClient();
    // Seed the full list alongside own-open so Undo can read the completed row
    // even after own-open refetches without it.
    queryClient.setQueryData(taskKeys.lists("chapter-1"), [{ ...task }]);

    const GET = vi
      .fn()
      .mockResolvedValueOnce({ data: [{ ...task }], error: undefined })
      .mockResolvedValue({ data: [], error: undefined });

    let resolveUndo:
      ((value: { data: unknown; error: unknown }) => void) | null = null;
    const PATCH = vi
      .fn()
      .mockResolvedValueOnce({ data: { ok: true }, error: null })
      .mockImplementationOnce(
        () =>
          new Promise<{ data: unknown; error: unknown }>((resolve) => {
            resolveUndo = resolve;
          }),
      );

    const { result, unmount } = renderHook(
      () => ({
        count: useDueTaskCount(),
        updateStatus: useUpdateTaskStatus(),
      }),
      {
        wrapper: createHookWrapper({
          client: { GET, PATCH },
          queryClient,
          chapterId: "chapter-1",
        }),
      },
    );

    await waitFor(() => expect(result.current.count).toBe(1));

    // Mark done: count drops at once, PATCH succeeds, and ownOpen refetches to [].
    act(() => {
      result.current.updateStatus.mutate({
        id: "t1",
        body: { status: "COMPLETED" },
      });
    });

    await waitFor(() => {
      expect(result.current.count).toBe(0);
      expect(GET).toHaveBeenCalledTimes(2);
    });
    expect(queryClient.getQueryData(taskKeys.ownOpen("chapter-1"))).toEqual([]);

    // Undo while the PATCH is still in flight: count must rise immediately.
    act(() => {
      result.current.updateStatus.mutate({
        id: "t1",
        body: { status: "IN_PROGRESS" },
      });
    });

    await waitFor(() => expect(resolveUndo).not.toBeNull());
    expect(result.current.count).toBe(1);

    await act(async () => {
      resolveUndo!({ data: { ok: true }, error: null });
    });
    unmount();
  });

  it("drops the count back and removes the inserted row from ownOpen when Undo fails", async () => {
    const today = localDay(
      new Date().getFullYear(),
      new Date().getMonth(),
      new Date().getDate(),
    );
    const completedTask = taskRow("t1", {
      due_date: today,
      status: "COMPLETED",
      stored_status: "COMPLETED",
      completed_at: new Date().toISOString(),
    });
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(taskKeys.lists("chapter-1"), [
      { ...completedTask },
    ]);

    const GET = vi.fn().mockResolvedValue({ data: [], error: undefined });
    let resolveUndo:
      ((value: { data: unknown; error: unknown }) => void) | null = null;
    const PATCH = vi.fn(
      () =>
        new Promise<{ data: unknown; error: unknown }>((resolve) => {
          resolveUndo = resolve;
        }),
    );

    const { result, unmount } = renderHook(
      () => ({
        count: useDueTaskCount(),
        updateStatus: useUpdateTaskStatus(),
      }),
      {
        wrapper: createHookWrapper({
          client: { GET, PATCH },
          queryClient,
          chapterId: "chapter-1",
        }),
      },
    );

    await waitFor(() => expect(GET).toHaveBeenCalledTimes(1));
    expect(result.current.count).toBe(0);

    act(() => {
      result.current.updateStatus.mutate({
        id: "t1",
        body: { status: "IN_PROGRESS" },
      });
    });

    await waitFor(() => expect(resolveUndo).not.toBeNull());
    expect(result.current.count).toBe(1);

    await act(async () => {
      resolveUndo!({ data: null, error: new Error("Network down") });
    });

    await waitFor(() => expect(result.current.count).toBe(0));
    expect(queryClient.getQueryData(taskKeys.ownOpen("chapter-1"))).toEqual([]);
    unmount();
  });

  it("does not insert another member's task into ownOpen when marking it not done", async () => {
    const today = localDay(
      new Date().getFullYear(),
      new Date().getMonth(),
      new Date().getDate(),
    );
    const otherTask = taskRow("t-other", {
      assignee_id: "someone-else",
      due_date: today,
      status: "COMPLETED",
      stored_status: "COMPLETED",
    });
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(taskKeys.lists("chapter-1"), [{ ...otherTask }]);

    const GET = vi.fn().mockResolvedValue({ data: [], error: undefined });
    let resolvePatch:
      ((value: { data: unknown; error: unknown }) => void) | null = null;
    const PATCH = vi.fn(
      () =>
        new Promise<{ data: unknown; error: unknown }>((resolve) => {
          resolvePatch = resolve;
        }),
    );

    const { result, unmount } = renderHook(
      () => ({
        count: useDueTaskCount(),
        updateStatus: useUpdateTaskStatus(),
      }),
      {
        wrapper: createHookWrapper({
          client: { GET, PATCH },
          queryClient,
          chapterId: "chapter-1",
        }),
      },
    );

    await waitFor(() => expect(GET).toHaveBeenCalledTimes(1));
    expect(result.current.count).toBe(0);

    act(() => {
      result.current.updateStatus.mutate({
        id: "t-other",
        body: { status: "IN_PROGRESS" },
      });
    });

    await waitFor(() => expect(resolvePatch).not.toBeNull());
    expect(result.current.count).toBe(0);
    expect(queryClient.getQueryData(taskKeys.ownOpen("chapter-1"))).toEqual([]);

    await act(async () => {
      resolvePatch!({ data: { ok: true }, error: null });
    });
    unmount();
  });
});
