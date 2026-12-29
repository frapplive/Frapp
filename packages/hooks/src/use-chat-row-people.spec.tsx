/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { SYSTEM_SENDER_ID } from "@repo/validation";
import { useChatRowPeople } from "./use-chat-row-people";

/**
 * The reads behind a conversation's people. What is made of them is
 * `chat-row-people.spec.ts`'s; here, that each read reaches it.
 */
const reads = vi.hoisted(() => ({
  imported: vi.fn(),
}));
vi.mock("./use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-members")>()),
  useMemberDisplayNames: () => NAMES,
  useChapterRoster: () => ({ data: undefined }),
}));
const NAMES = vi.hoisted(() => ({
  nameFor: (id: string) => (id === "u1" ? "Maya Kim" : null),
  chatNameFor: (id: string) => (id === "u1" ? "Mayo" : null),
  avatarFor: () => null,
  avatarTintFor: () => null,
  roleColorFor: () => null,
  isPending: false,
}));
const CHANNELS = vi.hoisted(() => [
  { id: "c7", name: "philanthropy", type: "PUBLIC" },
]);
vi.mock("./use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-chat")>()),
  useAuthorAvatars: reads.imported,
  useChannels: () => ({ data: CHANNELS }),
}));
vi.mock("./use-chat-background", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-chat-background")>()),
  useHolidayFlair: () => false,
  useHanukkahCandles: () => null,
}));

const NO_BLOCKS = {
  status: "ready" as const,
  ids: new Set<string>(),
  unblocked: new Set<string>(),
  cleared: new Set<string>(),
};
const row = (over: Partial<ChatMessage>) =>
  ({ id: "m1", channel_id: "c1", content: "hi", ...over }) as ChatMessage;
const crest = () => "crest";
const people = (messages: ChatMessage[] = [], viewerId: string | null = "me") =>
  renderHook(() =>
    useChatRowPeople({
      channelId: "c1",
      messages,
      viewerId,
      systemAvatar: crest,
    }),
  ).result.current;

beforeEach(() => {
  reads.imported.mockReset().mockReturnValue({ data: undefined });
});

describe("useChatRowPeople", () => {
  it("names a member by their nickname (#8231)", () => {
    expect(people().authorOf(row({ sender_id: "u1" })).name).toBe("Mayo");
  });

  it("draws an imported author by the picture read for the rows on screen", () => {
    const imported = row({
      sender_id: null,
      author_name: "Old Friend",
      author_avatar_path: "imports/old.png",
    } as Partial<ChatMessage>);
    reads.imported.mockReturnValue({
      data: { "imports/old.png": "https://cdn.test/old.png" },
    });
    expect(people([imported]).authorOf(imported).src).toBe(
      "https://cdn.test/old.png",
    );
    expect(reads.imported).toHaveBeenLastCalledWith("c1", [imported]);
  });

  it("says where a forwarded copy came from, and that the viewer wrote it", () => {
    const copy = row({
      forwarded_from: {
        message_id: "m9",
        channel_id: "c7",
        sender_id: "me",
        author_name: null,
        content: "Bring the tent",
        gif: null,
        attachment_count: 0,
        created_at: "2027-01-05T17:00:00.000Z",
      },
    } as Partial<ChatMessage>);
    expect(people().forwardOf(copy, NO_BLOCKS)).toMatchObject({
      author: "You",
      channel: "philanthropy",
    });
  });

  it("gives Frapp's own posts its crest and no flair", () => {
    const own = people().authorOf(row({ sender_id: SYSTEM_SENDER_ID }));
    expect(own).toMatchObject({ src: "crest", flair: false });
    expect(people().authorOf(row({ sender_id: "u1" })).flair).toBe(true);
  });
});
