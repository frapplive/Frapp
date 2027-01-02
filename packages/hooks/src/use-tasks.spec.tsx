/** @vitest-environment jsdom */
import { TASK_LIST_PAGE_SIZE } from "@repo/validation";
import type { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deriveDisplayStatus,
  ACTION_ITEM_TASKS,
  invalidateTask,
  readAllTaskPages,
  taskKeys,
  useConfirmTask,
  subtaskProgress,
  taskPhotoReadLink,
  useDeleteSubtask,
  useOwnOpenTasks,
  useRejectTask,
  useRemoveFromTaskGroup,
  useRemoveStepWithUndo,
  useAddToTaskGroup,
  useSetSubtaskDone,
  useTaskPhotoUrl,
  useTasks,
  useUpdateTask,
  useUpdateTaskStatus,
} from "./use-tasks";
import { activityKeys } from "./use-activity";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const place = vi.hoisted(() => ({ kind: "chapter" }));
vi.mock("./tenant-kind", () => ({
  useServesChapterFeatures: () => place.kind === "chapter",
}));

/**
 * The optimistic task writes live in the shared hooks (#560), so the task
 * page, the chat card and the phone all get one behaviour.
 *
 * Two of the cases below guard defects that type-check and read fine:
 * the `OVERDUE` prediction (a raw status write silently flips back on the next
 * refetch) and the surgical revert (a whole-snapshot restore silently undoes a
 * newer write).
 */

const CHAPTER = "chapter-1";
const TASK = "task-1";
const listKey = taskKeys.lists(CHAPTER);
const detailKey = taskKeys.detail(CHAPTER, TASK);

/** A future due date, so nothing derives to OVERDUE unless a test wants it. */
const FUTURE = "2999-01-01";

// `createTestQueryClient()` leaves `gcTime` at its default; don't set it to 0
// here. These tests seed cache entries that no component observes, and a zero gc time
// collects an unobserved entry the moment it is written — so the mutation would
// find an empty cache and correctly decline to write, for the wrong reason.
function createWrapper(client: unknown, queryClient: QueryClient) {
  return createHookWrapper({
    client,
    queryClient,
    chapterId: CHAPTER,
    displayName: "TasksHookWrapper",
  });
}

/**
 * A request fn whose calls stay pending until the test settles them by index,
 * so two overlapping mutations can be resolved out of order.
 */
function deferredCalls() {
  const settles: ((value: { data: unknown; error: unknown }) => void)[] = [];
  const fn = vi.fn(
    () =>
      new Promise<{ data: unknown; error: unknown }>((resolve) => {
        settles.push(resolve);
      }),
  );
  // `onMutate` awaits `cancelQueries`, so the request fn is not called until a
  // later microtask — settling by index has to wait for the call to exist.
  const settled = async (index: number) => {
    await waitFor(() => expect(settles.length).toBeGreaterThan(index));
    return settles[index]!;
  };
  return {
    fn,
    succeed: async (index = 0) =>
      (await settled(index))({ data: { ok: true }, error: null }),
    fail: async (index = 0, error: unknown = new Error("Network down")) =>
      (await settled(index))({ data: null, error }),
  };
}

function seedTask(
  queryClient: QueryClient,
  overrides: Record<string, unknown> = {},
) {
  const row = {
    id: TASK,
    title: "Submit ride-share list",
    status: "TODO",
    due_date: FUTURE,
    completed_at: null,
    points_awarded: false,
    ...overrides,
  };
  queryClient.setQueryData(detailKey, { ...row });
  queryClient.setQueryData(listKey, [
    { ...row },
    { id: "task-2", title: "Other", status: "TODO", due_date: FUTURE },
  ]);
  return row;
}

function cachedDetail(queryClient: QueryClient) {
  return queryClient.getQueryData(detailKey) as Record<string, unknown>;
}

function cachedListRow(queryClient: QueryClient) {
  const list = queryClient.getQueryData(listKey) as Record<string, unknown>[];
  return list.find((row) => row.id === TASK)!;
}

describe("deriveDisplayStatus", () => {
  // Mirrors `toDisplayStatus` in apps/api/src/application/services/task-view.service.ts.
  it.each([
    ["TODO", "2026-08-16", "2026-08-17", "OVERDUE"],
    ["IN_PROGRESS", "2026-08-16", "2026-08-17", "OVERDUE"],
    // Due *today* is not overdue — the server compares strictly less-than.
    ["TODO", "2026-08-17", "2026-08-17", "TODO"],
    ["IN_PROGRESS", "2026-08-18", "2026-08-17", "IN_PROGRESS"],
    // Only TODO and IN_PROGRESS derive; the others pass through untouched.
    ["COMPLETED", "2026-08-16", "2026-08-17", "COMPLETED"],
    ["OVERDUE", "2026-08-16", "2026-08-17", "OVERDUE"],
  ] as const)("%s due %s on %s → %s", (stored, due_date, today, expected) => {
    // 9:30 PM on the device: already tomorrow in UTC west of Greenwich (#8008).
    expect(
      deriveDisplayStatus(stored, { due_date }, new Date(`${today}T21:30:00`)),
    ).toBe(expected);
  });

  it("reads a task due at a time by that moment, whatever the day (#4003)", () => {
    const due = {
      due_date: "2026-08-17",
      due_at: new Date("2026-08-17T17:00:00").toISOString(),
    };
    expect(
      deriveDisplayStatus("TODO", due, new Date("2026-08-17T16:59:00")),
    ).toBe("TODO");
    expect(
      deriveDisplayStatus("TODO", due, new Date("2026-08-17T17:01:00")),
    ).toBe("OVERDUE");
  });

  it("passes through when the due date is missing or blank", () => {
    expect(deriveDisplayStatus("TODO", undefined)).toBe("TODO");
    expect(deriveDisplayStatus("TODO", { due_date: "" })).toBe("TODO");
  });
});

describe("useUpdateTaskStatus", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    vi.clearAllMocks();
  });

  it("writes the predicted status into both the detail and the list entry", async () => {
    seedTask(queryClient);
    const { fn, succeed } = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ id: TASK, body: { status: "IN_PROGRESS" } });
    });

    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("IN_PROGRESS");
      expect(cachedListRow(queryClient).status).toBe("IN_PROGRESS");
    });

    await act(async () => {
      await succeed();
    });
  });

  // The defect this guards: writing the raw next status onto an overdue row
  // lands in the cache, then the refetch correctly returns OVERDUE and the row
  // visibly reverts — reading to the member as a failed tap.
  // Seeded with the *stored* status rather than the rendered `OVERDUE`, so the
  // assertion discriminates three ways: `OVERDUE` only if the derivation ran,
  // `IN_PROGRESS` if the raw status was written, `TODO` if nothing was written.
  // Seeding `OVERDUE` here would pass on a no-op, which is the vacuous version.
  it("predicts OVERDUE for a task past its due date, not the raw status", async () => {
    seedTask(queryClient, { status: "TODO", due_date: "2020-01-01" });
    const { fn, succeed } = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ id: TASK, body: { status: "IN_PROGRESS" } });
    });

    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("OVERDUE");
    });

    await act(async () => {
      await succeed();
    });
  });

  /**
   * Both surfaces decide which action to offer from `stored_status` (#1051), so
   * an optimistic write that patches only `status` leaves the button unchanged
   * after a successful write. The member taps again and collects a 400 for an
   * action that already succeeded — which is exactly the failed-tap experience
   * `deriveDisplayStatus` exists to prevent, arriving by the other door.
   */
  it("patches stored_status alongside the rendered status", async () => {
    seedTask(queryClient, { status: "TODO", due_date: "2020-01-01" });
    const { fn, succeed } = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ id: TASK, body: { status: "IN_PROGRESS" } });
    });

    await waitFor(() => {
      // Still renders as overdue...
      expect(cachedDetail(queryClient).status).toBe("OVERDUE");
      // ...but the action authority has moved on, so the button changes.
      expect(cachedDetail(queryClient).stored_status).toBe("IN_PROGRESS");
      expect(cachedListRow(queryClient).stored_status).toBe("IN_PROGRESS");
    });

    await act(async () => {
      await succeed();
    });
  });

  it("reverts stored_status too when the write fails", async () => {
    seedTask(queryClient, { status: "TODO", stored_status: "TODO" });
    const { fn, fail } = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ id: TASK, body: { status: "IN_PROGRESS" } });
    });
    await waitFor(() => {
      expect(cachedDetail(queryClient).stored_status).toBe("IN_PROGRESS");
    });

    await act(async () => {
      await fail();
    });

    await waitFor(() => {
      expect(cachedDetail(queryClient).stored_status).toBe("TODO");
      expect(cachedDetail(queryClient).status).toBe("TODO");
    });
  });

  it("stamps completed_at when completing, mirroring the server", async () => {
    seedTask(queryClient, { status: "IN_PROGRESS" });
    const { fn, succeed } = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ id: TASK, body: { status: "COMPLETED" } });
    });

    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("COMPLETED");
      expect(typeof cachedDetail(queryClient).completed_at).toBe("string");
    });

    await act(async () => {
      await succeed();
    });
  });

  it("clears completed_at when the assignee takes back their completion", async () => {
    seedTask(queryClient, {
      status: "COMPLETED",
      stored_status: "COMPLETED",
      completed_at: "2026-10-01T12:00:00.000Z",
    });
    const { fn, succeed } = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ id: TASK, body: { status: "IN_PROGRESS" } });
    });

    await waitFor(() => {
      expect(cachedDetail(queryClient).stored_status).toBe("IN_PROGRESS");
      expect(cachedDetail(queryClient).completed_at).toBeNull();
    });

    await act(async () => {
      await succeed();
    });
  });

  it("rolls back on failure", async () => {
    seedTask(queryClient);
    const { fn, fail } = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ id: TASK, body: { status: "IN_PROGRESS" } });
    });
    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("IN_PROGRESS");
    });

    await act(async () => {
      await fail();
    });

    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("TODO");
      expect(cachedListRow(queryClient).status).toBe("TODO");
    });
  });

  // An illegal transition is a 400, and it takes exactly the same path as a
  // network failure — one path, not two. The server owns the transition table;
  // a client-side copy would be a second, wrong authority.
  it("rolls back a rejected transition exactly like a network failure", async () => {
    seedTask(queryClient);
    const { fn, fail } = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ id: TASK, body: { status: "COMPLETED" } });
    });
    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("COMPLETED");
    });

    await act(async () => {
      await fail(0, {
        message: "Invalid status transition from TODO to COMPLETED",
      });
    });

    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("TODO");
      expect(cachedDetail(queryClient).completed_at).toBeNull();
    });
  });

  /**
   * The race the surgical revert exists for. Mutation-level callbacks always
   * fire in v5, so a slow failure can land after a fast success on the same
   * task — rapid start-then-complete taps are the ordinary way to get there. A
   * whole-snapshot restore would undo the newer write; reverting field-by-field,
   * only while the cache still holds what this mutation wrote, does not.
   */
  it("leaves a newer write intact when an older mutation fails late", async () => {
    seedTask(queryClient);
    const { fn, succeed, fail } = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    // Tap 1: start. Stays in flight.
    act(() => {
      result.current.mutate({ id: TASK, body: { status: "IN_PROGRESS" } });
    });
    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("IN_PROGRESS");
    });

    // Tap 2: complete. Also in flight, and it wins.
    act(() => {
      result.current.mutate({ id: TASK, body: { status: "COMPLETED" } });
    });
    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("COMPLETED");
    });

    await act(async () => {
      await succeed(1);
    });
    await act(async () => {
      await fail(0);
    });

    // The failure belongs to a value nothing holds any more, so it says nothing.
    expect(cachedDetail(queryClient).status).toBe("COMPLETED");
  });

  /**
   * The detail and the list can legitimately hold different values for the same
   * task: `invalidateQueries` defaults to `refetchType: "active"`, so an
   * unmounted board's list entry goes stale while a mounted card refetches the
   * detail. Each entry therefore has to roll back to *its own* prior value —
   * replaying one entry's history into the other writes a row that entry never
   * held, and offline nothing ever repairs it.
   */
  it("rolls each entry back to its own prior value when the two disagree", async () => {
    queryClient.setQueryData(detailKey, {
      id: TASK,
      status: "IN_PROGRESS",
      due_date: FUTURE,
      completed_at: null,
    });
    queryClient.setQueryData(listKey, [
      {
        id: TASK,
        status: "COMPLETED",
        due_date: FUTURE,
        completed_at: "2026-08-16T10:00:00.000Z",
      },
    ]);

    const { fn, fail } = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ id: TASK, body: { status: "COMPLETED" } });
    });
    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("COMPLETED");
    });

    await act(async () => {
      await fail();
    });

    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("IN_PROGRESS");
      expect(cachedDetail(queryClient).completed_at).toBeNull();
    });
    // The seed carried no `stored_status`, so the revert removes the key rather
    // than writing a value the row never held — the `delete` branch of `undo`.
    expect(cachedDetail(queryClient).stored_status).toBeUndefined();
    // The list keeps what *it* held, not the detail's history.
    expect(cachedListRow(queryClient).status).toBe("COMPLETED");
    expect(cachedListRow(queryClient).completed_at).toBe(
      "2026-08-16T10:00:00.000Z",
    );
  });

  // Query-core ignores `setQueryData(undefined)`, so writing into an entry that
  // never resolved would be unrollbackable — and would flip the entry to
  // "success" with a payload the server never sent. What this asserts is the
  // observable half: no entry is *created*, on either key.
  it("creates no cache entry when neither the detail nor the list has resolved", async () => {
    const { fn, fail } = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ id: TASK, body: { status: "IN_PROGRESS" } });
    });

    await act(async () => {
      await fail();
    });

    expect(queryClient.getQueryData(detailKey)).toBeUndefined();
    expect(queryClient.getQueryData(listKey)).toBeUndefined();
  });

  it("leaves an envelope shape it does not understand byte-identical", async () => {
    const envelope = { items: [{ id: TASK, status: "TODO" }] };
    queryClient.setQueryData(listKey, envelope);
    const { fn, fail } = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ id: TASK, body: { status: "IN_PROGRESS" } });
    });

    await act(async () => {
      await fail();
    });

    expect(queryClient.getQueryData(listKey)).toBe(envelope);
  });
});

describe("useConfirmTask", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    vi.clearAllMocks();
  });

  it("writes points_awarded and confirmed_at, leaving the status alone", async () => {
    seedTask(queryClient, { status: "COMPLETED" });
    const { fn, succeed } = deferredCalls();
    const { result } = renderHook(() => useConfirmTask(), {
      wrapper: createWrapper({ POST: fn }, queryClient),
    });

    act(() => {
      result.current.mutate(TASK);
    });

    await waitFor(() => {
      expect(cachedDetail(queryClient).points_awarded).toBe(true);
      expect(typeof cachedDetail(queryClient).confirmed_at).toBe("string");
      expect(cachedDetail(queryClient).status).toBe("COMPLETED");
    });

    await act(async () => {
      await succeed();
    });
  });

  // A confirm is the one task action that moves the ledger, and `onSettled`
  // means a failed confirm reconciles the balance too rather than leaving the
  // rolled-back value unverified.
  it("invalidates the points family even when the confirm fails", async () => {
    seedTask(queryClient, { status: "COMPLETED" });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { fn, fail } = deferredCalls();
    const { result } = renderHook(() => useConfirmTask(), {
      wrapper: createWrapper({ POST: fn }, queryClient),
    });

    act(() => {
      result.current.mutate(TASK);
    });
    await act(async () => {
      await fail();
    });

    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["points"] });
    });
    expect(cachedDetail(queryClient).points_awarded).toBe(false);
  });
});

describe("useRejectTask", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    vi.clearAllMocks();
  });

  it("predicts IN_PROGRESS and clears completed_at", async () => {
    seedTask(queryClient, {
      status: "COMPLETED",
      completed_at: "2026-08-16T10:00:00.000Z",
    });
    const { fn, succeed } = deferredCalls();
    const { result } = renderHook(() => useRejectTask(), {
      wrapper: createWrapper({ POST: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({
        id: TASK,
        body: { comment: "Floor is still sticky" },
      });
    });

    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("IN_PROGRESS");
      expect(cachedDetail(queryClient).stored_status).toBe("IN_PROGRESS");
      expect(cachedDetail(queryClient).completed_at).toBeNull();
    });

    await act(async () => {
      await succeed();
    });
  });

  it("predicts OVERDUE when the rejected task is already past due", async () => {
    seedTask(queryClient, { status: "COMPLETED", due_date: "2020-01-01" });
    const { fn, succeed } = deferredCalls();
    const { result } = renderHook(() => useRejectTask(), {
      wrapper: createWrapper({ POST: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({
        id: TASK,
        body: { comment: "Floor is still sticky" },
      });
    });

    await waitFor(() => {
      expect(cachedDetail(queryClient).status).toBe("OVERDUE");
    });

    await act(async () => {
      await succeed();
    });
  });
});

describe("subtaskProgress (#4003)", () => {
  it("counts the done steps", () => {
    expect(
      subtaskProgress([
        { done_at: "2026-11-11T12:00:00Z" },
        { done_at: null },
        { done_at: null },
      ]),
    ).toEqual({ done: 1, total: 3, label: "1 of 3" });
  });

  it("is null for a task with no steps", () => {
    expect(subtaskProgress([])).toBeNull();
    expect(subtaskProgress(undefined)).toBeNull();
  });
});

describe("useSetSubtaskDone (#4003)", () => {
  let queryClient: QueryClient;
  const subtasks = [
    { id: "s1", title: "Counters", position: 0, done_at: null },
    { id: "s2", title: "Floor", position: 1, done_at: null },
  ];

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  function stepDone(id: string) {
    const steps = cachedDetail(queryClient).subtasks as {
      id: string;
      done_at: string | null;
    }[];
    return steps.find((step) => step.id === id)!.done_at !== null;
  }

  it("ticks the step in the cache before the server answers", async () => {
    seedTask(queryClient, { subtasks });
    const { fn, succeed } = deferredCalls();
    const { result } = renderHook(() => useSetSubtaskDone(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ taskId: TASK, subtaskId: "s1", done: true });
    });

    await waitFor(() => {
      expect(stepDone("s1")).toBe(true);
      expect(stepDone("s2")).toBe(false);
    });

    await act(async () => {
      await succeed();
    });
  });

  it("puts the box back when the server refuses", async () => {
    seedTask(queryClient, { subtasks });
    const { fn, fail } = deferredCalls();
    const { result } = renderHook(() => useSetSubtaskDone(), {
      wrapper: createWrapper({ PATCH: fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ taskId: TASK, subtaskId: "s1", done: true });
    });
    await waitFor(() => expect(stepDone("s1")).toBe(true));

    await act(async () => {
      await fail();
    });
    await waitFor(() => expect(stepDone("s1")).toBe(false));
  });

  it("brings a removed step back, in its place, when the server refuses", async () => {
    seedTask(queryClient, { subtasks });
    const { fn, fail } = deferredCalls();
    const { result } = renderHook(() => useDeleteSubtask(), {
      wrapper: createWrapper({ DELETE: fn }, queryClient),
    });
    const ids = () =>
      (cachedListRow(queryClient).subtasks as { id: string }[]).map(
        (step) => step.id,
      );

    act(() => {
      result.current.mutate({ taskId: TASK, subtaskId: "s1" });
    });
    await waitFor(() => expect(ids()).toEqual(["s2"]));

    await act(async () => {
      await fail();
    });
    await waitFor(() => expect(ids()).toEqual(["s1", "s2"]));
  });
});

describe("useRemoveStepWithUndo (sweep 12-14)", () => {
  let queryClient: QueryClient;
  const subtasks = [
    {
      id: "s1",
      title: "Counters",
      position: 0,
      done_at: "2026-12-14T10:00:00Z",
    },
    { id: "s2", title: "Floor", position: 1, done_at: null },
  ];
  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  it("offers each removal its own Undo, though the second came before the first answered", async () => {
    seedTask(queryClient, { subtasks });
    const { fn, succeed } = deferredCalls();
    const { result } = renderHook(() => useRemoveStepWithUndo(), {
      wrapper: createWrapper({ DELETE: fn }, queryClient),
    });
    const removed = vi.fn();
    act(() => {
      result.current.remove(
        TASK,
        { id: "s1", title: "Counters", done: true },
        { removed, failed: vi.fn() },
      );
      result.current.remove(
        TASK,
        { id: "s2", title: "Floor", done: false },
        { removed, failed: vi.fn() },
      );
    });
    await act(async () => {
      await succeed(0);
      await succeed(1);
    });
    await waitFor(() => expect(removed).toHaveBeenCalledTimes(2));
  });

  it("brings a ticked step back ticked, even once the page that removed it is gone", async () => {
    seedTask(queryClient, { subtasks });
    const POST = vi.fn(async () => ({
      data: { id: "s9", title: "Counters" },
      error: undefined,
    }));
    const PATCH = vi.fn(async () => ({ data: { ok: true }, error: undefined }));
    const DELETE = vi.fn(async () => ({ data: undefined, error: undefined }));
    const { result, unmount } = renderHook(() => useRemoveStepWithUndo(), {
      wrapper: createWrapper({ POST, PATCH, DELETE }, queryClient),
    });
    let undo: (() => void) | null = null;
    act(() => {
      result.current.remove(
        TASK,
        { id: "s1", title: "Counters", done: true },
        {
          removed: (next) => {
            undo = next;
          },
          failed: vi.fn(),
        },
      );
    });
    await waitFor(() => expect(undo).not.toBeNull());
    unmount();
    act(() => undo!());
    await waitFor(() => expect(PATCH).toHaveBeenCalledTimes(1));
    expect(PATCH.mock.calls[0]).toEqual([
      "/v1/tasks/{id}/subtasks/{subtaskId}",
      expect.objectContaining({ body: { done: true } }),
    ]);
  });
});

/**
 * #4037: the list is read in bounded pages, each resuming at the last row's
 * `created_at` and `id` exactly as received, so a list past the server's
 * row cap arrives whole.
 */
describe("readAllTaskPages", () => {
  const row = (index: number) => ({
    id: `task-${index}`,
    // Microseconds, as Postgres answers: passed back verbatim, never reparsed.
    created_at: "2026-01-01T00:00:00.123456+00:00",
  });

  it("follows the cursor until a short page, and returns one array", async () => {
    const pages = [
      Array.from({ length: TASK_LIST_PAGE_SIZE }, (_, i) => row(i)),
      Array.from({ length: TASK_LIST_PAGE_SIZE }, (_, i) =>
        row(TASK_LIST_PAGE_SIZE + i),
      ),
      [row(2 * TASK_LIST_PAGE_SIZE)],
    ];
    const GET = vi.fn();
    for (const page of pages) {
      GET.mockResolvedValueOnce({ data: page, error: undefined });
    }

    const rows = await readAllTaskPages({ GET } as never);

    expect(rows).toHaveLength(2 * TASK_LIST_PAGE_SIZE + 1);
    expect(GET).toHaveBeenCalledTimes(3);
    expect(GET).toHaveBeenNthCalledWith(1, "/v1/tasks", {
      params: { query: { limit: TASK_LIST_PAGE_SIZE } },
    });
    expect(GET).toHaveBeenNthCalledWith(2, "/v1/tasks", {
      params: {
        query: {
          limit: TASK_LIST_PAGE_SIZE,
          before: "2026-01-01T00:00:00.123456+00:00",
          before_id: `task-${TASK_LIST_PAGE_SIZE - 1}`,
        },
      },
    });
  });

  it("asks once more after an exactly full last page, and stops on empty", async () => {
    const GET = vi
      .fn()
      .mockResolvedValueOnce({
        data: Array.from({ length: TASK_LIST_PAGE_SIZE }, (_, i) => row(i)),
        error: undefined,
      })
      .mockResolvedValueOnce({ data: [], error: undefined });

    const rows = await readAllTaskPages({ GET } as never);

    expect(rows).toHaveLength(TASK_LIST_PAGE_SIZE);
    expect(GET).toHaveBeenCalledTimes(2);
  });

  it("takes an API that ignores paging at its word, rather than looping", async () => {
    // An API from before paging answers the whole list to every request.
    const whole = Array.from({ length: 250 }, (_, i) => row(i));
    const ignoresLimit = vi
      .fn()
      .mockResolvedValue({ data: whole, error: undefined });

    await expect(
      readAllTaskPages({ GET: ignoresLimit } as never),
    ).resolves.toHaveLength(250);
    expect(ignoresLimit).toHaveBeenCalledTimes(1);

    // Exactly a page long: the repeat of the first page ends it.
    const exact = Array.from({ length: TASK_LIST_PAGE_SIZE }, (_, i) => row(i));
    const ignoresCursor = vi
      .fn()
      .mockResolvedValue({ data: exact, error: undefined });

    await expect(
      readAllTaskPages({ GET: ignoresCursor } as never),
    ).resolves.toHaveLength(TASK_LIST_PAGE_SIZE);
    expect(ignoresCursor).toHaveBeenCalledTimes(2);
  });

  it("is what useTasks reads through", async () => {
    const GET = vi.fn().mockResolvedValue({ data: [row(1)], error: undefined });
    const queryClient = createTestQueryClient();

    const { result } = renderHook(() => useTasks(), {
      wrapper: createHookWrapper({
        client: { GET },
        queryClient,
        chapterId: CHAPTER,
      }),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(GET).toHaveBeenCalledWith(
      "/v1/tasks",
      expect.objectContaining({
        params: { query: { limit: TASK_LIST_PAGE_SIZE } },
      }),
    );
  });

  it("throws a failed page rather than returning part of the list", async () => {
    const failure = { message: "boom" };
    const GET = vi
      .fn()
      .mockResolvedValueOnce({
        data: Array.from({ length: TASK_LIST_PAGE_SIZE }, (_, i) => row(i)),
        error: undefined,
      })
      .mockResolvedValueOnce({ data: undefined, error: failure });

    await expect(readAllTaskPages({ GET } as never)).rejects.toBe(failure);
  });

  it("sends scope on every page, cursor pages included (#8448)", async () => {
    const pages = [
      Array.from({ length: TASK_LIST_PAGE_SIZE }, (_, i) => row(i)),
      [row(TASK_LIST_PAGE_SIZE)],
    ];
    const GET = vi.fn();
    for (const page of pages) {
      GET.mockResolvedValueOnce({ data: page, error: undefined });
    }

    const rows = await readAllTaskPages({ GET } as never, undefined, {
      scope: "mine_open",
    });

    expect(rows).toHaveLength(TASK_LIST_PAGE_SIZE + 1);
    expect(GET).toHaveBeenCalledTimes(2);
    expect(GET).toHaveBeenNthCalledWith(1, "/v1/tasks", {
      params: { query: { scope: "mine_open", limit: TASK_LIST_PAGE_SIZE } },
    });
    expect(GET).toHaveBeenNthCalledWith(2, "/v1/tasks", {
      params: {
        query: {
          scope: "mine_open",
          limit: TASK_LIST_PAGE_SIZE,
          before: "2026-01-01T00:00:00.123456+00:00",
          before_id: `task-${TASK_LIST_PAGE_SIZE - 1}`,
        },
      },
    });
  });
});

describe("useOwnOpenTasks (#8448)", () => {
  const ownOpenKey = taskKeys.ownOpen(CHAPTER);

  it("reads GET /v1/tasks with scope=mine_open and refetches on invalidateTask", async () => {
    const GET = vi.fn().mockResolvedValue({
      data: [{ id: TASK, created_at: "2026-01-01T00:00:00.000Z" }],
      error: undefined,
    });
    const queryClient = createTestQueryClient();

    const { result } = renderHook(() => useOwnOpenTasks(), {
      wrapper: createWrapper({ GET }, queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(GET).toHaveBeenCalledTimes(1);
    expect(GET).toHaveBeenCalledWith(
      "/v1/tasks",
      expect.objectContaining({
        params: { query: { scope: "mine_open", limit: TASK_LIST_PAGE_SIZE } },
      }),
    );

    await act(async () => {
      invalidateTask(queryClient, CHAPTER, TASK);
    });
    await waitFor(() => expect(GET).toHaveBeenCalledTimes(2));
  });

  it("asks for nothing in a council, which has no tasks", () => {
    place.kind = "council";
    const GET = vi.fn();
    renderHook(() => useOwnOpenTasks(), {
      wrapper: createWrapper({ GET }, createTestQueryClient()),
    });
    place.kind = "chapter";
    expect(GET).not.toHaveBeenCalled();
  });

  it("reads where the minutes' tasks stand again once one of them changes", async () => {
    const queryClient = createTestQueryClient();
    const minutes = ["meetings", CHAPTER, "m1", ACTION_ITEM_TASKS];
    queryClient.setQueryData(minutes, []);
    act(() => invalidateTask(queryClient, CHAPTER, TASK));
    expect(queryClient.getQueryState(minutes)?.isInvalidated).toBe(true);
  });

  it("applies and reverts optimistic status patches on both the full list and own-open list", async () => {
    const queryClient = createTestQueryClient();
    const row = seedTask(queryClient, { stored_status: "TODO" });
    queryClient.setQueryData(ownOpenKey, [{ ...row }]);

    const patch = deferredCalls();
    const { result } = renderHook(() => useUpdateTaskStatus(), {
      wrapper: createWrapper({ PATCH: patch.fn }, queryClient),
    });

    act(() => {
      result.current.mutate({ id: TASK, body: { status: "COMPLETED" } });
    });

    await waitFor(() =>
      expect(cachedListRow(queryClient).status).toBe("COMPLETED"),
    );
    const ownOpenAfterPatch = (
      queryClient.getQueryData(ownOpenKey) as Record<string, unknown>[]
    ).find((item) => item.id === TASK)!;
    expect(ownOpenAfterPatch.status).toBe("COMPLETED");
    expect(ownOpenAfterPatch.stored_status).toBe("COMPLETED");

    await act(async () => {
      await patch.fail(0);
    });

    await waitFor(() => expect(cachedListRow(queryClient).status).toBe("TODO"));
    const ownOpenAfterRevert = (
      queryClient.getQueryData(ownOpenKey) as Record<string, unknown>[]
    ).find((item) => item.id === TASK)!;
    expect(ownOpenAfterRevert.status).toBe("TODO");
    expect(ownOpenAfterRevert.stored_status).toBe("TODO");
  });
});

describe("useUpdateTask", () => {
  it("refreshes Activity, which draws the edited task's card (#4512)", async () => {
    const queryClient = createTestQueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const PATCH = vi.fn().mockResolvedValue({ data: {}, error: undefined });
    const { result } = renderHook(() => useUpdateTask(), {
      wrapper: createWrapper({ PATCH }, queryClient),
    });
    await act(async () => {
      await result.current.mutateAsync({ id: TASK, body: { title: "Mop" } });
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: activityKeys.chapter(CHAPTER),
    });
  });
});

describe("useAddToTaskGroup (#5905)", () => {
  it("posts the members to add and reads every task and Activity again", async () => {
    const queryClient = createTestQueryClient();
    const answer = {
      added: ["user-5"],
      group: { id: "g1", audience: "people", total: 5, done: 0, confirmed: 0 },
    };
    const POST = vi.fn().mockResolvedValue({ data: answer, error: undefined });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useAddToTaskGroup(), {
      wrapper: createWrapper({ POST }, queryClient),
    });

    let returned: unknown;
    await act(async () => {
      returned = await result.current.mutateAsync({
        id: TASK,
        assigneeIds: ["user-5"],
      });
    });

    expect(POST).toHaveBeenCalledWith("/v1/tasks/{id}/group/add", {
      params: { path: { id: TASK } },
      body: { assignee_ids: ["user-5"] },
    });
    expect(returned).toEqual(answer);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: taskKeys.all });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: activityKeys.chapter(CHAPTER),
    });
  });
});

describe("useRemoveFromTaskGroup (#5492)", () => {
  it("posts the members to take out and reads every task and Activity again", async () => {
    const queryClient = createTestQueryClient();
    const answer = {
      removed: ["user-2", "user-3"],
      group: {
        id: "g1",
        audience: "everyone",
        total: 10,
        done: 2,
        confirmed: 1,
      },
    };
    const POST = vi.fn().mockResolvedValue({ data: answer, error: undefined });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useRemoveFromTaskGroup(), {
      wrapper: createWrapper({ POST }, queryClient),
    });

    let returned: unknown;
    await act(async () => {
      returned = await result.current.mutateAsync({
        id: TASK,
        assigneeIds: ["user-2", "user-3"],
      });
    });

    expect(POST).toHaveBeenCalledWith("/v1/tasks/{id}/group/remove", {
      params: { path: { id: TASK } },
      body: { assignee_ids: ["user-2", "user-3"] },
    });
    expect(returned).toEqual(answer);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: taskKeys.all });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: activityKeys.chapter(CHAPTER),
    });
  });

  it("hands a refusal to the caller once, and still reads the tasks again", async () => {
    const queryClient = createTestQueryClient();
    const refusal = {
      statusCode: 400,
      message: "That is everyone: delete the task for everyone instead",
    };
    const POST = vi.fn().mockResolvedValue({ data: undefined, error: refusal });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useRemoveFromTaskGroup(), {
      wrapper: createWrapper({ POST }, queryClient),
    });

    await act(async () => {
      await expect(
        result.current.mutateAsync({ id: TASK, assigneeIds: ["user-2"] }),
      ).rejects.toBe(refusal);
    });
    expect(POST).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: taskKeys.all });
  });
});

describe("task photo links (#4646)", () => {
  const NOW = Date.parse("2026-12-07T12:00:00.000Z");
  const MIN = 60_000;
  const inMinutes = (minutes: number, from = NOW) =>
    new Date(from + minutes * MIN).toISOString();
  const KEY = ["task-photo-url", CHAPTER, TASK, "p1"];

  it("dates a read's link by the earlier of now and the API's signing time", () => {
    // Signed 10 minutes ago by the API's clock.
    expect(
      taskPhotoReadLink(
        { url: "https://read", url_expires_at: inMinutes(50) },
        NOW,
      ),
    ).toEqual({ url: "https://read", signedAt: NOW - 10 * MIN });
    // A device clock running slow sees the expiry past an hour away: dated now.
    expect(
      taskPhotoReadLink(
        { url: "https://read", url_expires_at: inMinutes(90) },
        NOW,
      ),
    ).toEqual({ url: "https://read", signedAt: NOW });
  });

  it("takes no read link that is already past its stale time, or none at all", () => {
    expect(
      taskPhotoReadLink(
        { url: "https://read", url_expires_at: inMinutes(14) },
        NOW,
      ),
    ).toBeNull();
    expect(
      taskPhotoReadLink({ url: null, url_expires_at: null }, NOW),
    ).toBeNull();
    expect(
      taskPhotoReadLink({ url: "https://read", url_expires_at: "soon" }, NOW),
    ).toBeNull();
    expect(taskPhotoReadLink(null, NOW)).toBeNull();
  });

  it("draws a fresh link from the read without asking for one, dated by its signing", async () => {
    const queryClient = createTestQueryClient();
    const GET = vi.fn();
    const expires = Date.now() + 25 * MIN;
    const { result } = renderHook(
      () =>
        useTaskPhotoUrl(TASK, {
          id: "p1",
          url: "https://read",
          url_expires_at: new Date(expires).toISOString(),
        }),
      { wrapper: createWrapper({ GET }, queryClient) },
    );
    expect(result.current.data).toBe("https://read");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(GET).not.toHaveBeenCalled();
    // Dated 35 minutes back, so it goes stale 10 minutes from now, well
    // before it expires, not 45 minutes from now.
    expect(queryClient.getQueryState(KEY)?.dataUpdatedAt).toBe(
      expires - 60 * MIN,
    );
  });

  it("replaces a stale cached link with the read's fresh one, asking for none", async () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(KEY, "https://old", {
      updatedAt: Date.now() - 46 * MIN,
    });
    const GET = vi.fn();
    const { result } = renderHook(
      () =>
        useTaskPhotoUrl(TASK, {
          id: "p1",
          url: "https://read",
          url_expires_at: new Date(Date.now() + 59 * MIN).toISOString(),
        }),
      { wrapper: createWrapper({ GET }, queryClient) },
    );
    expect(result.current.data).toBe("https://read");
    await waitFor(() =>
      expect(queryClient.getQueryData(KEY)).toBe("https://read"),
    );
    expect(GET).not.toHaveBeenCalled();
  });

  it("keeps a fresh cached link over a newer read's, so the image src holds", async () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(KEY, "https://first", {
      updatedAt: Date.now() - 5 * MIN,
    });
    const GET = vi.fn();
    const { result } = renderHook(
      () =>
        useTaskPhotoUrl(TASK, {
          id: "p1",
          url: "https://second",
          url_expires_at: new Date(Date.now() + 60 * MIN).toISOString(),
        }),
      { wrapper: createWrapper({ GET }, queryClient) },
    );
    expect(result.current.data).toBe("https://first");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(GET).not.toHaveBeenCalled();
  });

  it("asks the per-photo route when the read carried no link", async () => {
    const queryClient = createTestQueryClient();
    const GET = vi.fn().mockResolvedValue({
      data: { url: "https://one" },
      error: null,
    });
    const { result } = renderHook(
      () =>
        useTaskPhotoUrl(TASK, { id: "p1", url: null, url_expires_at: null }),
      { wrapper: createWrapper({ GET }, queryClient) },
    );
    await waitFor(() => expect(result.current.data).toBe("https://one"));
    expect(GET).toHaveBeenCalledWith(
      "/v1/tasks/{id}/photos/{photoId}/url",
      expect.objectContaining({
        params: { path: { id: TASK, photoId: "p1" } },
      }),
    );
  });
});
