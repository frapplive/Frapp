// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  configureKeptChatBackgrounds,
  forgetKeptChatBackgrounds,
  hydrateKeptChatBackgrounds,
  keepChatBackground,
  keptChatBackground,
  KEPT_CHAT_BACKGROUNDS_LIMIT,
  useWaitingBackground,
} from "./kept-chat-backgrounds";
import { useConversationBackground } from "./conversation-background";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

/** A channel read that hasn't answered: the cold start's first frames. */
function pending() {
  return { GET: vi.fn(() => new Promise(() => undefined)) };
}

function answering(paint: string) {
  return {
    GET: vi.fn().mockResolvedValue({
      data: { background: paint, photo_url: null, holiday_season: false },
      error: undefined,
      response: { ok: true, status: 200 },
    }),
  };
}

function wrapper(client: unknown) {
  return createHookWrapper({
    client,
    queryClient: createTestQueryClient(),
    chapterId: "chapter-1",
    userId: "user-1",
  });
}

afterEach(() => {
  forgetKeptChatBackgrounds();
  configureKeptChatBackgrounds(null);
});

describe("a conversation waiting for the channel list (#8037)", () => {
  it("draws a kept Letters channel from its first render", () => {
    keepChatBackground("user-1", "chapter-1", "c-letters", "letters");
    const { result } = renderHook(() => useWaitingBackground("c-letters"), {
      wrapper: wrapper(pending()),
    });
    expect(result.current).toEqual({
      kind: "paint",
      key: "letters",
      letters: "",
    });
  });

  it("stays drawn once the conversation's kept messages are up", () => {
    keepChatBackground("user-1", "chapter-1", "c-letters", "letters");
    const open = (channel: { id: string; type: string }) =>
      renderHook(() => useConversationBackground(channel), {
        wrapper: wrapper(pending()),
      }).result.current;
    expect(open({ id: "c-letters", type: "PUBLIC" })).toEqual({
      kind: "paint",
      key: "letters",
      letters: "",
    });
    // Nothing kept, nothing guessed.
    expect(open({ id: "c-new", type: "PUBLIC" })).toBeNull();
  });

  it("keeps a direct conversation plain throughout", () => {
    keepChatBackground("user-1", "chapter-1", "c-dm", "plain");
    const { result } = renderHook(() => useWaitingBackground("c-dm"), {
      wrapper: wrapper(pending()),
    });
    expect(result.current).toBeNull();
  });

  it("is plain with nothing kept until the channel's read answers, then keeps it", async () => {
    const client = answering("letters");
    const { result } = renderHook(() => useWaitingBackground("c-new"), {
      wrapper: wrapper(client),
    });
    expect(result.current).toBeNull();
    await waitFor(() =>
      expect(result.current).toMatchObject({ kind: "paint", key: "letters" }),
    );
    expect(keptChatBackground("user-1", "chapter-1", "c-new")).toBe("letters");
  });

  it("waits on a photo channel's read, whose address expires", () => {
    keepChatBackground("user-1", "chapter-1", "c-photo", "photo");
    const { result } = renderHook(() => useWaitingBackground("c-photo"), {
      wrapper: wrapper(pending()),
    });
    expect(result.current).toBeNull();
  });

  it("draws what the phone's disk answers after the first frame", () => {
    const { result } = renderHook(() => useWaitingBackground("c-letters"), {
      wrapper: wrapper(pending()),
    });
    expect(result.current).toBeNull();
    act(() =>
      hydrateKeptChatBackgrounds("user-1", "chapter-1", [
        ["c-letters", "letters"],
      ]),
    );
    expect(result.current).toEqual({
      kind: "paint",
      key: "letters",
      letters: "",
    });
  });

  it("keeps nothing for another member or chapter, and forgets at sign-out", () => {
    keepChatBackground("user-1", "chapter-1", "c-letters", "letters");
    expect(keptChatBackground("user-2", "chapter-1", "c-letters")).toBe(
      undefined,
    );
    expect(keptChatBackground("user-1", "chapter-2", "c-letters")).toBe(
      undefined,
    );
    forgetKeptChatBackgrounds();
    expect(keptChatBackground("user-1", "chapter-1", "c-letters")).toBe(
      undefined,
    );
  });

  it("keeps the last channels opened, newest first, and writes them through", () => {
    const write = vi.fn();
    configureKeptChatBackgrounds({ write });
    for (let index = 0; index <= KEPT_CHAT_BACKGROUNDS_LIMIT; index += 1) {
      keepChatBackground("user-1", "chapter-1", `c-${index}`, "letters");
    }
    expect(keptChatBackground("user-1", "chapter-1", "c-0")).toBeUndefined();
    const last = write.mock.calls.at(-1);
    expect(last?.[2]).toHaveLength(KEPT_CHAT_BACKGROUNDS_LIMIT);
    expect(last?.[2][0]).toEqual([
      `c-${KEPT_CHAT_BACKGROUNDS_LIMIT}`,
      "letters",
    ]);
  });

  it("reads a browser's kept copy at once", () => {
    configureKeptChatBackgrounds({
      read: () => [["c-letters", "letters"]],
      write: vi.fn(),
    });
    const { result } = renderHook(() => useWaitingBackground("c-letters"), {
      wrapper: wrapper(pending()),
    });
    expect(result.current).toEqual({
      kind: "paint",
      key: "letters",
      letters: "",
    });
  });
});
