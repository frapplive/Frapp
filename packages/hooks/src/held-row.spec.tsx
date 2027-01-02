/** @vitest-environment jsdom */
/**
 * A page opens from the row that was pressed (#7607): the list's row stands
 * in while the page's own read is out, for the pages that ask for it only,
 * and is never left in place of a read that answered or failed.
 */
import type { QueryClient } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { overHeldRow } from "./held-row";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import { eventsQueryKey, useEvent } from "./use-events";
import { taskKeys, useTask } from "./use-tasks";

const CHAPTER = "chapter-1";

const CASES = [
  {
    name: "useEvent",
    use: useEvent,
    listKey: eventsQueryKey(CHAPTER) as readonly unknown[],
  },
  {
    name: "useTask",
    use: useTask,
    listKey: taskKeys.lists(CHAPTER) as readonly unknown[],
  },
];

function wrapperFor(client: unknown, queryClient: QueryClient) {
  return createHookWrapper({
    client,
    queryClient,
    chapterId: CHAPTER,
    displayName: "HeldRowWrapper",
  });
}

describe.each(CASES)("$name from its list", ({ use, listKey }) => {
  const listed = { id: "one", title: "As listed" };
  const seeded = () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(listKey, [{ id: "other" }, listed]);
    return queryClient;
  };

  it("draws the listed row at once, then the page's own answer", async () => {
    let answer: (value: unknown) => void = () => {};
    const GET = vi.fn(() => new Promise((resolve) => (answer = resolve)));
    const { result } = renderHook(() => use("one", { fromList: true }), {
      wrapper: wrapperFor({ GET }, seeded()),
    });
    expect(result.current.data).toEqual(listed);
    expect(result.current.isPlaceholderData).toBe(true);
    await waitFor(() => expect(GET).toHaveBeenCalled());
    answer({ data: { id: "one", title: "As read" } });
    await waitFor(() =>
      expect(result.current.data).toEqual({ id: "one", title: "As read" }),
    );
    expect(result.current.isPlaceholderData).toBe(false);
  });

  it("lets go of the row when the read fails", async () => {
    const GET = vi.fn(async () => ({ error: { statusCode: 404 } }));
    const { result } = renderHook(() => use("one", { fromList: true }), {
      wrapper: wrapperFor({ GET }, seeded()),
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it("gives a form nothing until the read answers", () => {
    const GET = vi.fn(() => new Promise(() => {}));
    const { result } = renderHook(() => use("one"), {
      wrapper: wrapperFor({ GET }, seeded()),
    });
    expect(result.current.data).toBeUndefined();
  });

  it("waits as before for one the list doesn't hold", () => {
    const GET = vi.fn(() => new Promise(() => {}));
    const { result } = renderHook(() => use("new", { fromList: true }), {
      wrapper: wrapperFor({ GET }, seeded()),
    });
    expect(result.current.data).toBeUndefined();
  });
});

describe("overHeldRow", () => {
  const row = { id: "one" };
  const read = (over: object) => ({
    data: undefined as unknown,
    error: null as unknown,
    isError: false,
    isFetching: false,
    isPlaceholderData: false,
    refetch: vi.fn(),
    ...over,
  });
  const failure = (statusCode?: number) =>
    read({ isError: true, error: { statusCode } });

  it("is not answered while the row stands in", () => {
    const { answered } = overHeldRow(
      read({ data: row, isPlaceholderData: true }),
      () => row,
    );
    expect(answered).toBe(false);
    expect(overHeldRow(read({ data: row }), () => row).answered).toBe(true);
  });

  it("keeps the row over a failed read, with the way to ask again", () => {
    const failed = failure(500);
    const kept = overHeldRow(failed, () => row);
    expect(kept.data).toBe(row);
    expect(kept.answered).toBe(false);
    kept.failed!.retry();
    expect(failed.refetch).toHaveBeenCalled();
    // No answer at all: the network went.
    expect(overHeldRow(failure(), () => row).data).toBe(row);
  });

  it.each([400, 403, 404])("drops it when the server says %i", (status) => {
    expect(overHeldRow(failure(status), () => row)).toEqual({
      data: undefined,
      answered: false,
      failed: null,
    });
    // And what was read before it went, which a failure alone keeps.
    const readBefore = { ...failure(status), data: row };
    expect(overHeldRow(readBefore, () => row).data).toBeUndefined();
  });

  it("keeps what was read when reading it again fails", () => {
    const again = { ...failure(500), data: row };
    expect(overHeldRow(again, null).data).toBe(row);
  });
});
