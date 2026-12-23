import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FREQUENT_EMOJI_STORAGE_KEY } from "@repo/chat-core/emoji-frequent";
import {
  QUICK_REACTIONS,
  RECENT_EMOJI_STORAGE_KEY,
} from "@repo/chat-core/emoji-recent";
import { SKIN_TONE_STORAGE_KEY } from "@repo/chat-core/emoji-skin";
import { resetRecentEmojiForTests } from "@/lib/chat/recent-emoji";
import {
  chooseSkinTone,
  recordEmojiUse,
  resetEmojiChoicesForTests,
  useFrequentEmoji,
  useQuickReactions,
  useSkinTone,
} from "./emoji-choices";

const PARTY = String.fromCodePoint(0x1f389);
const FIRE = String.fromCodePoint(0x1f525);

describe("the member's emoji choices on this browser", () => {
  beforeEach(() => {
    localStorage.clear();
    resetEmojiChoicesForTests();
    resetRecentEmojiForTests();
  });
  afterEach(() => vi.restoreAllMocks());

  it("start from the recents a browser already has", () => {
    localStorage.setItem(RECENT_EMOJI_STORAGE_KEY, `${PARTY} ${FIRE}`);
    const { result } = renderHook(() => useQuickReactions());
    expect(result.current).toEqual([
      PARTY,
      FIRE,
      ...QUICK_REACTIONS.slice(0, 2),
    ]);
  });

  it("count a use, and keep the current look's recents in step", () => {
    const { result } = renderHook(() => useFrequentEmoji());
    expect(result.current).toEqual([]);
    act(() => recordEmojiUse(FIRE));
    expect(result.current).toEqual([FIRE]);
    expect(localStorage.getItem(RECENT_EMOJI_STORAGE_KEY)).toBe(FIRE);
  });

  it("keep the same four in the same array, so no message draws again for them", () => {
    localStorage.setItem(
      FREQUENT_EMOJI_STORAGE_KEY,
      JSON.stringify([[PARTY, 1, Date.now()]]),
    );
    const { result } = renderHook(() => useQuickReactions());
    const four = result.current;
    localStorage.setItem(
      FREQUENT_EMOJI_STORAGE_KEY,
      JSON.stringify([[PARTY, 2, Date.now()]]),
    );
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", { key: FREQUENT_EMOJI_STORAGE_KEY }),
      );
    });
    expect(result.current).toBe(four);
  });

  it("follow another tab's use", () => {
    const { result } = renderHook(() => useFrequentEmoji());
    localStorage.setItem(
      FREQUENT_EMOJI_STORAGE_KEY,
      JSON.stringify([[PARTY, 1, Date.now()]]),
    );
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", { key: FREQUENT_EMOJI_STORAGE_KEY }),
      );
    });
    expect(result.current).toEqual([PARTY]);
  });

  it("keep this page's choices when storage throws", () => {
    const { result } = renderHook(() => useFrequentEmoji());
    act(() => recordEmojiUse(PARTY));
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    act(() => recordEmojiUse(FIRE));
    expect([...result.current].sort()).toEqual([FIRE, PARTY].sort());
  });

  it("keep the skin tone", () => {
    const { result } = renderHook(() => useSkinTone());
    expect(result.current).toBe(0);
    act(() => chooseSkinTone(4));
    expect(result.current).toBe(4);
    expect(localStorage.getItem(SKIN_TONE_STORAGE_KEY)).toBe("4");
  });
});
