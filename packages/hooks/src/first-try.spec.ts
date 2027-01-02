/** @vitest-environment jsdom */
import { useQuery } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  onFirstTry,
  readStatusOf,
  readsState,
  useReadStatus,
  useScreenRead,
} from "./first-try";

const out = {
  data: undefined,
  failureCount: 0,
  errorUpdateCount: 0,
  fetchStatus: "fetching",
} as const;
const answered = { ...out, data: [], fetchStatus: "idle" } as const;
const retrying = { ...out, failureCount: 1 } as const;
const offline = { ...out, fetchStatus: "paused" } as const;
const off = { ...out, fetchStatus: "idle" } as const;

describe("onFirstTry", () => {
  it("holds a place only while the first try is out", () => {
    expect(onFirstTry(out)).toBe(true);
    // Read again behind what it already answered.
    expect(onFirstTry({ ...answered, fetchStatus: "fetching" })).toBe(false);
    for (const read of [answered, retrying, offline, off])
      expect(onFirstTry(read)).toBe(false);
  });

  it("never holds again while a read that failed is tried again", async () => {
    const read = vi.fn().mockRejectedValue(new Error("down"));
    const held: boolean[] = [];
    const { result } = renderHook(
      () => {
        const query = useQuery({ queryKey: ["read"], queryFn: read });
        held.push(onFirstTry(query));
        return query;
      },
      { wrapper: createHookWrapper({ client: {} }) },
    );
    expect(held).toEqual([true]);
    await waitFor(() => expect(result.current.isError).toBe(true));
    held.length = 0;
    await act(() => result.current.refetch());
    expect(read).toHaveBeenCalledTimes(2);
    expect(held).not.toContain(true);
  });
});

describe("readStatusOf", () => {
  const at = (
    read: Partial<Parameters<typeof readStatusOf>[0]>,
    isOffline = false,
  ) =>
    readStatusOf(
      { known: false, failed: false, fetchStatus: "fetching", ...read },
      isOffline,
    );

  it("is offline only for a read the connection holds up", () => {
    expect(at({ known: true }, true)).toBe("ready");
    expect(at({})).toBe("loading");
    expect(at({}, true)).toBe("loading");
    expect(at({ fetchStatus: "paused" })).toBe("offline");
    expect(at({ failed: true })).toBe("error");
    expect(at({ failed: true }, true)).toBe("offline");
  });
});

describe("useReadStatus", () => {
  /** A read that failed for another screen, and is tried again for this one. */
  const openOnFailed = async (isOffline: boolean) => {
    const queryClient = createTestQueryClient();
    let answer!: (value: unknown) => void;
    const queryFn = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error("down"))
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await queryClient.prefetchQuery({ queryKey: ["page"], queryFn });
    const { result } = renderHook(
      () => {
        const query = useQuery({ queryKey: ["page"], queryFn });
        return useReadStatus(query, isOffline);
      },
      { wrapper: createHookWrapper({ client: {}, queryClient }) },
    );
    await waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
    return { result, answer };
  };

  it("has no card for a failure from before it opened", async () => {
    const { result, answer } = await openOnFailed(false);
    expect(result.current).toEqual({ status: "loading", failed: null });
    await act(async () => answer("read"));
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });

  it("is offline at once where that failure stands without a connection", async () => {
    const { result } = await openOnFailed(true);
    expect(result.current).toEqual({ status: "offline", failed: null });
  });
});

describe("useScreenRead", () => {
  const draw = (
    queryFn: () => Promise<unknown>,
    enabled = true,
    queryClient = createTestQueryClient(),
  ) =>
    renderHook(
      ({ enabled }) => {
        const query = useQuery({
          queryKey: ["screen"],
          queryFn,
          enabled,
          retry: false,
        });
        const words = {
          loadFailed: "Couldn't load it.",
          refreshFailed: "Couldn't refresh it.",
        };
        return { ...useScreenRead(query, words), query };
      },
      {
        initialProps: { enabled },
        wrapper: createHookWrapper({ client: {}, queryClient }),
      },
    );

  it("draws the shape of what is coming, then what came", async () => {
    const { result } = draw(async () => ["a"]);
    expect(result.current.shows).toBe("loading");
    await waitFor(() => expect(result.current.shows).toBe("read"));
    expect(result.current.failed).toBeNull();
  });

  it("draws nothing for a read this member doesn't get", () => {
    const { result } = draw(async () => ["a"], false);
    expect(result.current.shows).toBeNull();
    expect(result.current.failed).toBeNull();
  });

  it("draws nothing once this member's role no longer reads it", async () => {
    const { result, rerender } = draw(async () => ["a"]);
    await waitFor(() => expect(result.current.shows).toBe("read"));
    rerender({ enabled: false });
    expect(result.current.query.data).toEqual(["a"]);
    expect(result.current.shows).toBeNull();
  });

  it("draws the shape when it opens on a failed read being tried again", async () => {
    const queryClient = createTestQueryClient();
    const read = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error("down"))
      .mockReturnValueOnce(new Promise(() => undefined));
    const first = draw(read, true, queryClient);
    await waitFor(() => expect(first.result.current.failed).not.toBeNull());
    first.unmount();
    const { result } = draw(read, true, queryClient);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(result.current.shows).toBe("loading");
    expect(result.current.failed).toBeNull();
  });

  it("keeps the card, its Try again busy, until the next try answers", async () => {
    let answer!: (value: unknown) => void;
    const read = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error("down"))
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const { result } = draw(read);
    await waitFor(() => expect(result.current.failed).not.toBeNull());
    expect(result.current.shows).toBeNull();
    expect(result.current.failed).toMatchObject({
      title: "Couldn't load it.",
      error: new Error("down"),
      retrying: false,
    });

    act(() => result.current.failed!.onRetry());
    await waitFor(() => expect(result.current.failed?.retrying).toBe(true));
    expect(result.current.shows).toBeNull();
    expect(result.current.failed?.error).toEqual(new Error("down"));

    await act(async () => answer(["a"]));
    await waitFor(() => expect(result.current.shows).toBe("read"));
    expect(result.current.failed).toBeNull();
  });

  it("keeps what was read under the card when reading it again fails", async () => {
    const read = vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValueOnce(["a"])
      .mockRejectedValueOnce(new Error("down"));
    const { result } = draw(read);
    await waitFor(() => expect(result.current.shows).toBe("read"));
    await act(() => result.current.query.refetch());
    await waitFor(() => expect(result.current.failed).not.toBeNull());
    expect(result.current.shows).toBe("read");
    expect(result.current.failed?.title).toBe("Couldn't refresh it.");
  });
});

describe("readsState", () => {
  it("is coming until every first try is back, then in or missing", () => {
    expect(readsState([answered, out])).toBe("coming");
    expect(readsState([answered, answered])).toBe("in");
    // A failed or unread part never holds the ones that came.
    expect(readsState([answered, retrying])).toBe("missing");
    expect(readsState([answered, offline])).toBe("missing");
  });
});
