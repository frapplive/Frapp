import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AA_NORMAL, pairRatio } from "@repo/color";
import {
  PHONE_CONTRAST_EXEMPT,
  PHONE_CONTRAST_PAIRS,
  type PhoneContrastPair,
} from "./contrast-pairs";
import { CONVERSATION_ON_WASH_FILES, ON_GLASS_FILES } from "./on-wash";

/**
 * #6679: the phone's text over the wash and over glass clears 4.5:1,
 * measured with the same compositing as web's list (`@repo/color`). The
 * second half keeps the list from going stale: every `text*` color a
 * `frapp/ui` component or a shared look (`packages/ui`) names is measured here
 * or exempt with its reason.
 */
const label = (pair: PhoneContrastPair) =>
  `${pair.what}: ${pair.textToken} on ${pair.on}`;

describe("the phone's text over the wash and over glass clears 4.5:1", () => {
  it("has pairs to measure", () => {
    expect(PHONE_CONTRAST_PAIRS.length).toBeGreaterThan(20);
  });

  it.each([
    "the wash, the top of the wash",
    "blur glass, over mid-grey content",
    "tinted glass, over light content",
  ])("measures text on %s", (surface) => {
    expect(PHONE_CONTRAST_PAIRS.some((pair) => pair.on === surface)).toBe(true);
  });

  it.each(PHONE_CONTRAST_PAIRS.map((pair) => [label(pair), pair] as const))(
    "%s",
    (_, pair) => {
      expect(pairRatio(pair)).toBeGreaterThanOrEqual(AA_NORMAL);
    },
  );

  // Blurred glass over near-white content measures 2.5:1 for a tab's label
  // before the system dims anything; only a real phone can say what it
  // reads at (#3545).
  it.todo("a tab's label on blurred glass over near-white content (#3545)");
});

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(file);
    return /\.tsx?$/.test(entry.name) &&
      !/\.spec\.tsx?$/.test(entry.name) &&
      entry.name !== "contrast-pairs.ts"
      ? [file]
      : [];
  });
}

const SHARED = path.join(__dirname, "../../../../packages/ui/src");

function textColoursUsed(): Map<string, string> {
  const used = new Map<string, string>();
  for (const file of sources(SHARED)) {
    if (!file.endsWith(".look.ts")) continue;
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/color: "(text[A-Za-z]*)"/g)) {
      const name = match[1] ?? "";
      if (!used.has(name)) used.set(name, path.basename(file));
    }
  }
  for (const file of sources(__dirname)) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/\bcolor\.(text[A-Za-z]*)\b/g)) {
      const name = match[1] ?? "";
      if (!used.has(name)) used.set(name, path.basename(file));
    }
  }
  return used;
}

describe("every text colour a phone component uses is measured", () => {
  const measured = new Set<string>(
    PHONE_CONTRAST_PAIRS.map((pair) => pair.textToken),
  );
  const used = textColoursUsed();

  it("finds the components' text colours", () => {
    expect(used.has("text")).toBe(true);
    expect(used.has("textMuted")).toBe(true);
  });

  it.each([...used])("color.%s (first in %s)", (name) => {
    expect(
      measured.has(name) || name in PHONE_CONTRAST_EXEMPT,
      `color.${name} is drawn but no pair in contrast-pairs.ts measures it. ` +
        "Add the pair it is read on, or exempt it with its reason.",
    ).toBe(true);
  });

  it.each(Object.keys(PHONE_CONTRAST_EXEMPT))(
    "the exempt colour %s is still used",
    (name) => {
      expect(used.has(name)).toBe(true);
    },
  );
});

// #6909: a conversation's words sit straight on its wash, where faint text
// measures under 4.5:1. The files that draw there name no `textFaint`.
describe("a conversation's words on the wash are never faint", () => {
  it.each(CONVERSATION_ON_WASH_FILES)("%s", (file) => {
    const source = readFileSync(path.join(__dirname, "..", file), "utf8");
    expect(
      source.match(/\bcolor\.textFaint\b/g) ?? [],
      `${file} draws on the conversation's wash: use CONVERSATION_QUIET_INK (on-wash.ts) or a solid surface.`,
    ).toEqual([]);
  });
});

// #8087: the composer floats on glass, where faint text measures 3.48:1 on
// blurred glass over mid-grey content. The files that draw there name no
// `textFaint`.
describe("words on a floating bar's glass are never faint", () => {
  it.each(ON_GLASS_FILES)("%s", (file) => {
    const source = readFileSync(path.join(__dirname, "..", file), "utf8");
    expect(
      source.match(/\bcolor\.textFaint\b/g) ?? [],
      `${file} draws on glass: use DROP_QUIET_INK (on-wash.ts) or a solid surface.`,
    ).toEqual([]);
  });
});
