import { cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChannelLatestMessage } from "@repo/chat-core/channel-preview";
import { ReadCheck, ReadLine } from "./read-check";
import { receiptFor, useReceipt } from "./read-cursor";

/**
 * The read line, as today's chat has it (`spec/behavior/chat/README.md`
 * § Read Receipts): which message carries "Sent" or "Read". The read
 * cursor itself is `@repo/hooks`' (`conversation-read-cursor.spec.tsx`).
 */

const latestRead = vi.hoisted(() =>
  vi.fn<(options: { enabled: boolean }) => { data: unknown }>(() => ({
    data: undefined,
  })),
);
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChannelLatestMessages: latestRead,
}));

afterEach(() => cleanup());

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
    expect(latestRead).toHaveBeenLastCalledWith({ enabled });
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
    expect(container.querySelector("[data-symbol=check]")).toBeTruthy();
    expect(container.querySelector("[data-symbol=readAll]")).toBeNull();
    rerender(<ReadCheck status="read" />);
    expect(container.querySelector("[data-symbol=readAll]")).toBeTruthy();
  });

  it("writes the word beside the check under your message, read once", () => {
    render(<ReadLine status="read" />);
    // The word is drawn for the eye; the check already says it aloud.
    expect(screen.getAllByText("Read")).toHaveLength(1);
    expect(screen.getByRole("img", { name: "Read" })).toBeTruthy();
  });
});
