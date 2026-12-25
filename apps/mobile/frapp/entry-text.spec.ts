import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { fontFaceLine, type as typeRoles } from "@repo/theme/tokens";

const platform = vi.hoisted(() => ({ OS: "ios", fontScale: 1 }));
vi.mock("react-native", () => ({
  Platform: platform,
  useWindowDimensions: () => ({ fontScale: platform.fontScale }),
}));

import {
  entryPad,
  entryText,
  text,
  useEntryPad,
  useOneEntryLine,
} from "@repo/theme/phone";

/**
 * Typed words sit in the middle of their box (Paul, 2026-12-19: "Text is NOT
 * ALIGNED in any of the text boxes across the entire app"). An iPhone sets a
 * text field's words at the foot of a line taller than the face's own, where
 * it centres a `Text`'s, so a field that took a role's line height drew its
 * words low: 2 points at `body`. `entryText` and `useEntryPad` are the one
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

  it("moves more at a larger phone text size, where the line and the face are both larger", () => {
    // The largest accessibility size: the words sit 2 x 3.571 low.
    const large = entryPad("body", 12, 3.571);
    expect(large.paddingTop).toBeCloseTo(12 - 7.142);
    expect(large.paddingBottom).toBeCloseTo(12 + 7.142);
    // Less room than that: the field is moved up whole.
    expect(entryPad("body", 6, 3.571)).toEqual({
      paddingTop: 6,
      paddingBottom: 6,
      top: expect.closeTo(-7.142),
    });
  });

  it("reads the phone's text size in a field", () => {
    platform.fontScale = 1.353;
    try {
      // No hook state: the stand-in for `useWindowDimensions` is a plain read.
      expect(useEntryPad("body", 12)).toEqual(entryPad("body", 12, 1.353));
    } finally {
      platform.fontScale = 1;
    }
  });

  it("says how tall one line of it stands, at the phone's text size", () => {
    // `bodyLarge` is 16 on 22.
    expect(useOneEntryLine("bodyLarge", 7)).toBe(36);
    platform.fontScale = 2;
    try {
      expect(useOneEntryLine("bodyLarge", 7)).toBe(58);
    } finally {
      platform.fontScale = 1;
    }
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

/**
 * The source of every field in the new tree, read the way the tree is
 * written: a field is a `<TextInput` tag up to its `/>`, and the styles it
 * names are `styles.<name>` blocks of the file's `StyleSheet.create`.
 */
describe("every field in the new tree", () => {
  // The see-through field over the code's six boxes draws no words.
  const DRAWS_NO_WORDS = new Set(["ui/code-boxes.tsx"]);
  const tree = path.dirname(fileURLToPath(import.meta.url));
  // A field's opening tag, not a ref's type (`useRef<TextInput>`,
  // `RefObject<TextInput | null>`).
  const FIELD = /<TextInput(?=\s+[\w{/]|\s*$)[\s\S]*?\/>/gm;
  const fields = readdirSync(tree, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && !file.endsWith(".spec.tsx"))
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => !DRAWS_NO_WORDS.has(file))
    .flatMap((file) => {
      const source = readFileSync(path.join(tree, file), "utf8");
      return [...source.matchAll(FIELD)].map(([tag]) => ({
        file,
        source,
        tag,
        several: /\bmultiline\b/.test(tag),
        // What each style the field names is made of.
        styles: [...tag.matchAll(/\bstyles\.(\w+)/g)].map(([, name]) => {
          const block = new RegExp(
            `^  ${name}: \\{(.*\\},?$|[\\s\\S]*?^  \\},?$)`,
            "m",
          ).exec(source);
          return { name, block: block ? block[0] : "" };
        }),
      }));
    });
  const named = (field: (typeof fields)[number]) =>
    `${field.file}: ${field.styles.map((style) => style.name).join(", ")}`;

  it("is found by this check, with the styles it names", () => {
    const files = new Set(fields.map((field) => field.file));
    expect([...files].sort()).toEqual([
      "calendar/form-rows.tsx",
      "chat/composer-field.tsx",
      "minutes/minutes-editor.tsx",
      "tasks/task-form-screen.tsx",
      "ui/bar-middle.tsx",
      "ui/bar-panel.tsx",
      "ui/bullet-box.tsx",
      "ui/field.tsx",
      "ui/number-field.tsx",
      "ui/sortable.tsx",
      "ui/to-field.tsx",
      "ui/write-box.tsx",
    ]);
    for (const field of fields) {
      expect(field.styles.length, named(field)).toBeGreaterThan(0);
      for (const style of field.styles) {
        expect(style.block, `${field.file}: styles.${style.name}`).not.toBe("");
      }
    }
  });

  it("takes entryText in a style it names", () => {
    const missing = fields
      .filter(
        (field) =>
          // A field that is one line or several by a prop names both kinds.
          !field.several || /multiline=\{/.test(field.tag),
      )
      .filter(
        (field) =>
          !field.styles.some((style) => style.block.includes("entryText(")),
      );
    expect(missing.map(named)).toEqual([]);
  });

  it("never takes a role's line height (`text`) on one line", () => {
    const low = fields
      .filter((field) => !field.several)
      .filter((field) =>
        field.styles.some((style) => /\.\.\.text\(/.test(style.block)),
      );
    expect(low.map(named)).toEqual([]);
  });

  it("takes useEntryPad where it is several lines", () => {
    const missing = fields
      .filter((field) => field.several)
      .filter((field) => !/\buseEntryPad\(/.test(field.source));
    expect(missing.map(named)).toEqual([]);
  });
});
