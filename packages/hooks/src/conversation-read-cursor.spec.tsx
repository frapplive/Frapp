import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { chatRealtime } from "@repo/chat-core/realtime-manager";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { readingChannelIds, viewedChannelId } from "./chat-activity";
import {
  chatFeedDown,
  chatFeedUp,
  noteChatArrival,
  resetChatFeed,
} from "./chat-feed";
import {
  READ_SETTLE_MS,
  useConversationOpenMark as useOpenMark,
  useConversationReadCursor,
} from "./conversation-read-cursor";
import { isChannelHeldUnread, releaseChannelUnread } from "./read-cursor";
import { useNewMessages } from "./use-new-messages";
import { notificationKeys } from "./use-notifications";

/**
 * The read cursor both apps' new chat moves (`spec/behavior/chat/README.md`
 * § Read Receipts): what a conversation stamps as it opens and closes,
 * Mark unread's hold, being kept mounted under something else, and where the
 * New line lands after the opening stamp (#6081).
 */

const calls = vi.hoisted(() => ({
  stamp: vi.fn<(channelId: string) => void>(),
  unread: vi.fn<(messageId: string) => Promise<void>>(),
  /** What each opening stamp asked for. */
  opened: [] as unknown[],
  /** The opening stamp's answer: what it replaced (#6081). */
  answer: {} as unknown,
  /** Whether the opening stamp is refused. */
  refused: false,
  /** Whether it takes five seconds to answer. */
  slow: false,
  /** `GET /v1/channels/unread`, or `undefined` before it answers. */
  counts: undefined as unknown,
  unreadError: vi.fn<(error: unknown) => void>(),
  /** The app's cache, for the bell's rows. */
  client: undefined as unknown,
}));

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => calls.client,
}));

vi.mock("./use-chat", () => ({
  useMarkChannelRead: () => ({
    mutate: calls.stamp,
    // Stable, as a mutation's is, so the opening stamp runs once a visit.
    mutateAsync: stampAsync,
  }),
  useMarkMessageUnread: () => ({ mutateAsync: calls.unread }),
}));
vi.mock("./shared-conversations", () => ({
  useAllUnread: () => ({ data: calls.counts }),
}));

async function stampAsync(variables: { id: string; previous: boolean }) {
  calls.stamp(variables.id);
  calls.opened.push(variables);
  if (calls.refused) throw new Error("offline");
  if (calls.slow) await new Promise((resolve) => setTimeout(resolve, 5_000));
  return calls.answer;
}

/** In front unless a test says otherwise. */
function useReadCursor(channelId: string, active = true) {
  return useConversationReadCursor(channelId, calls.unreadError, active);
}

/** Stays on what is open long enough for it to count as read. */
const settle = () =>
  act(async () => void (await vi.advanceTimersByTimeAsync(READ_SETTLE_MS)));

beforeEach(() => {
  vi.useFakeTimers();
  calls.client = new QueryClient();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  resetChatFeed();
  calls.opened = [];
  calls.answer = {};
  calls.refused = false;
  calls.slow = false;
  calls.counts = undefined;
  calls.stamp.mockReset();
  calls.unread.mockReset();
  calls.unreadError.mockReset();
  releaseChannelUnread("general");
  releaseChannelUnread("rush");
});

describe("useReadCursor", () => {
  it("stamps the conversation read once stayed on, and again as it closes", async () => {
    const { unmount } = renderHook(() => useReadCursor("general"));
    expect(viewedChannelId()).toBe("general");
    expect(calls.stamp).not.toHaveBeenCalled();
    await settle();
    expect(calls.stamp.mock.calls).toEqual([["general"]]);

    unmount();
    expect(calls.stamp.mock.calls).toEqual([["general"], ["general"]]);
    expect(viewedChannelId()).toBeNull();
  });

  it("stamps nothing for one passed through on the way to another (#8804)", async () => {
    const { rerender, unmount } = renderHook(
      ({ id }: { id: string }) => useReadCursor(id),
      { initialProps: { id: "general" } },
    );
    await act(
      async () => void (await vi.advanceTimersByTimeAsync(READ_SETTLE_MS - 1)),
    );
    // On screen, but what lands in it isn't read yet either.
    expect(viewedChannelId()).toBe("general");
    expect(readingChannelIds()).toEqual([]);
    rerender({ id: "rush" });
    await settle();
    expect(calls.stamp.mock.calls).toEqual([["rush"]]);
    expect(readingChannelIds()).toEqual(["rush"]);
    unmount();
  });

  describe("leaving, with the live feed up (#8804)", () => {
    async function visit(during: () => void = () => {}) {
      chatFeedUp();
      await vi.advanceTimersByTimeAsync(60_000);
      const view = renderHook(() => useReadCursor("general"));
      await settle();
      calls.stamp.mockClear();
      during();
      view.unmount();
      return calls.stamp.mock.calls.length;
    }

    it("stamps nothing when nothing arrived", async () => {
      expect(await visit()).toBe(0);
    });

    it("stamps again when a message arrived there", async () => {
      expect(await visit(() => noteChatArrival("general"))).toBe(1);
    });

    it("stamps nothing for a message somewhere else", async () => {
      expect(await visit(() => noteChatArrival("rush"))).toBe(0);
    });

    it("stamps again when the feed dropped, even if it is back", async () => {
      expect(await visit(chatFeedDown)).toBe(1);
      expect(
        await visit(() => {
          chatFeedDown();
          chatFeedUp();
        }),
      ).toBe(1);
    });

    it("stamps again when the message landed just before the stamp", async () => {
      chatFeedUp();
      await vi.advanceTimersByTimeAsync(60_000);
      noteChatArrival("general");
      const view = renderHook(() => useReadCursor("general"));
      await settle();
      view.unmount();
      expect(calls.stamp).toHaveBeenCalledTimes(2);
    });

    it.each([
      ["general", 1],
      ["rush", 0],
    ])(
      "with a reaction's unread row in the bell for %s, stamps %i times",
      async (channelId, stamps) => {
        const row = {
          id: "n-1",
          read_at: null,
          data: { target: { screen: "chat", channelId } },
        };
        const bell = () =>
          (calls.client as QueryClient).setQueryData(
            notificationKeys.list("chapter-1"),
            [row],
          );
        expect(await visit(() => void bell())).toBe(stamps);
      },
    );

    it("stamps again when the first stamp hasn't landed", async () => {
      calls.slow = true;
      expect(await visit()).toBe(1);
    });

    it("stamps again when the first stamp failed", async () => {
      chatFeedUp();
      await vi.advanceTimersByTimeAsync(60_000);
      calls.refused = true;
      const view = renderHook(() => useReadCursor("general"));
      await settle();
      view.unmount();
      expect(calls.stamp).toHaveBeenCalledTimes(2);
    });
  });

  it("stamps the one left and the one opened when the conversation changes", async () => {
    const { rerender, unmount } = renderHook(
      ({ id }: { id: string }) => useReadCursor(id),
      { initialProps: { id: "general" } },
    );
    await settle();
    rerender({ id: "rush" });
    await settle();
    expect(calls.stamp.mock.calls).toEqual([
      ["general"],
      ["general"],
      ["rush"],
    ]);
    expect(viewedChannelId()).toBe("rush");
    unmount();
  });

  it("holds the conversation unread after Mark unread, so leaving stamps nothing", async () => {
    calls.unread.mockResolvedValue(undefined);
    const { result, unmount } = renderHook(() => useReadCursor("general"));
    await settle();
    act(() => result.current.markUnread("message-7"));

    expect(calls.unread).toHaveBeenCalledWith("message-7");
    expect(isChannelHeldUnread("general")).toBe(true);
    // A message landing while it's on screen no longer stamps it.
    expect(viewedChannelId()).toBeNull();
    // Nor does the app loading itself again while it is open.
    expect(hasUnsavedWork()).toBe(true);

    unmount();
    expect(hasUnsavedWork()).toBe(false);
    expect(calls.stamp.mock.calls).toEqual([["general"]]);
  });

  it("stamps nothing when Mark unread comes before it settled", async () => {
    calls.unread.mockResolvedValue(undefined);
    const { result } = renderHook(() => useReadCursor("general"));
    act(() => result.current.markUnread("message-7"));
    await settle();
    expect(calls.stamp).not.toHaveBeenCalled();
  });

  it("lets the hold go when it is opened again", async () => {
    calls.unread.mockResolvedValue(undefined);
    const first = renderHook(() => useReadCursor("general"));
    await settle();
    act(() => first.result.current.markUnread("message-7"));
    first.unmount();

    renderHook(() => useReadCursor("general"));
    await settle();
    expect(isChannelHeldUnread("general")).toBe(false);
    expect(calls.stamp.mock.calls).toEqual([["general"], ["general"]]);
  });

  it("Mark as read stamps it and lets a hold go", async () => {
    calls.unread.mockResolvedValue(undefined);
    const { result } = renderHook(() => useReadCursor("general"));
    await settle();
    act(() => result.current.markUnread("message-7"));
    act(() => result.current.markRead());
    expect(isChannelHeldUnread("general")).toBe(false);
    expect(calls.stamp.mock.calls).toEqual([["general"], ["general"]]);
  });
});

describe("the New line after the opening stamp (#6081)", () => {
  const before = {
    channel_id: "general",
    unread_count: 3,
    last_read_at: "2026-12-04T18:00:00Z",
    first_unread_at: "2026-12-04T18:05:00Z",
  };

  function opened() {
    return renderHook(() => {
      const { stamped } = useReadCursor("general");
      return useOpenMark("general", stamped);
    });
  }

  it("asks the opening stamp what it replaced", async () => {
    renderHook(() => useReadCursor("general"));
    await settle();
    expect(calls.opened).toEqual([{ id: "general", previous: true }]);
  });

  it("puts the line where the stamp says the first unread was when the counts mark nothing", async () => {
    // A reload whose first counts answered after the stamp: already read.
    calls.counts = [
      {
        channel_id: "general",
        unread_count: 0,
        last_read_at: "2026-12-04T19:00:00Z",
      },
    ];
    calls.answer = { previous: before };
    const { result } = opened();
    await settle();
    expect(result.current).toEqual({
      lastReadAt: "2026-12-04T18:00:00Z",
      count: 3,
      firstUnreadAt: "2026-12-04T18:05:00Z",
    });
  });

  it("keeps the counts the member saw when they mark something", async () => {
    calls.counts = [
      { ...before, unread_count: 2, last_read_at: "2026-12-04T18:30:00Z" },
    ];
    calls.answer = { previous: before };
    const { result } = opened();
    await settle();
    expect(result.current?.count).toBe(2);
    expect(result.current?.lastReadAt).toBe("2026-12-04T18:30:00Z");
  });

  /** The counts as they read once the stamp has landed. */
  const after = [
    {
      channel_id: "general",
      unread_count: 1,
      last_read_at: "2026-12-04T19:00:00Z",
      first_unread_at: "2026-12-04T19:01:00Z",
    },
  ];

  it.each([
    ["the counts first", [before], [before]],
    ["the stamp first", undefined, after],
  ])(
    "opens on it once, whatever they did since: %s",
    async (_order, counts, later) => {
      calls.counts = counts;
      calls.answer = { previous: before };
      calls.slow = counts !== undefined;
      const scrollToRow = vi.fn();
      const at = (id: string, createdAt: string) => ({
        id,
        createdAt,
        own: false,
        silent: false,
        uncounted: false,
      });
      const rows = [
        at("read", "2026-12-04T18:00:00Z"),
        at("new", "2026-12-04T18:05:00Z"),
      ];
      for (const did of ["sent", "userScrolled", "markRead"] as const) {
        scrollToRow.mockClear();
        calls.counts = counts;
        const view = renderHook(() => {
          const { stamped } = useReadCursor("general");
          return useNewMessages({
            channelKey: "general",
            mark: useOpenMark("general", stamped),
            rows,
            hasOlder: false,
            isLoadingOlder: false,
            olderError: false,
            scrollToRow,
          });
        });
        await settle();
        expect(scrollToRow).toHaveBeenCalledExactlyOnceWith(1);
        act(() => view.result.current[did]());
        calls.counts = later;
        view.rerender();
        await act(async () => void (await vi.advanceTimersByTimeAsync(5_000)));
        expect(scrollToRow).toHaveBeenCalledTimes(1);
        expect(view.result.current.count).toBe(3);
        expect(view.result.current.dividerKey).toBe(
          did === "markRead" ? null : "new",
        );
        view.unmount();
      }
    },
  );
});

describe("the New line of a conversation come back to", () => {
  const counted = (unread: number, readAt: string) => ({
    channel_id: "general",
    unread_count: unread,
    last_read_at: `2026-12-04T${readAt}:00Z`,
  });

  it("goes where the messages start that arrived while something was over it", async () => {
    calls.counts = [counted(3, "18:00")];
    calls.answer = { previous: counted(3, "18:00") };
    const { result, rerender } = renderHook(
      ({ active }: { active: boolean }) => {
        const { stamped } = useReadCursor("general", active);
        return useOpenMark("general", stamped);
      },
      { initialProps: { active: true } },
    );
    await settle();
    const opened = result.current;
    expect(opened).toMatchObject({
      count: 3,
      lastReadAt: "2026-12-04T18:00:00Z",
    });

    // Nothing arrived: the line stays, and the timeline isn't opened again.
    calls.answer = { previous: counted(0, "18:10") };
    rerender({ active: false });
    rerender({ active: true });
    await settle();
    expect(result.current).toBe(opened);

    calls.answer = { previous: counted(2, "18:20") };
    rerender({ active: false });
    rerender({ active: true });
    await settle();
    expect(result.current).toMatchObject({
      count: 2,
      lastReadAt: "2026-12-04T18:20:00Z",
    });
  });
});

describe("kept mounted under something else", () => {
  it("claims and stamps on focus, and lets go and stamps on blur", async () => {
    const { rerender, unmount } = renderHook(
      ({ active }: { active: boolean }) => useReadCursor("general", active),
      { initialProps: { active: true } },
    );
    expect(viewedChannelId()).toBe("general");
    await settle();
    // Something is pushed over it: messages landing now are unseen.
    rerender({ active: false });
    expect(viewedChannelId()).toBeNull();
    expect(calls.stamp.mock.calls).toEqual([["general"], ["general"]]);
    // Back in front: claimed and stamped again.
    rerender({ active: true });
    expect(viewedChannelId()).toBe("general");
    await settle();
    expect(calls.stamp.mock.calls).toEqual([
      ["general"],
      ["general"],
      ["general"],
    ]);
    unmount();
  });

  it("holds its pushes back only while it is on screen", () => {
    const hide = vi.fn();
    const show = vi.spyOn(chatRealtime, "showChannel").mockReturnValue(hide);
    const { rerender, unmount } = renderHook(
      ({ active }: { active: boolean }) => useReadCursor("general", active),
      { initialProps: { active: false } },
    );
    expect(show).not.toHaveBeenCalled();
    rerender({ active: true });
    expect(show).toHaveBeenCalledExactlyOnceWith("general");
    rerender({ active: false });
    expect(hide).toHaveBeenCalledTimes(1);
    unmount();
    expect(hide).toHaveBeenCalledTimes(1);
    show.mockRestore();
  });

  it("stays unread after Mark unread, whatever is opened over it and closed", async () => {
    calls.unread.mockResolvedValue(undefined);
    const { result, rerender, unmount } = renderHook(
      ({ active }: { active: boolean }) => useReadCursor("general", active),
      { initialProps: { active: true } },
    );
    await settle();
    act(() => result.current.markUnread("message-7"));
    rerender({ active: false });
    // Loading the app again would still open it, and read it.
    expect(hasUnsavedWork()).toBe(true);
    rerender({ active: true });
    await settle();
    expect(isChannelHeldUnread("general")).toBe(true);
    expect(viewedChannelId()).toBeNull();
    unmount();
    expect(hasUnsavedWork()).toBe(false);
    expect(calls.stamp.mock.calls).toEqual([["general"]]);
  });

  it("stamps nothing while it opens behind another screen", async () => {
    renderHook(() => useReadCursor("general", false));
    await settle();
    expect(calls.stamp).not.toHaveBeenCalled();
    expect(viewedChannelId()).toBeNull();
  });

  it("reports a refused Mark unread through the app's own toast", async () => {
    const refused = new Error("refused");
    calls.unread.mockRejectedValue(refused);
    const { result } = renderHook(() => useReadCursor("general"));
    await act(async () => result.current.markUnread("message-7"));
    expect(calls.unreadError).toHaveBeenCalledWith(refused);
  });
});
