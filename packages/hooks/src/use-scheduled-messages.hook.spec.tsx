/**
 * `useScheduleMessage`'s request (#4971): what both clients send when they
 * schedule, files and the quote or thread included.
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHookWrapper } from "./test-utils";
import {
  useScheduleMessage,
  useScheduledMessages,
  useUpdateScheduledMessage,
} from "./use-scheduled-messages";

describe("useScheduleMessage (#4971)", () => {
  let post: ReturnType<typeof vi.fn>;
  let wrapper: ReturnType<typeof createHookWrapper>;

  beforeEach(() => {
    post = vi.fn(async () => ({ data: { id: "s-1" }, error: undefined }));
    wrapper = createHookWrapper({
      client: { POST: post },
      queryClient: new QueryClient(),
      chapterId: "ch-1",
    });
  });

  const sendAt = new Date("2026-11-15T14:00:00.000Z");
  const file = {
    storage_path: "chapters/ch-1/chat/c/a/IMG_1.jpg",
    filename: "IMG_1.jpg",
    content_type: "image/jpeg",
  };

  it("sends the files and the quote with the text", async () => {
    const { result } = renderHook(() => useScheduleMessage(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        channelId: "c",
        content: "",
        sendAt,
        attachments: [file],
        replyToId: "m-1",
      }),
    );
    expect(post).toHaveBeenCalledWith("/v1/scheduled-messages", {
      body: {
        channel_id: "c",
        content: "",
        send_at: sendAt.toISOString(),
        attachments: [file],
        reply_to_id: "m-1",
      },
    });
  });

  it("sends the thread, and leaves out what a text message doesn't have", async () => {
    const { result } = renderHook(() => useScheduleMessage(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        channelId: "c",
        content: "In the thread",
        sendAt,
        attachments: [],
        replyToId: null,
        threadRootId: "r-1",
      }),
    );
    expect(post).toHaveBeenCalledWith("/v1/scheduled-messages", {
      body: {
        channel_id: "c",
        content: "In the thread",
        send_at: sendAt.toISOString(),
        thread_root_id: "r-1",
      },
    });
  });
});

describe("role picks on a scheduled message (#7614)", () => {
  const role = {
    kind: "role" as const,
    id: "6f1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e0f",
    label: "Cabinet",
  };
  const sendAt = new Date("2026-11-15T14:00:00.000Z");

  it("sends the roles picked when it is scheduled", async () => {
    const post = vi.fn(async () => ({ data: { id: "s-1" }, error: undefined }));
    const wrapper = createHookWrapper({
      client: { POST: post },
      queryClient: new QueryClient(),
      chapterId: "ch-1",
    });
    const { result } = renderHook(() => useScheduleMessage(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        channelId: "c",
        content: "@Cabinet meet at 7",
        sendAt,
        rolePicks: [role],
      }),
    );
    expect(post).toHaveBeenCalledWith("/v1/scheduled-messages", {
      body: {
        channel_id: "c",
        content: "@Cabinet meet at 7",
        send_at: sendAt.toISOString(),
        role_picks: [role],
      },
    });
  });

  it("sends the roles picked in an edit, and none when there are none", async () => {
    const patch = vi.fn(async () => ({
      data: { id: "s-1" },
      error: undefined,
    }));
    const wrapper = createHookWrapper({
      client: { PATCH: patch },
      queryClient: new QueryClient(),
      chapterId: "ch-1",
    });
    const { result } = renderHook(() => useUpdateScheduledMessage(), {
      wrapper,
    });
    await act(() =>
      result.current.mutateAsync({
        id: "s-1",
        content: "@Cabinet at 8",
        rolePicks: [role],
      }),
    );
    expect(patch).toHaveBeenLastCalledWith("/v1/scheduled-messages/{id}", {
      params: { path: { id: "s-1" } },
      body: { content: "@Cabinet at 8", role_picks: [role] },
    });
    await act(() =>
      result.current.mutateAsync({ id: "s-1", content: "at 8", rolePicks: [] }),
    );
    expect(patch).toHaveBeenLastCalledWith("/v1/scheduled-messages/{id}", {
      params: { path: { id: "s-1" } },
      body: { content: "at 8" },
    });
  });
});

describe("useScheduledMessages (#5005)", () => {
  const row = (id: string, thread: string | null, channel = "c") => ({
    id,
    channel_id: channel,
    thread_root_id: thread,
  });
  let get: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    get = vi.fn(async () => ({
      data: [
        row("top", null),
        row("in-a", "root-a"),
        row("in-b", "root-b"),
        row("other", null, "d"),
      ],
      error: undefined,
    }));
  });

  it("opens another channel from the same read (#8804)", async () => {
    const wrapper = createHookWrapper({
      client: { GET: get },
      queryClient: new QueryClient(),
      chapterId: "ch-1",
    });
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useScheduledMessages(id),
      { wrapper, initialProps: { id: "c" } },
    );
    await waitFor(() => expect(result.current.data).toHaveLength(3));
    rerender({ id: "d" });
    expect(result.current.data?.map((r) => r.id)).toEqual(["other"]);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("opens a chat again from a read inside two minutes, unless a message in it was due (#8804)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const wrapper = createHookWrapper({
        client: { GET: get },
        // The apps' own default, which would read again sooner.
        queryClient: new QueryClient({
          defaultOptions: { queries: { staleTime: 30_000 } },
        }),
        chapterId: "ch-1",
      });
      const open = (id: string) =>
        renderHook(() => useScheduledMessages(id), { wrapper });
      const pending = (sendAt: number) => ({
        data: [
          {
            ...row("top", null),
            status: "pending",
            send_at: new Date(sendAt).toISOString(),
          },
        ],
        error: undefined,
      });
      get.mockResolvedValue(pending(Date.now() + 100_000));
      const first = open("c");
      await waitFor(() => expect(first.result.current.data).toHaveLength(1));
      first.unmount();

      vi.setSystemTime(Date.now() + 90_000);
      const again = open("d");
      expect(again.result.current.fetchStatus).toBe("idle");
      expect(get).toHaveBeenCalledTimes(1);
      again.unmount();

      vi.setSystemTime(Date.now() + 11_000);
      const due = open("c");
      await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
      due.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("lists the whole channel, or one thread's replies from the same read", async () => {
    const client = new QueryClient();
    const wrapper = createHookWrapper({
      client: { GET: get },
      queryClient: client,
      chapterId: "ch-1",
    });
    const { result } = renderHook(
      () => ({
        channel: useScheduledMessages("c"),
        thread: useScheduledMessages("c", "root-a"),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.thread.data).toBeDefined());
    expect(result.current.channel.data?.map((r) => r.id)).toEqual([
      "top",
      "in-a",
      "in-b",
    ]);
    expect(result.current.thread.data?.map((r) => r.id)).toEqual(["in-a"]);
    expect(get).toHaveBeenCalledTimes(1);
  });
});
