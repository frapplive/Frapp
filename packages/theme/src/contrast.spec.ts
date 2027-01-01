import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  AA_NORMAL,
  contrastRatio,
  flattenPaints,
  paintOver,
  parseHex,
  type Paint,
} from "@repo/color";
import { CHAPTER_SEED_CORPUS, deriveChapterPalette } from "@repo/chapter-theme";
import { ROLE_COLOR_PALETTE, ROLE_COLOR_SURFACES } from "@repo/validation";
import { describe, expect, it } from "vitest";

import { signetDarkTokens } from "./signet";
import { color } from "./tokens";

/**
 * The contrast no single screen owns. Which text a screen draws on what is
 * that screen's own list (`contrast-pairs.ts` in each app); these are the
 * pairs that change with a chapter's color, and the ones the error pages and
 * the old button still paint from `signet.css`.
 */

const { surface, semantic, text } = signetDarkTokens.color;
/** Every text tone but the disabled one, which is meant to recede. */
const readable = Object.entries(text).filter(([name]) => name !== "disabled");

/** How `paint` reads on a stack of surfaces, bottom first. */
function ratio(paint: Paint, ...stack: Paint[]): number {
  const under = flattenPaints(stack);
  return contrastRatio(paintOver(paint, under), under);
}

const css = readFileSync(
  fileURLToPath(new URL("./signet.css", import.meta.url)),
  "utf8",
);
/** A value only `signet.css` holds. */
function shipped(token: string): string {
  const value = new RegExp(`^\\s*${token}:\\s*([^;]+);`, "m").exec(css)?.[1];
  if (!value) throw new Error(`signet.css has no ${token}`);
  return value;
}
const CARD_HOVER = shipped("--card-hover");

/** The least rise over a surface that reads as a hover. */
const PERCEPTIBLE = 1.15;
/** The least a surface may rise over the one under it (foundations §2). */
const LADDER_STEP_FLOOR = 1.075;

describe("a message that mentions you, on every chapter's tint", () => {
  const tints = CHAPTER_SEED_CORPUS.map(
    (seed) =>
      [seed, deriveChapterPalette(seed).palette["--accent-subtle-bg"]] as const,
  );

  it.each(ROLE_COLOR_PALETTE.map((swatch) => [swatch.label, swatch.hex]))(
    "keeps its author's name readable in %s",
    (_label, hex) => {
      for (const [seed, tint] of tints) {
        expect(ratio(hex, tint), `${seed} (${tint})`).toBeGreaterThanOrEqual(
          AA_NORMAL,
        );
      }
    },
  );

  it.each([
    ["words", color.text],
    ["time", color.textMuted],
  ] as const)("keeps its %s readable", (_what, paint: Paint) => {
    for (const [seed, tint] of tints) {
      expect(ratio(paint, tint), `${seed} (${tint})`).toBeGreaterThanOrEqual(
        AA_NORMAL,
      );
    }
  });
});

describe("a role's color on the surfaces a name sits on", () => {
  it("is checked against the surfaces that ship", () => {
    // `@repo/validation` runs in the API, so it restates them.
    expect(ROLE_COLOR_SURFACES).toEqual({ ...surface, cardHover: CARD_HOVER });
  });

  it.each(ROLE_COLOR_PALETTE.map((swatch) => [swatch.label, swatch.hex]))(
    "%s reads on every one at rest",
    (_label, hex) => {
      for (const [name, step] of Object.entries(surface)) {
        expect(ratio(hex, step), name).toBeGreaterThanOrEqual(AA_NORMAL);
      }
    },
  );
});

describe("the surface ladder", () => {
  it("rises by a step that shows, every time", () => {
    const steps = Object.entries(surface);
    for (const [i, [name, step]] of steps.slice(1).entries()) {
      expect(ratio(step, steps[i]![1]), name).toBeGreaterThanOrEqual(
        LADDER_STEP_FLOOR,
      );
    }
  });
});

describe("--card-hover, the hover of the error pages' button", () => {
  it("is the first step above --popover that shows, in its hue", () => {
    const { r, g, b } = parseHex(surface.popover)!;
    const lift = (n: number) =>
      "#" +
      [r + n, g + n, b + n]
        .map((channel) => channel.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();
    let n = 0;
    while (ratio(lift(n), surface.popover) < PERCEPTIBLE) n += 1;
    expect(CARD_HOVER).toBe(lift(n));
  });

  it.each(Object.entries(surface))("shows on %s", (_name, step) => {
    expect(ratio(CARD_HOVER, step)).toBeGreaterThanOrEqual(PERCEPTIBLE);
  });

  it.each(readable)("keeps %s text readable", (_name, tone) => {
    expect(ratio(tone, CARD_HOVER)).toBeGreaterThanOrEqual(AA_NORMAL);
  });
});

describe("a status label on its own tint", () => {
  it.each([
    ["--success-tint", semantic.success],
    ["--warning-tint", semantic.warning],
    ["--destructive-tint", semantic.destructiveText],
    ["--destructive-tint-hover", semantic.destructiveText],
    ["--info-tint", semantic.infoText],
  ] as const)("%s reads on every surface", (token, label) => {
    for (const [name, step] of Object.entries(surface)) {
      expect(ratio(label, step, shipped(token)), name).toBeGreaterThanOrEqual(
        AA_NORMAL,
      );
    }
  });
});
