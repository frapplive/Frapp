import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { viewedChannelId } from "./chat-activity";
import {
  useConversationOpenMark as useOpenMark,
  useConversationReadCursor,
} from "./conversation-read-cursor";
import { isChannelHeldUnread, releaseChannelUnread } from "./read-cursor";

/**
 * The read cursor both apps' new chat moves (`spec/behavior/chat/README.md`
 * § Read Receipts): what a conversation stamps as it opens and closes,
 * Mark unread's hold, the phone's focus, and where the New line lands
 * after the opening stamp (#6081).
 */

const calls = vi.hoisted(() => ({
  stamp: vi.fn<(channelId: string) => void>(),
  unread: vi.fn<(messageId: string) => Promise<void>>(),
  /** What each opening stamp asked for. */
  opened: [] as unknown[],
  /** The opening stamp's answer: what it replaced (#6081). */
  answer: {} as unknown,
  /** `GET /v1/channels/unread`, or `undefined` before it answers. */
  counts: undefined as unknown,
  unreadError: vi.fn<(error: unknown) => void>(),
}));

vi.mock("./use-chat", () => ({
  useMarkChannelRead: () => ({
    mutate: calls.stamp,
    // Stable, as a mutation's is, so the opening stamp runs once a visit.
    mutateAsync: stampAsync,
  }),
  useMarkMessageUnread: () => ({ mutateAsync: calls.unread }),
  useChannelUnreadCounts: () => ({ data: calls.counts }),
}));

async function stampAsync(variables: { id: string; previous: boolean }) {
  calls.stamp(variables.id);
  calls.opened.push(variables);
  return calls.answer;
}

/** Web's use: mounted is in front. */
function useReadCursor(channelId: string, active = true) {
  return useConversationReadCursor(channelId, calls.unreadError, active);
}

afterEach(() => {
  cleanup();
  calls.opened = [];
  calls.answer = {};
  calls.counts = undefined;
  calls.stamp.mockReset();
  calls.unread.mockReset();
  calls.unreadError.mockReset();
  releaseChannelUnread("general");
  releaseChannelUnread("rush");
});

describe("useReadCursor", () => {
  it("stamps the conversation read as it opens and again as it closes", () => {
    const { unmount } = renderHook(() => useReadCursor("general"));
    expect(calls.stamp.mock.calls).toEqual([["general"]]);
    expect(viewedChannelId()).toBe("general");

    unmount();
    expect(calls.stamp.mock.calls).toEqual([["general"], ["general"]]);
    expect(viewedChannelId()).toBeNull();
  });

  it("stamps the one left and the one opened when the conversation changes", () => {
    const { rerender, unmount } = renderHook(
      ({ id }: { id: string }) => useReadCursor(id),
      { initialProps: { id: "general" } },
    );
    rerender({ id: "rush" });
    expect(calls.stamp.mock.calls).toEqual([
      ["general"],
      ["general"],
      ["rush"],
    ]);
    expect(viewedChannelId()).toBe("rush");
    unmount();
  });

  it("holds the conversation unread after Mark unread, so leaving stamps nothing", () => {
    calls.unread.mockResolvedValue(undefined);
    const { result, unmount } = renderHook(() => useReadCursor("general"));
    act(() => result.current.markUnread("message-7"));

    expect(calls.unread).toHaveBeenCalledWith("message-7");
    expect(isChannelHeldUnread("general")).toBe(true);
    // A message landing while it's on screen no longer stamps it.
    expect(viewedChannelId()).toBeNull();

    unmount();
    expect(calls.stamp.mock.calls).toEqual([["general"]]);
  });

  it("lets the hold go when it is opened again", () => {
    calls.unread.mockResolvedValue(undefined);
    const first = renderHook(() => useReadCursor("general"));
    act(() => first.result.current.markUnread("message-7"));
    first.unmount();

    renderHook(() => useReadCursor("general"));
    expect(isChannelHeldUnread("general")).toBe(false);
    expect(calls.stamp.mock.calls).toEqual([["general"], ["general"]]);
  });

  it("Mark as read stamps it and lets a hold go", () => {
    calls.unread.mockResolvedValue(undefined);
    const { result } = renderHook(() => useReadCursor("general"));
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

  it("asks the opening stamp what it replaced", () => {
    renderHook(() => useReadCursor("general"));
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
    await act(async () => undefined);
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
    await act(async () => undefined);
    expect(result.current?.count).toBe(2);
    expect(result.current?.lastReadAt).toBe("2026-12-04T18:30:00Z");
  });
});

describe("on the phone, where a screen stays mounted under another", () => {
  it("claims and stamps on focus, and lets go and stamps on blur", () => {
    const { rerender, unmount } = renderHook(
      ({ active }: { active: boolean }) => useReadCursor("general", active),
      { initialProps: { active: true } },
    );
    expect(viewedChannelId()).toBe("general");
    // Something is pushed over it: messages landing now are unseen.
    rerender({ active: false });
    expect(viewedChannelId()).toBeNull();
    expect(calls.stamp.mock.calls).toEqual([["general"], ["general"]]);
    // Back in front: claimed and stamped again.
    rerender({ active: true });
    expect(viewedChannelId()).toBe("general");
    expect(calls.stamp.mock.calls).toEqual([
      ["general"],
      ["general"],
      ["general"],
    ]);
    unmount();
  });

  it("stamps nothing while it opens behind another screen", () => {
    renderHook(() => useReadCursor("general", false));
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
