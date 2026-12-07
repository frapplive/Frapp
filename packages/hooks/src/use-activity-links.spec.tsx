import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { QueryClient } from "@tanstack/react-query";
import type { Activity } from "./activity-rows";
import { activityKeys } from "./use-activity";
import {
  channelLinkKeys,
  useChannelLinks,
  useClearActivityLinkState,
  useRemoveActivityLink,
  useSetActivityLinkState,
} from "./use-activity-links";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const KEY = activityKeys.chapter("chapter-1");

const link = (id: string) => ({
  id,
  url: `https://forms.gle/${id}`,
  host: "forms.gle",
  title: null,
  message_id: `m-${id}`,
  thread_root_id: null,
  channel_id: "c1",
  channel_name: "rush",
  channel_type: "PUBLIC",
  posted_by: "olive",
  posted_by_name: "Olive",
  posted_at: "2026-11-10T15:00:00.000Z",
});

const read = (ids: string[]) =>
  ({
    needs_you: {
      tasks: [],
      task_confirmations: [],
      hours_approvals: [],
      polls: [],
    },
    coming_up: [],
    links: ids.map(link),
    made_by_you: { polls: [], tasks: [], events: [] },
    needs_you_count: 0,
    unavailable: [],
  }) as unknown as Activity;

const linkIds = (client: QueryClient) =>
  client.getQueryData<Activity>(KEY)?.links.map((row) => row.id);

/** A write the test answers by hand, one per call, in any order. */
function deferredWrites() {
  const pending: { resolve: () => void; reject: (e: unknown) => void }[] = [];
  const call = vi.fn(
    () =>
      new Promise<{ error?: unknown }>((resolve) =>
        pending.push({
          resolve: () => resolve({}),
          reject: (error) => resolve({ error }),
        }),
      ),
  );
  return { call, pending };
}

function setup(write: ReturnType<typeof vi.fn>) {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(KEY, read(["a", "b", "c"]));
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const client = { PUT: write, DELETE: write };
  const wrapper = createHookWrapper({
    client,
    queryClient,
    chapterId: "chapter-1",
  });
  return { queryClient, invalidate, wrapper };
}

describe("link writes (#3897)", () => {
  it("takes the row off at once and re-reads Activity when the write lands", async () => {
    const { call, pending } = deferredWrites();
    const { queryClient, invalidate, wrapper } = setup(call);
    const { result } = renderHook(() => useSetActivityLinkState("done"), {
      wrapper,
    });

    let done!: Promise<unknown>;
    act(() => {
      done = result.current.mutateAsync("b");
    });
    await waitFor(() => expect(linkIds(queryClient)).toEqual(["a", "c"]));
    expect(call).toHaveBeenCalledWith("/v1/activity/links/{id}/state", {
      params: { path: { id: "b" } },
      body: { state: "done" },
    });
    expect(invalidate).not.toHaveBeenCalled();

    await act(async () => {
      pending[0]!.resolve();
      await done;
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY, exact: true });
  });

  it("puts the row back where it was when the write fails", async () => {
    const { call, pending } = deferredWrites();
    const { queryClient, wrapper } = setup(call);
    const { result } = renderHook(() => useSetActivityLinkState("hidden"), {
      wrapper,
    });

    let hidden!: Promise<unknown>;
    act(() => {
      hidden = result.current.mutateAsync("b");
    });
    await waitFor(() => expect(linkIds(queryClient)).toEqual(["a", "c"]));
    await act(async () => {
      pending[0]!.reject(new Error("nope"));
      await hidden.catch(() => {});
    });
    expect(linkIds(queryClient)).toEqual(["a", "b", "c"]);
  });

  it("answers each of two quick writes, and re-reads only after the last", async () => {
    const { call, pending } = deferredWrites();
    const { invalidate, wrapper } = setup(call);
    const { result } = renderHook(() => useSetActivityLinkState("done"), {
      wrapper,
    });

    const answered: string[] = [];
    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => {
      first = result.current.mutateAsync("a").then(() => answered.push("a"));
    });
    await waitFor(() => expect(call).toHaveBeenCalledTimes(1));
    act(() => {
      second = result.current.mutateAsync("b").then(() => answered.push("b"));
    });
    await waitFor(() => expect(call).toHaveBeenCalledTimes(2));

    // The second lands first: a re-read now would bring "a" back.
    await act(async () => {
      pending[1]!.resolve();
      await second;
    });
    expect(invalidate).not.toHaveBeenCalled();

    await act(async () => {
      pending[0]!.resolve();
      await first;
    });
    expect(answered).toEqual(["b", "a"]);
    // Once each: Activity's read and the channels' Links lists (#5809).
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(2));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY, exact: true });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: channelLinkKeys.chapter("chapter-1"),
    });
  });

  it("waits for the re-read to bring an undone link back, rather than guessing its fields", async () => {
    const { call, pending } = deferredWrites();
    const { queryClient, invalidate, wrapper } = setup(call);
    queryClient.setQueryData(KEY, read(["a"]));
    const { result } = renderHook(() => useClearActivityLinkState(), {
      wrapper,
    });

    let cleared!: Promise<unknown>;
    act(() => {
      cleared = result.current.mutateAsync("b");
    });
    await waitFor(() => expect(call).toHaveBeenCalledTimes(1));
    expect(linkIds(queryClient)).toEqual(["a"]);
    await act(async () => {
      pending[0]!.resolve();
      await cleared;
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY, exact: true });
  });
});

describe("a channel's Links (#5809)", () => {
  const CHANNEL_KEY = channelLinkKeys.list("chapter-1", "c1");
  const channelRows = (client: QueryClient) =>
    client
      .getQueryData<{ id: string; state: string | null }[]>(CHANNEL_KEY)
      ?.map((row) => `${row.id}:${row.state ?? "-"}`);

  it("reads the channel's own list, only once enabled with a channel", async () => {
    const get = vi.fn(async () => ({ data: [{ ...link("a"), state: null }] }));
    const queryClient = createTestQueryClient();
    const wrapper = createHookWrapper({
      client: { GET: get },
      queryClient,
      chapterId: "chapter-1",
    });

    renderHook(() => useChannelLinks("c1", { enabled: false }), { wrapper });
    renderHook(() => useChannelLinks(null), { wrapper });
    expect(get).not.toHaveBeenCalled();

    const { result } = renderHook(() => useChannelLinks("c1"), { wrapper });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(get).toHaveBeenCalledWith("/v1/activity/links", {
      signal: expect.anything(),
      params: { query: { channel_id: "c1" } },
    });
  });

  it("marks a row at once, clears its mark, and takes a removed one off", async () => {
    const { call, pending } = deferredWrites();
    const { queryClient, wrapper } = setup(call);
    queryClient.setQueryData(CHANNEL_KEY, [
      { ...link("a"), state: null },
      { ...link("b"), state: "hidden" },
    ]);
    const done = renderHook(() => useSetActivityLinkState("done"), { wrapper });
    const clear = renderHook(() => useClearActivityLinkState(), { wrapper });
    const remove = renderHook(() => useRemoveActivityLink(), { wrapper });

    act(() => void done.result.current.mutateAsync("a"));
    await waitFor(() =>
      expect(channelRows(queryClient)).toEqual(["a:done", "b:hidden"]),
    );
    act(() => void clear.result.current.mutateAsync("b"));
    await waitFor(() =>
      expect(channelRows(queryClient)).toEqual(["a:done", "b:-"]),
    );
    act(() => void remove.result.current.mutateAsync("a"));
    await waitFor(() => expect(channelRows(queryClient)).toEqual(["b:-"]));
    await act(async () => {
      for (const write of pending) write.resolve();
    });
  });
});
