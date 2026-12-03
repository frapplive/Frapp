import { describe, expect, it } from "vitest";
import { EMOJI_GROUPS } from "./emoji-data";
import {
  emojiImageName,
  emojiImagePath,
  hasEmoji,
  splitEmoji,
} from "./emoji-image";

describe("emojiImageName", () => {
  it("names an image by its code points, without variation selectors", () => {
    expect(emojiImageName("😀")).toBe("1f600");
    expect(emojiImageName("❤️")).toBe("2764");
    expect(emojiImageName("❤")).toBe("2764");
    expect(emojiImageName("1️⃣")).toBe("31-20e3");
    expect(emojiImageName("👍🏽")).toBe("1f44d-1f3fd");
    expect(emojiImageName("🇺🇸")).toBe("1f1fa-1f1f8");
    expect(emojiImageName("👨‍👩‍👧")).toBe("1f468-200d-1f469-200d-1f467");
  });

  it("serves it from the versioned folder", () => {
    expect(emojiImagePath("😀")).toBe("/emoji/16.0.0/1f600.png");
    expect(emojiImagePath("😀", "https://app.example")).toBe(
      "https://app.example/emoji/16.0.0/1f600.png",
    );
  });
});

describe("splitEmoji", () => {
  it("cuts the emoji out of the words, and joins back to the same text", () => {
    const text = "great job 🎉🎉 see you at 7 👍🏽!";
    const parts = splitEmoji(text);
    expect(parts).toEqual([
      { kind: "text", text: "great job " },
      { kind: "emoji", emoji: "🎉" },
      { kind: "emoji", emoji: "🎉" },
      { kind: "text", text: " see you at 7 " },
      { kind: "emoji", emoji: "👍🏽" },
      { kind: "text", text: "!" },
    ]);
    expect(
      parts.map((p) => (p.kind === "text" ? p.text : p.emoji)).join(""),
    ).toBe(text);
  });

  it("keeps a family, a flag, a keycap and a tag flag whole", () => {
    for (const emoji of ["👨‍👩‍👧", "🇨🇦", "#️⃣", "🏴󠁧󠁢󠁥󠁮󠁧󠁿", "🏳️‍🌈"]) {
      expect(splitEmoji(`a${emoji}b`)).toEqual([
        { kind: "text", text: "a" },
        { kind: "emoji", emoji },
        { kind: "text", text: "b" },
      ]);
    }
  });

  it("leaves the symbols every system draws as text as text", () => {
    expect(hasEmoji("© 2026 Frapp™, A ↔ B, 100%, #1")).toBe(false);
    expect(hasEmoji("©️")).toBe(true);
    expect(hasEmoji("☺︎")).toBe(false);
  });

  it("finds every emoji the picker offers as one emoji", () => {
    for (const group of EMOJI_GROUPS) {
      for (const entry of group.entries) {
        const emoji = entry.slice(0, entry.indexOf("|"));
        expect(splitEmoji(emoji), emoji).toEqual([{ kind: "emoji", emoji }]);
      }
    }
  });
});
