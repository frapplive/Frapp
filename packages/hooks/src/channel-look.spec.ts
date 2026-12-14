import { describe, expect, it } from "vitest";
import {
  CHANNEL_LOOK_WORDS,
  channelBackgroundPicker,
  channelDisplayPicker,
} from "./channel-look";

describe("channelDisplayPicker", () => {
  it("offers the member's default first, then each density here", () => {
    const picker = channelDisplayPicker({
      fallback: "compact",
      override: null,
      locked: false,
      here: "web",
    });
    expect(picker.options.map((option) => option.label)).toEqual([
      "Your default (Compact)",
      "Cozy here",
      "Compact here",
      "Bubbles here",
    ]);
    expect(picker.value).toBe("default");
    expect(picker.meta).toBe(CHANNEL_LOOK_WORDS.displayHere.web);
    expect(picker.disabled).toBe(false);
  });

  it("saves a density, or null to follow the default", () => {
    const picker = channelDisplayPicker({
      fallback: "cozy",
      override: "compact",
      locked: false,
      here: "phone",
    });
    expect(picker.value).toBe("compact");
    expect(picker.saved("bubbles")).toBe("bubbles");
    expect(picker.saved(picker.options[0]!.value)).toBeNull();
    expect(picker.meta).toBe("Applies to this channel on this phone.");
  });

  it("can't be picked in an Always-formal channel, and says why", () => {
    const picker = channelDisplayPicker({
      fallback: "cozy",
      override: "compact",
      locked: true,
      here: "web",
    });
    expect(picker.value).toBeNull();
    expect(picker.disabled).toBe(true);
    expect(picker.meta).toBe(CHANNEL_LOOK_WORDS.displayLocked);
  });
});

describe("channelBackgroundPicker", () => {
  /** `useChatBackground`'s answer, as its `select` hands it on. */
  const read = (source: string, background: string) => ({
    background,
    source,
    photo_url: null,
    paint: background,
  });
  const JUNE = new Date(2026, 5, 10);
  const DECEMBER = new Date(2026, 11, 3);

  it("names the chapter default for what it draws, then each built-in and Photo", () => {
    const picker = channelBackgroundPicker({
      channel: read("chapter", "midnight"),
      chapterDefault: { background: "midnight", holiday_season: true },
      now: JUNE,
    });
    expect(picker.options.map((option) => option.label)).toEqual([
      "Chapter default (Midnight)",
      "Plain",
      "Gold glow",
      "Midnight",
      "Game day",
      "Letters",
      "Holiday",
      "Photo",
    ]);
    expect(picker.value).toBe(picker.options[0]!.value);
    expect(picker.saved(picker.options[0]!.value)).toBeNull();
  });

  it("reads a Plain default as Holiday in season", () => {
    const picker = channelBackgroundPicker({
      channel: read("chapter", "holiday"),
      chapterDefault: { background: "plain", holiday_season: true },
      now: DECEMBER,
    });
    expect(picker.options[0]!.label).toBe("Chapter default (Holiday)");
  });

  it("marks the channel's own pick, and saves a key", () => {
    const picker = channelBackgroundPicker({
      channel: read("channel", "game-day"),
      chapterDefault: { background: "plain" },
      now: JUNE,
    });
    expect(picker.value).toBe("game-day");
    expect(picker.saved("letters")).toBe("letters");
  });

  it("holds no value until the channel's read arrives", () => {
    const picker = channelBackgroundPicker({
      channel: undefined,
      chapterDefault: undefined,
      now: JUNE,
    });
    expect(picker.value).toBeNull();
    expect(picker.options[0]!.label).toBe(CHANNEL_LOOK_WORDS.chapterDefault);
  });
});
