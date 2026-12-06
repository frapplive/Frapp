import { act, create } from "react-test-renderer";
import { createElement } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FREQUENT_EMOJI_STORAGE_KEY,
  parseFrequentEmoji,
} from "@repo/chat-core/emoji-frequent";
import {
  QUICK_REACTIONS,
  RECENT_EMOJI_STORAGE_KEY,
} from "@repo/chat-core/emoji-recent";
import { SKIN_TONE_STORAGE_KEY } from "@repo/chat-core/emoji-skin";
import {
  PHONE_QUICK_ROW,
  chooseSkinTone,
  recordEmojiUse,
  resetEmojiChoicesForTests,
  useQuickReactions,
  useSkinTone,
} from "./emoji-choices";
import { resetRecentEmojiForTests } from "./recent-emoji";

const multiGet = vi.mocked(AsyncStorage.multiGet);
const getItem = vi.mocked(AsyncStorage.getItem);
const setItem = vi.mocked(AsyncStorage.setItem);

async function settle() {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

function stored(values: Record<string, string>) {
  multiGet.mockImplementation(async (keys) =>
    keys.map((key) => [key, values[key] ?? null] as [string, string | null]),
  );
}

/** What the hooks hand a screen, read through a mounted component. */
async function readHooks() {
  const seen: { quick: readonly string[]; tone: number } = {
    quick: [],
    tone: -1,
  };
  function Probe() {
    seen.quick = useQuickReactions();
    seen.tone = useSkinTone();
    return null;
  }
  await act(async () => {
    create(createElement(Probe));
    await settle();
  });
  return seen;
}

/** Which emoji `setItem` last stored as frequent, most used first. */
function lastStoredFrequent(): string[] {
  const call = setItem.mock.calls
    .filter(([key]) => key === FREQUENT_EMOJI_STORAGE_KEY)
    .at(-1);
  return (parseFrequentEmoji(call?.[1] ?? null) ?? []).map((use) => use.emoji);
}

describe("the member's emoji choices on the phone", () => {
  beforeEach(() => {
    resetEmojiChoicesForTests();
    resetRecentEmojiForTests();
    multiGet.mockReset();
    getItem.mockReset();
    getItem.mockResolvedValue(null);
    setItem.mockReset();
    setItem.mockResolvedValue(undefined);
  });

  it("gives a new member the four default reactions and no skin tone", async () => {
    stored({});
    const seen = await readHooks();
    expect(seen.quick).toEqual(QUICK_REACTIONS);
    expect(seen.tone).toBe(0);
  });

  it("reads the same keys web writes: the uses and the tone", async () => {
    const now = Date.now();
    stored({
      [FREQUENT_EMOJI_STORAGE_KEY]: JSON.stringify([
        ["🎉", 3, now],
        ["😂", 2, now],
      ]),
      [SKIN_TONE_STORAGE_KEY]: "3",
    });
    const seen = await readHooks();
    // Up to six on the phone's row: the two of theirs, then the defaults.
    expect(seen.quick.slice(0, 2)).toEqual(["🎉", "😂"]);
    expect(seen.quick).toHaveLength(PHONE_QUICK_ROW);
    expect(seen.tone).toBe(3);
  });

  it("starts from the recents on a phone that has no frequent emoji yet", async () => {
    stored({ [RECENT_EMOJI_STORAGE_KEY]: "🙌 😂" });
    const seen = await readHooks();
    expect(seen.quick.slice(0, 2)).toEqual(["🙌", "😂"]);
  });

  it("lands a use on top of what was stored, even before the read is back", async () => {
    let finish: (pairs: [string, string | null][]) => void = () => {};
    multiGet.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve as typeof finish;
      }) as never,
    );
    recordEmojiUse("🔥");
    expect(
      setItem.mock.calls.some(([key]) => key === FREQUENT_EMOJI_STORAGE_KEY),
    ).toBe(false);
    finish([
      [FREQUENT_EMOJI_STORAGE_KEY, JSON.stringify([["🎉", 5, Date.now()]])],
      [RECENT_EMOJI_STORAGE_KEY, null],
      [SKIN_TONE_STORAGE_KEY, null],
    ]);
    await settle();
    expect(lastStoredFrequent()).toEqual(["🎉", "🔥"]);
  });

  it("climbs an emoji with each use and also keeps today's recents", async () => {
    stored({
      [FREQUENT_EMOJI_STORAGE_KEY]: JSON.stringify([["🎉", 1, Date.now()]]),
    });
    recordEmojiUse("🔥");
    recordEmojiUse("🔥");
    await settle();
    expect(lastStoredFrequent()[0]).toBe("🔥");
    expect(setItem).toHaveBeenCalledWith(RECENT_EMOJI_STORAGE_KEY, "🔥");
  });

  it("ranks a use for this run but never writes over a store it couldn't read", async () => {
    multiGet.mockRejectedValue(new Error("storage"));
    getItem.mockRejectedValue(new Error("storage"));
    recordEmojiUse("🫡");
    await settle();
    const seen = await readHooks();
    expect(seen.quick[0]).toBe("🫡");
    expect(setItem).not.toHaveBeenCalled();
  });

  it("keeps the ranking for this run when a write fails", async () => {
    stored({});
    setItem.mockRejectedValue(new Error("full"));
    recordEmojiUse("🫡");
    await settle();
    const seen = await readHooks();
    expect(seen.quick[0]).toBe("🫡");
  });

  it("keeps the picked skin tone and writes it to the key web reads", async () => {
    stored({});
    await readHooks();
    chooseSkinTone(3);
    await settle();
    const seen = await readHooks();
    expect(seen.tone).toBe(3);
    expect(setItem).toHaveBeenCalledWith(SKIN_TONE_STORAGE_KEY, "3");
  });
});
