import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { EMOJI_GROUPS } from "@repo/chat-core/emoji-data";
import {
  NOTO_EMOJI_VERSION,
  emojiImageName,
} from "@repo/chat-core/emoji-image";
import {
  SKIN_TONES,
  takesSkinTone,
  withSkinTone,
} from "@repo/chat-core/emoji-skin";
import {
  emojiImages,
  imageName,
  notoEmojiVersion,
} from "./copy-emoji-images.mjs";

/**
 * The build copies Noto's images under the names the app asks for
 * (#6735): the two sides are written in two places, so these hold them
 * to one rule.
 */
const images = emojiImages() as Map<string, string>;

describe("copy-emoji-images", () => {
  it("copies the version the app asks for", () => {
    expect(notoEmojiVersion).toBe(NOTO_EMOJI_VERSION);
  });

  it("names each file as the app does", () => {
    for (const [name, file] of images) {
      const emoji = String.fromCodePoint(
        ...file
          .replace(/\.png$/, "")
          .split("-")
          .map((point) => Number.parseInt(point, 16)),
      );
      expect(emojiImageName(emoji), file).toBe(name);
      expect(imageName(file.replace(/\.png$/, "")), file).toBe(name);
    }
  });

  it("has an image for every emoji the picker offers", () => {
    const missing = EMOJI_GROUPS.flatMap((group) =>
      group.entries
        .map((entry) => entry.slice(0, entry.indexOf("|")))
        .filter((emoji) => !images.has(emojiImageName(emoji))),
    );
    expect(missing).toEqual([]);
  });

  it("tones exactly the emoji Noto draws in tones, as Noto draws them", () => {
    const require = createRequire(import.meta.url);
    const entries = JSON.parse(
      readFileSync(require.resolve("emoji-datasource-google/emoji.json"), "utf8"),
    ) as { unified: string; skin_variations?: Record<string, unknown> }[];
    const toned = new Set(
      entries
        .filter((entry) => entry.skin_variations)
        .map((entry) => imageName(entry.unified)),
    );
    const wrong: string[] = [];
    for (const group of EMOJI_GROUPS) {
      for (const entry of group.entries) {
        const emoji = entry.slice(0, entry.indexOf("|"));
        const name = emojiImageName(emoji);
        if (takesSkinTone(emoji) !== toned.has(name)) wrong.push(emoji);
        for (const tone of SKIN_TONES) {
          if (!images.has(emojiImageName(withSkinTone(emoji, tone)))) {
            wrong.push(`${emoji} in tone ${tone}`);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
