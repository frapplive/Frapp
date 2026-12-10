import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BlockState } from "@repo/chat-core/blocks";
import type { ChatMessage } from "@repo/chat-core/types";
import { SYSTEM_SENDER_ID } from "@repo/validation";
import { SYSTEM_AVATAR_SRC, useRowPeople } from "./row-people";

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u1" ? "Maya Kim" : null),
    avatarFor: (id: string) => (id === "u1" ? "https://cdn.test/u1.png" : null),
    avatarTintFor: () => null,
    roleColorFor: (id: string) => (id === "u1" ? "rgb(1, 2, 3)" : null),
  }),
  useAuthorAvatars: () => ({
    data: { "imports/alex.png": "https://cdn.test/alex.png" },
  }),
  useChannels: () => ({ data: [] }),
}));

const READY: BlockState = {
  status: "ready",
  ids: new Set(),
  unblocked: new Set(),
  cleared: new Set(),
};

function row(over: Partial<ChatMessage>): ChatMessage {
  return {
    id: "m1",
    channel_id: "c1",
    content: "hi",
    mentions: [],
    ...over,
  } as ChatMessage;
}

function people() {
  return renderHook(() =>
    useRowPeople({
      channelId: "c1",
      messages: [],
      byId: new Map(),
      blockState: READY,
      viewerId: "u1",
    }),
  ).result.current;
}

/** Who wrote each row, and what a press on them opens (#7590). */
describe("a row's people on web", () => {
  it("draws Frapp's crest on its own posts, which open no one", () => {
    const author = people().authorOf(row({ sender_id: SYSTEM_SENDER_ID }));
    expect(author.src).toBe(SYSTEM_AVATAR_SRC);
    expect(author.profileId).toBeNull();
  });

  it("draws an imported author's own picture, and opens no one", () => {
    const author = people().authorOf(
      row({
        sender_id: null,
        author_name: "Alex",
        author_avatar_path: "imports/alex.png",
      } as Partial<ChatMessage>),
    );
    expect(author.src).toBe("https://cdn.test/alex.png");
    expect(author.profileId).toBeNull();
  });

  it("opens a member the roster lists, in their role colour, and no one it doesn't", () => {
    const member = people().authorOf(row({ sender_id: "u1" }));
    expect(member).toMatchObject({
      src: "https://cdn.test/u1.png",
      roleColor: "rgb(1, 2, 3)",
      profileId: "u1",
    });
    expect(people().authorOf(row({ sender_id: "gone" })).profileId).toBeNull();
  });
});
