/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ASK_THREADS_COPY, ASK_THREADS_SEARCH_FROM } from "@repo/validation";
import type { AskThreadRow } from "./ask-thread-store";
import { askThreadName, useAllAskThreads } from "./use-all-ask-threads";

/**
 * All threads, shared by web's pane and the phone's screen, whose own specs
 * draw it. These hold what stands in the list's place, and what Rename and
 * Delete save, close and say.
 */
const list = vi.hoisted(() => ({ answer: {} as Record<string, unknown> }));
const api = vi.hoisted(() => ({
  rename: vi.fn<(input: { id: string; title: string }) => Promise<unknown>>(),
  remove: vi.fn(),
}));
vi.mock("./ask-threads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ask-threads")>()),
  useAskThreadRows: () => list.answer,
}));
vi.mock("./use-ask-history", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-ask-history")>()),
  useRenameAskConversation: () => ({
    mutateAsync: api.rename,
    isPending: false,
  }),
  useDeleteAskConversation: () => ({ mutate: api.remove, isPending: false }),
}));

const thread = (
  id: string,
  over: Partial<AskThreadRow> = {},
): AskThreadRow => ({
  key: `key-${id}`,
  conversationId: id,
  title: `thread ${id}`,
  updatedAt: "2026-12-28T15:00:00Z",
  questions: 1,
  made: [],
  ...over,
});
const refetch = vi.fn();
const reads = (over: Record<string, unknown> = {}) => ({
  rows: [],
  isPending: false,
  isError: false,
  error: null,
  isFetching: false,
  refetch,
  reads: "in",
  ...over,
});
const neverRead = (over: Record<string, unknown> = {}) =>
  reads({ isError: true, error: new Error("down"), reads: "missing", ...over });

const errorToast = vi.fn(() => 1);
const onDeleted = vi.fn();
const draw = () =>
  renderHook(() => useAllAskThreads({ enabled: true, errorToast, onDeleted }))
    .result;

const OFFLINE = new TypeError("Failed to fetch");

describe("useAllAskThreads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    list.answer = reads();
    api.rename.mockResolvedValue(undefined);
  });

  it("holds the list's place while it loads, and says when there is nothing", () => {
    list.answer = reads({ isPending: true, reads: "coming" });
    expect(draw().current.shows).toBe("loading");
    list.answer = reads();
    expect(draw().current).toMatchObject({ shows: "empty", failed: null });
  });

  it("draws the threads the device holds while the rest load", () => {
    const rows = [thread("a", { conversationId: null })];
    list.answer = reads({ rows, isPending: true, reads: "coming" });
    const { shows, days } = draw().current;
    expect(shows).toBe("threads");
    expect(days.flatMap((day) => day.rows)).toEqual(rows);
  });

  it("says a list that was never read, alone or over the held threads", () => {
    list.answer = neverRead();
    const alone = draw().current;
    expect(alone.shows).toBeNull();
    expect(alone.failed).toMatchObject({ title: ASK_THREADS_COPY.loadFailed });
    alone.failed!.onRetry();
    expect(refetch).toHaveBeenCalled();
    list.answer = neverRead({ rows: [thread("a")] });
    expect(draw().current).toMatchObject({
      shows: "threads",
      failed: { title: ASK_THREADS_COPY.loadFailed },
    });
  });

  it("leaves a list already read as it is when reading it again fails", () => {
    list.answer = reads({ rows: [thread("a")], isError: true });
    expect(draw().current).toMatchObject({ shows: "threads", failed: null });
  });

  it("searches only past the count that needs it", () => {
    const rows = (count: number) =>
      Array.from({ length: count }, (_, n) => thread(`${n}`));
    list.answer = reads({ rows: rows(ASK_THREADS_SEARCH_FROM) });
    expect(draw().current.search).toBeNull();

    list.answer = reads({ rows: rows(ASK_THREADS_SEARCH_FROM + 1) });
    const all = draw();
    act(() => all.current.search!.onChange("thread 12"));
    expect(all.current.days[0]!.rows.map(({ key }) => key)).toEqual(["key-12"]);
    expect(all.current.nothingFound).toBeNull();
    act(() => all.current.search!.onChange("zebra"));
    expect(all.current.nothingFound!.query).toBe("zebra");
    act(() => all.current.nothingFound!.onClear());
    expect(all.current.days[0]!.rows).toHaveLength(16);
  });

  it("offers Rename then Delete, and neither before the server keeps it", () => {
    const all = draw();
    const row = thread("a");
    const menu = all.current.menuFor(row);
    expect(menu.map(({ label }) => label)).toEqual([
      ASK_THREADS_COPY.rename,
      ASK_THREADS_COPY.delete,
    ]);
    act(() => menu[0]!.onSelect());
    expect(all.current.rename.row).toBe(row);
    act(() => menu[1]!.onSelect());
    expect(all.current.remove.row).toBe(row);
    expect(all.current.menuFor(thread("b", { conversationId: null }))).toEqual(
      [],
    );
  });

  it("keeps a name on one line", () => {
    expect(askThreadName("  Rush \n week  ")).toBe("Rush week");
  });

  it("saves a new name, and is done at once with the one it has", async () => {
    const { rename } = draw().current;
    const done = vi.fn();
    await act(async () => rename.save(thread("a"), "  Rush  week ", done));
    expect(api.rename).toHaveBeenCalledWith({ id: "a", title: "Rush week" });
    expect(done).toHaveBeenCalledTimes(1);
    api.rename.mockClear();
    await act(async () => rename.save(thread("a"), "thread a ", done));
    expect(done).toHaveBeenCalledTimes(2);
    await act(async () => rename.save(thread("a"), "  ", done));
    expect(done).toHaveBeenCalledTimes(2);
    expect(api.rename).not.toHaveBeenCalled();
  });

  it("says why a name wasn't saved, for each of two at once, without its words", async () => {
    api.rename.mockRejectedValue(OFFLINE);
    const { rename } = draw().current;
    const done = vi.fn();
    await act(async () => {
      rename.save(thread("a"), "secret rush list", done);
      rename.save(thread("b"), "formal dates", done);
    });
    expect(done).not.toHaveBeenCalled();
    expect(errorToast).toHaveBeenCalledTimes(2);
    expect(errorToast).toHaveBeenCalledWith({
      line: `${ASK_THREADS_COPY.renameFailed} No connection.`,
      track: "ask-threads: rename failed",
    });
  });

  it("closes once a thread is deleted, and says which went", () => {
    const all = draw();
    act(() => all.current.menuFor(thread("a"))[1]!.onSelect());
    act(() => all.current.remove.confirm());
    expect(api.remove.mock.calls[0]![0]).toBe("a");
    expect(all.current.remove.row).not.toBeNull();
    act(() => api.remove.mock.calls[0]![1].onSuccess());
    expect(all.current.remove.row).toBeNull();
    expect(onDeleted).toHaveBeenCalledWith("key-a");
  });

  it("still asks when a thread couldn't be deleted, and says why", () => {
    const all = draw();
    act(() => all.current.menuFor(thread("a"))[1]!.onSelect());
    act(() => all.current.remove.confirm());
    act(() => api.remove.mock.calls[0]![1].onError(OFFLINE));
    expect(all.current.remove.row).not.toBeNull();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(errorToast).toHaveBeenCalledWith({
      line: `${ASK_THREADS_COPY.deleteFailed} No connection.`,
      track: "ask-threads: delete failed",
    });
  });
});
