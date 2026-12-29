import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSearchHeld } from "./search-pace";
import { isSearchRunnable, useSearch } from "./use-search";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const { captureUiEvent } = vi.hoisted(() => ({ captureUiEvent: vi.fn() }));
vi.mock("@repo/observability/identified-posthog", () => ({ captureUiEvent }));

const SEARCH_ENDPOINT = "/v1/search";

/** A minimal `Response`-shaped stand-in — only `.headers.get` is used by the hook. */
function mockResponse(headers: Record<string, string> = {}) {
  return {
    headers: {
      get: (name: string) => headers[name.toLowerCase()] ?? null,
    },
  };
}

const createWrapper = (
  queryClient: QueryClient,
  mockClient: unknown,
  chapterId: string | null = "chapter-a",
) =>
  createHookWrapper({
    queryClient,
    client: mockClient,
    chapterId,
    displayName: "UseSearchTestWrapper",
  });

describe("useSearch", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    captureUiEvent.mockClear();
  });

  it("returns search payload when the API request succeeds", async () => {
    const payload = { members: [{ id: "m1" }] };
    const mockClient = {
      GET: vi.fn().mockResolvedValue({
        data: payload,
        error: undefined,
        response: mockResponse(),
      }),
    };

    const { result } = renderHook(() => useSearch("alice"), {
      wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mockClient.GET).toHaveBeenCalledWith(SEARCH_ENDPOINT, {
      signal: expect.any(AbortSignal),
      params: { query: { q: "alice" } },
    });
    expect(result.current.data).toEqual({
      payload,
      timedOut: false,
      timedOutSources: [],
    });
  });

  it("puts messages between chapters among the chapter's by time, each with its sender's name", async () => {
    const hit = (id: string, created_at: string, over: object = {}) => ({
      id,
      created_at,
      author_name: null,
      ...over,
    });
    const client = {
      GET: vi.fn().mockResolvedValue({
        data: {
          members: [],
          messages: [
            hit("new", "2026-12-20T00:00:00.000Z"),
            hit("old", "2026-12-01T00:00:00.000Z"),
          ],
          between_messages: [
            hit("shared", "2026-12-10T00:00:00.000Z", {
              sender_name: "Kai Brooks",
            }),
          ],
        },
        error: undefined,
        response: mockResponse(),
      }),
    };
    const { result } = renderHook(() => useSearch("dues"), {
      wrapper: createWrapper(queryClient, client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const { messages } = result.current.data?.payload as {
      messages: { id: string; author_name: string | null }[];
    };
    expect(messages.map((each) => [each.id, each.author_name])).toEqual([
      ["new", null],
      ["shared", "Kai Brooks"],
      ["old", null],
    ]);
  });

  it("fails while offline rather than waiting unsaid, and asks again once back", async () => {
    const mockClient = {
      GET: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    };
    onlineManager.setOnline(false);
    try {
      const { result } = renderHook(() => useSearch("alice"), {
        wrapper: createWrapper(queryClient, mockClient),
      });
      await waitFor(() => expect(result.current.isError).toBe(true));
      mockClient.GET.mockResolvedValue({ data: {}, response: mockResponse() });
      act(() => onlineManager.setOnline(true));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("asks again by itself once the API's limit lets go, and is no failure meanwhile", async () => {
    vi.useFakeTimers();
    try {
      const mockClient = {
        GET: vi
          .fn()
          .mockResolvedValueOnce({
            error: { statusCode: 429, message: "Too many requests" },
            response: mockResponse({ "retry-after": "40" }),
          })
          .mockResolvedValue({ data: {}, response: mockResponse() }),
      };
      const { result, rerender } = renderHook(
        ({ words }) => ({ search: useSearch(words), held: useSearchHeld() }),
        {
          wrapper: createWrapper(queryClient, mockClient),
          initialProps: { words: "ali" },
        },
      );
      const after = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
      await after(0);
      expect(mockClient.GET).toHaveBeenCalledTimes(1);
      expect(result.current.held).toBe(true);
      expect(result.current.search.isError).toBe(false);
      // What is typed meanwhile waits too, and is what goes.
      rerender({ words: "alice" });
      await after(39_000);
      expect(mockClient.GET).toHaveBeenCalledTimes(1);
      expect(result.current.search.isFetching).toBe(true);
      await after(1_000);
      expect(mockClient.GET).toHaveBeenCalledTimes(2);
      expect(mockClient.GET.mock.lastCall?.[1].params.query.q).toBe("alice");
      await after(1);
      expect(result.current.held).toBe(false);
      expect(result.current.search.isSuccess).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not reuse cached results from a different chapter for the same query", async () => {
    const chapterAData = { members: [{ id: "from-a" }] };
    const chapterBData = { members: [{ id: "from-b" }] };

    // Seeded under the key a chapter-BLIND implementation would build, not the
    // one the correct implementation builds. That is the whole trick, and it is
    // easy to get backwards: seeding the correct key proves nothing, because a
    // key missing `chapterId` simply would not collide with it and the test
    // passes either way. Seeding the broken shape means that if `chapterId` is
    // ever dropped, the hook collides with this entry and serves chapter A's
    // results to a member of chapter B — and this test fails, which is the
    // regression it exists to catch.
    queryClient.setQueryData(["search", "shared", null], {
      payload: chapterAData,
      timedOut: false,
      timedOutSources: [],
    });

    const mockClient = {
      GET: vi.fn().mockResolvedValue({
        data: chapterBData,
        error: undefined,
        response: mockResponse(),
      }),
    };

    const { result } = renderHook(() => useSearch("shared"), {
      wrapper: createWrapper(queryClient, mockClient, "chapter-b"),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data?.payload).toEqual(chapterBData);
    expect(result.current.data?.payload).not.toEqual(chapterAData);
    expect(mockClient.GET).toHaveBeenCalledTimes(1);
  });

  it("sends channelId as a request param for a single-channel search", async () => {
    const mockClient = {
      GET: vi.fn().mockResolvedValue({
        data: { messages: [] },
        error: undefined,
        response: mockResponse(),
      }),
    };

    const { result } = renderHook(
      () => useSearch("dues", { channelId: "chan-1" }),
      {
        wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
      },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // It has to reach the request. The per-source cap is applied by the
    // database across every accessible channel, so a client-side narrowing of
    // the response would return nothing whenever a channel's matches rank
    // below that cut — and could not tell that apart from no matches at all.
    expect(mockClient.GET).toHaveBeenCalledWith("/v1/search", {
      signal: expect.any(AbortSignal),
      params: { query: { q: "dues", channelId: "chan-1" } },
    });
  });

  it("omits channelId entirely for a chapter-wide search", async () => {
    const mockClient = {
      GET: vi.fn().mockResolvedValue({
        data: { messages: [] },
        error: undefined,
        response: mockResponse(),
      }),
    };

    const { result } = renderHook(() => useSearch("dues"), {
      wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    // Not `channelId: undefined` — the param must be absent, so the server
    // takes the chapter-wide branch rather than narrowing to nothing.
    expect(mockClient.GET).toHaveBeenCalledWith("/v1/search", {
      signal: expect.any(AbortSignal),
      params: { query: { q: "dues" } },
    });
  });

  it("does not reuse one scope's cached results for the other", async () => {
    const channelData = { messages: [{ id: "from-channel" }] };
    const chapterData = { messages: [{ id: "from-chapter" }] };

    // Seeded under the key a scope-BLIND implementation would build (no
    // `channelId` element), for the same reason as the chapter case above: a
    // seed carrying the element under test can never collide with a key that
    // has dropped it. With this seed, dropping `channelId` makes the
    // chapter-wide render collide with the single-channel entry — which is
    // exactly the bug that would make the scope tabs look like the
    // client-side filter this feature must never be.
    queryClient.setQueryData(["search", "chapter-a", "dues"], {
      payload: channelData,
      timedOut: false,
      timedOutSources: [],
    });

    const mockClient = {
      GET: vi.fn().mockResolvedValue({
        data: chapterData,
        error: undefined,
        response: mockResponse(),
      }),
    };

    const { result } = renderHook(() => useSearch("dues"), {
      wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data?.payload).toEqual(chapterData);
    expect(result.current.data?.payload).not.toEqual(channelData);
  });

  it("is disabled when the active chapter is not set", () => {
    const mockClient = { GET: vi.fn() };

    const { result } = renderHook(() => useSearch("term"), {
      wrapper: createWrapper(queryClient, mockClient, null),
    });

    expect(mockClient.GET).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("is disabled when the query is empty", () => {
    const mockClient = { GET: vi.fn() };

    const { result } = renderHook(() => useSearch(""), {
      wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
    });

    expect(mockClient.GET).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("is disabled for queries shorter than 3 characters", () => {
    const mockClient = { GET: vi.fn() };

    const { result } = renderHook(() => useSearch("ab"), {
      wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
    });

    expect(mockClient.GET).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe("idle");
  });

  // #604: spec/behavior/search.md — clients must distinguish "we found
  // nothing" from "we stopped looking here" via the timeout headers.
  describe("timeout headers", () => {
    it("surfaces a full timeout with no timed-out sources listed", async () => {
      const mockClient = {
        GET: vi.fn().mockResolvedValue({
          data: { members: [] },
          error: undefined,
          response: mockResponse({ "x-search-timeout": "1" }),
        }),
      };

      const { result } = renderHook(() => useSearch("alice"), {
        wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
      });

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(result.current.data).toEqual({
        payload: { members: [] },
        timedOut: true,
        timedOutSources: [],
      });
    });

    it("parses timed-out sources when results are otherwise present (per-source budget)", async () => {
      const payload = { members: [{ id: "m1" }], messages: [] };
      const mockClient = {
        GET: vi.fn().mockResolvedValue({
          data: payload,
          error: undefined,
          response: mockResponse({
            "x-search-timeout": "1",
            "x-search-timeout-sources": "messages",
          }),
        }),
      };

      const { result } = renderHook(() => useSearch("alice"), {
        wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
      });

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(result.current.data).toEqual({
        payload,
        timedOut: true,
        timedOutSources: ["messages"],
      });
    });

    it("parses multiple comma-separated timed-out sources", async () => {
      const mockClient = {
        GET: vi.fn().mockResolvedValue({
          data: {},
          error: undefined,
          response: mockResponse({
            "x-search-timeout": "1",
            "x-search-timeout-sources": "messages, events",
          }),
        }),
      };

      const { result } = renderHook(() => useSearch("alice"), {
        wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
      });

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(result.current.data?.timedOutSources).toEqual([
        "messages",
        "events",
      ]);
      // Recorded with what ran out of time, never what was searched (#8591).
      expect(captureUiEvent.mock.calls).toEqual([
        ["search-cut-short", { sources: "messages,events" }],
      ]);
    });

    it("ignores an unrecognized source name rather than surfacing it", async () => {
      const mockClient = {
        GET: vi.fn().mockResolvedValue({
          data: {},
          error: undefined,
          response: mockResponse({
            "x-search-timeout": "1",
            "x-search-timeout-sources": "messages,something-new",
          }),
        }),
      };

      const { result } = renderHook(() => useSearch("alice"), {
        wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
      });

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(result.current.data?.timedOutSources).toEqual(["messages"]);
    });
  });

  describe("message filters (#3958)", () => {
    it("sends each filter as a request param, has comma-joined", async () => {
      const mockClient = {
        GET: vi.fn().mockResolvedValue({
          data: { messages: [] },
          error: undefined,
          response: mockResponse(),
        }),
      };
      const filters = {
        channelId: "chan-1",
        fromUserId: "user-1",
        after: "2026-11-01T05:00:00.000Z",
        before: "2026-11-08T05:00:00.000Z",
        has: ["link", "file"] as const,
      };

      const { result } = renderHook(() => useSearch("", filters), {
        wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
      });

      // Empty text beside a filter is a search: "everything Ryan posted this
      // week".
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(mockClient.GET).toHaveBeenCalledWith("/v1/search", {
        signal: expect.any(AbortSignal),
        params: {
          query: {
            q: "",
            channelId: "chan-1",
            fromUserId: "user-1",
            after: "2026-11-01T05:00:00.000Z",
            before: "2026-11-08T05:00:00.000Z",
            has: "file,link",
          },
        },
      });
    });

    it("does not serve one sender's cached hits for another", async () => {
      const mockClient = {
        GET: vi
          .fn()
          .mockResolvedValueOnce({
            data: { messages: [{ id: "from-ada" }] },
            error: undefined,
            response: mockResponse(),
          })
          .mockResolvedValueOnce({
            data: { messages: [{ id: "from-grace" }] },
            error: undefined,
            response: mockResponse(),
          }),
      };

      const { result, rerender } = renderHook(
        ({ fromUserId }) => useSearch("dues", { fromUserId }),
        {
          wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
          initialProps: { fromUserId: "ada" },
        },
      );
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      rerender({ fromUserId: "grace" });

      await waitFor(() =>
        expect(result.current.data?.payload).toEqual({
          messages: [{ id: "from-grace" }],
        }),
      );
      expect(mockClient.GET).toHaveBeenCalledTimes(2);
    });

    it.each([
      [
        "after",
        { after: "2026-11-01T05:00:00.000Z" },
        { after: "2026-11-09T05:00:00.000Z" },
      ],
      [
        "before",
        { before: "2026-11-01T05:00:00.000Z" },
        { before: "2026-11-09T05:00:00.000Z" },
      ],
      ["has", { has: ["link"] as const }, { has: ["poll"] as const }],
    ])(
      "refetches when %s changes, rather than keeping the old hits",
      async (_name, first, second) => {
        // Each filter is part of the query key. Drop one from the key and the
        // panel shows the previous filter's hits under the new chip.
        const mockClient = {
          GET: vi
            .fn()
            .mockResolvedValueOnce({
              data: { messages: [{ id: "first" }] },
              error: undefined,
              response: mockResponse(),
            })
            .mockResolvedValueOnce({
              data: { messages: [{ id: "second" }] },
              error: undefined,
              response: mockResponse(),
            }),
        };

        const { result, rerender } = renderHook(
          ({ filters }) => useSearch("", filters),
          {
            wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
            initialProps: { filters: first as Parameters<typeof useSearch>[1] },
          },
        );
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        rerender({ filters: second as Parameters<typeof useSearch>[1] });

        await waitFor(() =>
          expect(result.current.data?.payload).toEqual({
            messages: [{ id: "second" }],
          }),
        );
        expect(mockClient.GET).toHaveBeenCalledTimes(2);
      },
    );

    it("holds back what the API refuses", () => {
      const mockClient = { GET: vi.fn() };

      renderHook(() => useSearch("", { channelId: "chan-1" }), {
        wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
      });
      renderHook(() => useSearch("du", { fromUserId: "user-1" }), {
        wrapper: createWrapper(queryClient, mockClient, "chapter-a"),
      });

      expect(mockClient.GET).not.toHaveBeenCalled();
    });

    it("follows the API's rule for what is searchable", () => {
      expect(isSearchRunnable("dues")).toBe(true);
      expect(isSearchRunnable("")).toBe(false);
      expect(isSearchRunnable("", { channelId: "c" })).toBe(false);
      expect(isSearchRunnable("", { has: [] })).toBe(false);
      expect(isSearchRunnable("", { has: ["poll"] })).toBe(true);
      expect(isSearchRunnable("", { after: "2026-11-01T00:00:00Z" })).toBe(
        true,
      );
      expect(isSearchRunnable("du", { fromUserId: "u" })).toBe(false);
    });
  });
});
