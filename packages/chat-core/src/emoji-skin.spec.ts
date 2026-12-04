import { describe, expect, it } from "vitest";
import {
  parseSkinTone,
  takesSkinTone,
  withSkinTone,
  withoutSkinTone,
} from "./emoji-skin";

const MEDIUM = "\u{1F3FD}";
const DARK = "\u{1F3FF}";

describe("skin tones", () => {
  it("tone a hand, a person and a job", () => {
    expect(withSkinTone("\u{1F44D}️", 3)).toBe(`\u{1F44D}${MEDIUM}`);
    expect(withSkinTone("☝️", 3)).toBe(`☝${MEDIUM}`);
    // Technologist: the person takes it, the laptop doesn't.
    expect(withSkinTone("\u{1F9D1}‍\u{1F4BB}", 5)).toBe(
      `\u{1F9D1}${DARK}‍\u{1F4BB}`,
    );
  });

  it("tone both people holding hands, never the handshake between them", () => {
    expect(withSkinTone("\u{1F9D1}‍\u{1F91D}‍\u{1F9D1}", 3)).toBe(
      `\u{1F9D1}${MEDIUM}‍\u{1F91D}‍\u{1F9D1}${MEDIUM}`,
    );
    expect(withSkinTone("\u{1F91D}", 3)).toBe(`\u{1F91D}${MEDIUM}`);
  });

  it("leave alone what takes none, the default, and what is toned already", () => {
    for (const emoji of [
      "\u{1F600}",
      "\u{1F46F}",
      "\u{1F93C}‍♀️",
      "\u{1F468}‍\u{1F469}‍\u{1F467}",
      "\u{1F46A}️",
      `\u{1F44D}${DARK}`,
    ]) {
      expect(takesSkinTone(emoji), emoji).toBe(false);
      expect(withSkinTone(emoji, 3)).toBe(emoji);
    }
    expect(withSkinTone("\u{1F44D}", 0)).toBe("\u{1F44D}");
  });

  it("come off for the emoji's name", () => {
    expect(withoutSkinTone(`\u{1F44D}${MEDIUM}`)).toBe("\u{1F44D}");
  });

  it("read back only a tone", () => {
    expect(parseSkinTone("3")).toBe(3);
    expect(parseSkinTone("0")).toBe(0);
    for (const raw of [null, "", "6", "-1", "2.5", "dark"]) {
      expect(parseSkinTone(raw)).toBe(0);
    }
  });
});
