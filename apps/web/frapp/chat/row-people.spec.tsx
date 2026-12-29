import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BlockState } from "@repo/chat-core/blocks";
import type { ChatMessage } from "@repo/chat-core/types";
import { SYSTEM_SENDER_ID } from "@repo/validation";
import { SYSTEM_AVATAR_SRC, useRowPeople } from "./row-people";

const displayNames = vi.hoisted(() => ({
  nameFor: ((id: string) => (id === "u1" ? "Maya Kim" : null)) as (
    id: string,
  ) => string | null,
  isPending: false,
}));
const season = vi.hoisted(() => ({
  on: false,
  candles: null as number | null,
}));

vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useChapterRoster: () => ({ data: undefined }),
  useMemberDisplayNames: () => ({
    nameFor: displayNames.nameFor,
    chatNameFor: (id: string) => displayNames.nameFor(id),
    avatarFor: (id: string) => (id === "u1" ? "https://cdn.test/u1.png" : null),
    avatarTintFor: () => null,
    roleColorFor: (id: string) => (id === "u1" ? "rgb(1, 2, 3)" : null),
    isPending: displayNames.isPending,
  }),
}));
vi.mock("@repo/hooks/use-chat-background", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-background")>()),
  useHolidayFlair: () => season.on,
  useHanukkahCandles: () => season.candles,
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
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

  it("names a renamed author anew, as a reply's quote of them reads it (#8205)", () => {
    const parent = row({ sender_id: "u1", content: "bring chairs" });
    const hook = renderHook(() =>
      useRowPeople({
        channelId: "c1",
        messages: [parent],
        blockState: READY,
        viewerId: "u2",
      }),
    );
    expect(hook.result.current.authorOf(parent).name).toBe("Maya Kim");

    displayNames.nameFor = (id: string) => (id === "u1" ? "Maya Park" : null);
    hook.rerender();
    expect(hook.result.current.authorOf(parent).name).toBe("Maya Park");
    displayNames.nameFor = (id: string) => (id === "u1" ? "Maya Kim" : null);
  });
});

describe("the Holiday season's flair on web (#6919)", () => {
  afterEach(() => {
    season.on = false;
    season.candles = null;
    displayNames.isPending = false;
  });

  it("is on with the season, with that night's candles, on a member's post only", () => {
    season.on = true;
    season.candles = 4;
    const read = people();
    expect(read.flair).toEqual({ on: true, candles: 4 });
    expect(read.authorOf(row({ sender_id: "u1" })).flair).toBe(true);
    expect(read.authorOf(row({ sender_id: SYSTEM_SENDER_ID })).flair).toBe(
      false,
    );
  });

  it("waits for the chapter's names, and is off out of season", () => {
    season.on = true;
    displayNames.isPending = true;
    expect(people().flair?.on).toBe(false);
    season.on = false;
    displayNames.isPending = false;
    expect(people().flair).toEqual({ on: false, candles: null });
  });
});
