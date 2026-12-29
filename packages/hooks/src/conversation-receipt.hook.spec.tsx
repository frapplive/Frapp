import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ChannelLatestMessage } from "@repo/chat-core/channel-preview";
import { receiptFor, useReceipt } from "./conversation-receipt";

/**
 * The read line, as today's chat has it (`spec/behavior/chat/README.md`
 * § Read Receipts): which message carries "Sent" or "Read".
 */

const latestRead = vi.hoisted(() =>
  vi.fn<
    (options: {
      enabled: boolean;
      againIn: (rows: unknown) => number | false;
    }) => { data: unknown }
  >(() => ({ data: undefined })),
);
vi.mock("./use-chat", () => ({ useChannelLatestMessages: latestRead }));
/** The list of conversations between chapters, which has its own latest. */
const sharedRead = vi.hoisted(() =>
  vi.fn<(options: Parameters<typeof latestRead>[0]) => unknown>(),
);
vi.mock("./shared-conversations", () => ({ useSharedLatest: sharedRead }));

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

describe("useReceipt (#8804)", () => {
  it.each([
    ["DM", true],
    ["GROUP_DM", false],
    ["PUBLIC", false],
  ] as const)("opening a %s reads the latest messages: %s", (type, enabled) => {
    renderHook(() =>
      useReceipt(
        { id: "c-1", type } as Parameters<typeof useReceipt>[0],
        VIEWER,
      ),
    );
    expect(latestRead).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled }),
    );
  });

  it("reads one with someone at another chapter from the list it is in, and only that", () => {
    sharedRead.mockReturnValue([latest({ read_status: "sent" })]);
    const { result } = renderHook(() =>
      useReceipt({ id: "dm-1", type: "SHARED_DM" }, VIEWER),
    );
    expect(result.current).toEqual({ messageId: "message-9", status: "sent" });
    expect(latestRead).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: false }),
    );
    const { enabled, againIn } = sharedRead.mock.lastCall![0];
    expect(enabled).toBe(true);
    expect(againIn([latest({ read_status: "sent" })])).toBe(15_000);
    expect(againIn(undefined)).toBe(false);
    sharedRead.mockReset();
  });

  it("asks again while your last message is unread, and stops once it is read", () => {
    renderHook(() => useReceipt({ id: "dm-1", type: "DM" }, VIEWER));
    const { againIn } = latestRead.mock.lastCall![0];
    expect(againIn([latest({ read_status: "sent" })])).toBe(15_000);
    expect(againIn([latest({ read_status: "read" })])).toBe(false);
    expect(againIn([latest({ read_status: null })])).toBe(false);
    expect(againIn([latest({ sender_id: "other" })])).toBe(false);
    expect(againIn(undefined)).toBe(false);
  });
});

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
