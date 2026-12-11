/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ GET: vi.fn() }));
vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => client,
  useActiveChapterId: () => "chapter-1",
}));
vi.mock("./use-user", () => ({ useViewerUserId: () => "user-1" }));

import { useAskCards } from "./use-ask-cards";

type Reply = { data?: unknown; error?: unknown; response: unknown };

const ok = (data: unknown): Reply => ({
  data,
  response: { ok: true, status: 200 },
});
const listOf = (...ids: string[]) =>
  ok({ items: ids.map((id) => ({ id })), has_more: false });
const statesOf = (items: Record<string, string>) =>
  ok({
    items: Object.entries(items).map(([id, state]) => ({ id, state })),
  });
const broken: Reply = {
  error: { code: "x" },
  response: { ok: false, status: 500 },
};

/**
 * Answers the list and the states routes from two queues; the last answer
 * of each repeats.
 */
function serve(lists: (Reply | Promise<Reply>)[], states: Reply[] = []) {
  client.GET.mockImplementation((path: string) => {
    const queue = path === "/v1/ai/suggestions/states" ? states : lists;
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (!next) throw new Error(`no answer for ${path}`);
    return Promise.resolve(next);
  });
}

const calls = (path: string) =>
  client.GET.mock.calls.filter(([called]) => called === path);

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return { queryClient, wrapper: Wrapper };
}

beforeEach(() => client.GET.mockReset());

describe("useAskCards", () => {
  it("reads the asker's own waiting requests and keeps the ones the answer named", async () => {
    serve([listOf("s1", "s2", "other")]);
    const ids = ["s1", "s2"];
    const { result } = renderHook(() => useAskCards(ids), setup());
    expect(result.current.settled).toBe(false);
    await waitFor(() => expect(result.current.settled).toBe(true));
    expect(client.GET).toHaveBeenCalledWith("/v1/ai/suggestions", {
      signal: expect.any(AbortSignal),
      params: { query: { source_type: "request", source_id: "user-1" } },
    });
    expect([...result.current.byId.keys()]).toEqual(["s1", "s2"]);
    expect(client.GET).toHaveBeenCalledTimes(1);
  });

  it("folds a missing card only with what the server says became of it", async () => {
    serve([listOf("s1")], [statesOf({ s2: "dismissed" })]);
    const ids = ["s1", "s2"];
    const { result } = renderHook(() => useAskCards(ids), setup());
    await waitFor(() => expect(result.current.settled).toBe(true));
    expect(calls("/v1/ai/suggestions")).toHaveLength(2);
    expect(calls("/v1/ai/suggestions/states")[0]?.[1]).toMatchObject({
      params: { query: { ids: "s2" } },
    });
    expect(result.current.byId.has("s1")).toBe(true);
    expect(result.current.ends.get("s2")).toBe("dismissed");
  });

  it("calls a card gone only when the server no longer holds it for the asker", async () => {
    serve([listOf()], [statesOf({ s1: "expired" })]);
    const ids = ["s1", "s2"];
    const { result } = renderHook(() => useAskCards(ids), setup());
    await waitFor(() => expect(result.current.settled).toBe(true));
    expect(result.current.ends.get("s1")).toBe("expired");
    expect(result.current.ends.get("s2")).toBe("gone");
  });

  it("finds a card made after the list was first read", async () => {
    serve([listOf(), listOf("s9")]);
    const ids = ["s9"];
    const { result } = renderHook(() => useAskCards(ids), setup());
    await waitFor(() => expect(result.current.byId.has("s9")).toBe(true));
    expect(result.current.settled).toBe(true);
    expect(calls("/v1/ai/suggestions/states")).toHaveLength(0);
  });

  it("never folds a fresh answer's two cards when the read for them is cut short (#7740)", async () => {
    // The cached list was read before the answer made its cards. The read
    // for them is cut short (`cancelQueries`), which puts the old list back
    // and hands it to `refetch()` as if it had worked.
    let releaseSlow!: (reply: Reply) => void;
    const slow = new Promise<Reply>((resolve) => (releaseSlow = resolve));
    serve(
      [listOf(), slow, listOf()],
      [
        ok({
          items: [
            { id: "a", state: "pending", suggestion: { id: "a" } },
            { id: "b", state: "pending", suggestion: { id: "b" } },
          ],
        }),
      ],
    );
    const view = setup();
    const ids = ["a", "b"];
    const { result } = renderHook(() => useAskCards(ids), view);
    await waitFor(() => expect(calls("/v1/ai/suggestions")).toHaveLength(2));
    await act(async () => {
      await view.queryClient.cancelQueries({
        queryKey: ["ai", "suggestions", "chapter-1"],
      });
    });
    releaseSlow(listOf("a", "b"));
    await waitFor(() => expect(result.current.settled).toBe(true));
    expect([...result.current.byId.keys()].sort()).toEqual(["a", "b"]);
    expect(result.current.ends.size).toBe(0);
  });

  it("draws a card live from the server when the list lacks it but it still waits", async () => {
    serve(
      [listOf()],
      [
        ok({
          items: [{ id: "s1", state: "pending", suggestion: { id: "s1" } }],
        }),
      ],
    );
    const ids = ["s1"];
    const { result } = renderHook(() => useAskCards(ids), setup());
    await waitFor(() => expect(result.current.byId.has("s1")).toBe(true));
    expect(result.current.settled).toBe(true);
    expect(result.current.failed).toBe(false);
  });

  it("keeps a card the server says still waits unread, with a retry, never gone", async () => {
    serve([listOf()], [statesOf({ s1: "pending" })]);
    const ids = ["s1"];
    const { result } = renderHook(() => useAskCards(ids), setup());
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.settled).toBe(false);
    expect(result.current.ends.size).toBe(0);
    // It was read for once more before being called unread.
    expect(calls("/v1/ai/suggestions")).toHaveLength(3);

    serve([listOf("s1")], [statesOf({})]);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.byId.has("s1")).toBe(true));
    expect(result.current.failed).toBe(false);
  });

  it("asks for nothing when no card is waiting", () => {
    const none: string[] = [];
    const { result } = renderHook(() => useAskCards(none), setup());
    expect(client.GET).not.toHaveBeenCalled();
    expect(result.current.settled).toBe(false);
  });

  it("does not call a card gone when the list cannot be read", async () => {
    serve([broken]);
    const ids = ["s1"];
    const { result } = renderHook(() => useAskCards(ids), setup());
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.settled).toBe(false);
  });

  it("does not call a card gone when its state cannot be read", async () => {
    serve([listOf()], [broken]);
    const ids = ["s1"];
    const { result } = renderHook(() => useAskCards(ids), setup());
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.ends.size).toBe(0);
  });

  it("keeps a folded card folded through later reads", async () => {
    serve([listOf()], [statesOf({ s1: "accepted" })]);
    const view = setup();
    const ids = ["s1"];
    const { result, rerender } = renderHook(() => useAskCards(ids), view);
    await waitFor(() => expect(result.current.settled).toBe(true));
    let release!: (reply: Reply) => void;
    client.GET.mockReturnValue(
      new Promise<Reply>((resolve) => (release = resolve)),
    );
    void view.queryClient.invalidateQueries({ queryKey: ["ai"] });
    rerender();
    expect(result.current.settled).toBe(true);
    expect(result.current.ends.get("s1")).toBe("accepted");
    release(listOf());
  });
});
