import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fontFaceLine, type as typeRoles } from "@repo/theme/tokens";

const platform = vi.hoisted(() => ({ OS: "ios" }));
vi.mock("react-native", () => ({ Platform: platform }));

import { entryPad, entryText, text } from "./theme";

/**
 * Typed words sit in the middle of their box (Paul, 2026-12-19: "Text is NOT
 * ALIGNED in any of the text boxes across the entire app"). An iPhone sets a
 * text field's words at the foot of a line taller than the face's own, where
 * it centres a `Text`'s, so a field that took a role's line height drew its
 * words low: 2 points at `body`. `entryText` and `entryPad` are the one
 * place that is put right, and every field takes its type from them.
 */
const onAndroid = <T>(read: () => T): T => {
  platform.OS = "android";
  try {
    return read();
  } finally {
    platform.OS = "ios";
  }
};

/** A face's own line over its size, from the font file's `hhea` table. */
function faceLine(file: string): number {
  const font = readFileSync(file);
  const tables = font.readUInt16BE(4);
  const table = (tag: string) => {
    for (let at = 0; at < tables; at++) {
      const entry = 12 + at * 16;
      if (font.toString("latin1", entry, entry + 4) === tag) {
        return font.readUInt32BE(entry + 8);
      }
    }
    throw new Error(`${file} has no ${tag} table`);
  };
  const hhea = table("hhea");
  const ascender = font.readInt16BE(hhea + 4);
  const descender = font.readInt16BE(hhea + 6);
  const gap = font.readInt16BE(hhea + 8);
  const unitsPerEm = font.readUInt16BE(table("head") + 18);
  return (ascender - descender + gap) / unitsPerEm;
}

describe("the face's own line", () => {
  it("is what every Figtree face the phone ships measures", () => {
    const fonts = path.dirname(
      createRequire(import.meta.url).resolve(
        "@expo-google-fonts/figtree/package.json",
      ),
    );
    for (const face of [
      "300Light",
      "400Regular",
      "400Regular_Italic",
      "500Medium",
      "600SemiBold",
      "700Bold",
      "700Bold_Italic",
    ]) {
      expect(faceLine(path.join(fonts, face, `Figtree_${face}.ttf`))).toBe(
        fontFaceLine,
      );
    }
  });
});

describe("a field of one line", () => {
  it("takes no line height on an iPhone, and stands a line tall at least", () => {
    for (const role of Object.keys(typeRoles) as (keyof typeof typeRoles)[]) {
      const entry = entryText(role);
      expect(entry).not.toHaveProperty("lineHeight");
      expect(entry.minHeight).toBe(typeRoles[role].lineHeight);
      expect(entry.fontSize).toBe(text(role).fontSize);
      expect(entry.fontFamily).toBe(text(role).fontFamily);
      expect(entry.letterSpacing).toBe(text(role).letterSpacing);
    }
  });

  it("keeps the weight a line names", () => {
    expect(entryText("title", "semibold").fontFamily).toBe(
      text("title", "semibold").fontFamily,
    );
  });

  it("is the role as it stands on Android, which centres the line itself", () => {
    expect(onAndroid(() => entryText("body"))).toEqual(text("body"));
  });
});

describe("a field of several lines", () => {
  it("moves the room an iPhone leaves over its words to under them", () => {
    // `body` is 15 on 22: the face's own line is 18, so the words sit 2 low.
    const { paddingTop, paddingBottom, top } = entryPad("body", 12);
    expect(paddingTop).toBeCloseTo(10);
    expect(paddingBottom).toBeCloseTo(14);
    expect(top).toBeUndefined();
  });

  it("never changes how tall the field is", () => {
    for (const role of Object.keys(typeRoles) as (keyof typeof typeRoles)[]) {
      const { paddingTop, paddingBottom } = entryPad(role, 12);
      expect((paddingTop as number) + (paddingBottom as number)).toBeCloseTo(
        24,
      );
      expect(paddingTop as number).toBeGreaterThanOrEqual(0);
    }
  });

  it("moves a field with no room of its own up whole", () => {
    const pad = entryPad("body");
    expect(pad.paddingTop).toBe(0);
    expect(pad.paddingBottom).toBe(0);
    expect(pad.top).toBeCloseTo(-2);
  });

  it("is the room as asked for on Android", () => {
    expect(onAndroid(() => entryPad("body", 12))).toEqual({
      paddingTop: 12,
      paddingBottom: 12,
    });
    expect(onAndroid(() => entryPad("body"))).toEqual({
      paddingTop: 0,
      paddingBottom: 0,
    });
  });
});

describe("every field in the new tree", () => {
  // The see-through field over the code's six boxes draws no words.
  const DRAWS_NO_WORDS = new Set(["ui/code-boxes.tsx"]);
  const tree = path.dirname(new URL(import.meta.url).pathname);
  const screens = readdirSync(tree, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && !file.endsWith(".spec.tsx"))
    .map((file) => file.split(path.sep).join("/"))
    // A field's opening tag, not a ref's type (`useRef<TextInput>`).
    .filter((file) =>
      /^\s*<TextInput\s*$/m.test(readFileSync(path.join(tree, file), "utf8")),
    );

  it("is found by this check", () => {
    expect(screens).toContain("ui/field.tsx");
    expect(screens).toContain("chat/composer.tsx");
  });

  it("takes its type from entryText or its room from entryPad", () => {
    const missing = screens.filter((file) => {
      if (DRAWS_NO_WORDS.has(file)) return false;
      const source = readFileSync(path.join(tree, file), "utf8");
      return !/\bentry(Text|Pad)\(/.test(source);
    });
    expect(missing).toEqual([]);
  });
});
