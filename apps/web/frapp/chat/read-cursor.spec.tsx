import {
  act,
  cleanup,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChannelLatestMessage } from "@repo/chat-core/channel-preview";
import {
  isChannelHeldUnread,
  releaseChannelUnread,
  viewedChannelId,
} from "@repo/hooks";
import { ReadCheck, ReadLine } from "./read-check";
import { receiptFor, useOpenMark, useReadCursor } from "./read-cursor";

/**
 * The read cursor and the read line, as today's chat has them
 * (`spec/behavior/chat/README.md` § Read Receipts): what a conversation
 * stamps as it opens and closes, Mark unread's hold, and which message
 * carries "Sent" or "Read".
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
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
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

afterEach(() => {
  cleanup();
  calls.opened = [];
  calls.answer = {};
  calls.counts = undefined;
  calls.stamp.mockReset();
  calls.unread.mockReset();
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

const VIEWER = "viewer-1";

function latest(
  overrides: Partial<ChannelLatestMessage> = {},
): ChannelLatestMessage {
  return {
    channel_id: "dm-1",
    message_id: "message-9",
    sender_id: VIEWER,
    author_name: null,
    content: "See you at seven",
    kind: "text",
    payload: null,
    attachment_count: 0,
    created_at: "2026-12-03T10:00:00Z",
    read_status: "read",
    ...overrides,
  };
}

describe("receiptFor", () => {
  const dm = { id: "dm-1", type: "DM" as const };

  it("puts the line under your latest message in a one-to-one conversation", () => {
    expect(receiptFor([latest()], dm, VIEWER)).toEqual({
      messageId: "message-9",
      status: "read",
    });
    expect(
      receiptFor([latest({ read_status: "sent" })], dm, VIEWER),
    ).toMatchObject({ status: "sent" });
  });

  it("draws none under someone else's message, or where the server says nothing", () => {
    expect(receiptFor([latest({ sender_id: "other" })], dm, VIEWER)).toBeNull();
    expect(receiptFor([latest({ read_status: null })], dm, VIEWER)).toBeNull();
    expect(receiptFor([latest()], dm, null)).toBeNull();
  });

  it("draws none in a channel or a group, or for another conversation's message", () => {
    expect(
      receiptFor([latest()], { id: "dm-1", type: "PUBLIC" }, VIEWER),
    ).toBeNull();
    expect(
      receiptFor([latest()], { id: "dm-1", type: "GROUP_DM" }, VIEWER),
    ).toBeNull();
    expect(receiptFor([latest({ channel_id: "dm-2" })], dm, VIEWER)).toBeNull();
    expect(receiptFor(undefined, dm, VIEWER)).toBeNull();
  });
});

describe("ReadCheck", () => {
  it("says sent or read to a screen reader", () => {
    render(<ReadCheck status="sent" />);
    expect(screen.getByRole("img", { name: "Sent" })).toBeTruthy();
    cleanup();
    render(<ReadCheck status="read" />);
    expect(screen.getByRole("img", { name: "Read" })).toBeTruthy();
  });

  it("draws one check for sent and two for read", () => {
    const { container, rerender } = render(<ReadCheck status="sent" />);
    expect(container.querySelector(".lucide-check")).toBeTruthy();
    expect(container.querySelector(".lucide-check-check")).toBeNull();
    rerender(<ReadCheck status="read" />);
    expect(container.querySelector(".lucide-check-check")).toBeTruthy();
  });

  it("writes the word beside the check under your message, read once", () => {
    render(<ReadLine status="read" />);
    // The word is drawn for the eye; the check already says it aloud.
    expect(screen.getAllByText("Read")).toHaveLength(1);
    expect(screen.getByRole("img", { name: "Read" })).toBeTruthy();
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
