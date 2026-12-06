import { describe, expect, it } from "vitest";
import {
  CHAPTER_SEED_CORPUS,
  deriveChapterPalette,
  readChapterAccent,
} from "@repo/chapter-theme";
import {
  chatBackgroundPaintSamples,
  chatBackgroundPaints,
  chatBackgroundPhotoWorstPixelOn,
  type ChatBackgroundBuiltInKey,
} from "@repo/chat-core/chat-backgrounds";
import { AA_NORMAL, pairRatio } from "@repo/color";
import { ROLE_COLOR_PALETTE } from "@repo/validation";
import { color } from "../theme";

const ROLE_NAMES_UNDER_AA = [
  "Rose on holiday #473937 4.41",
  "Rose on hanukkah #313B55 4.46",
  "Violet on holiday #473937 4.34",
  "Violet on hanukkah #313B55 4.39",
];

/**
 * Chat backgrounds keep a message's text AA in the new look (#6851; Paul's
 * pick of 2026-12-03 on #6450 keeps backgrounds behind messages, and asks
 * for exactly this). The text colours the phone's new chat draws straight
 * on the conversation, measured against every pixel colour a built-in can
 * produce at its brightest (`chatBackgroundPaintSamples`) and against the
 * brightest pixel a photo can leave under its scrim (a pure white one). The
 * legacy look's guard is
 * `apps/web/components/chat/chat-background-contrast.spec.ts`; the paints
 * are the same, the text tokens are not.
 *
 * The text tokens are white at an alpha, so each is flattened over the
 * pixel it sits on (`pairRatio`). A chapter's own colour as text (a link, a
 * mention) varies by chapter, so it is measured for every seeded one.
 *
 * A task's pill and code typed into a message sit on a see-through fill
 * (`fillActive`) on plain. Over a paint that fill does not hold: a pill's
 * faint facts measure 3.52:1 on Holiday and an overdue one 4.21:1, and a
 * link inside code falls just under for some chapters. So over a background
 * both paint an opaque `raised` fill, as they do on the viewer's own
 * bubble, and their words are measured there.
 *
 * Two things do not clear every background, and each is pinned below so it
 * cannot widen unnoticed:
 *
 * - `textFaint` (a time, a day's line, a deleted message's words): 4.28:1 on Holiday's brightest pixel and 4.30:1 on Hanukkah's, a
 *   flake where both glows meet. Over a drawn background the conversation
 *   draws those words in `textMuted` (`OverBackgroundContext`), and
 *   `textFaint` is held only to plain, where it is drawn.
 * - A sender's name in their role's colour: Rose and Violet are a little
 *   under on those same pixels, as they are in the legacy look, which never
 *   measured them. Whether the paints dim or the name falls back is Paul's
 *   to pick (#6971); nothing here steps them up.
 *
 * Calculations from the tokens, not readings from a screen.
 */
const TEXT_OVER_ANY_BACKGROUND = {
  text: color.text,
  textMuted: color.textMuted,
  bad: color.bad,
} as const;

/** What a task's pill draws on its fill: its title, a muted one, its facts, an overdue fact. */
const TEXT_ON_A_PILL = {
  text: color.text,
  textMuted: color.textMuted,
  textFaint: color.textFaint,
  bad: color.bad,
} as const;

const ACCENT_TEXT = CHAPTER_SEED_CORPUS.map((seed) => {
  const roles = readChapterAccent(deriveChapterPalette(seed).palette);
  if (!roles) throw new Error(`No accent roles for ${seed}`);
  return [seed, roles.text] as const;
});

const ratioOn = (text: string, pixel: string, fill?: string) =>
  pairRatio({
    what: "a message",
    textToken: "text",
    text,
    on: pixel,
    stack: fill ? [pixel, fill] : [pixel],
  });

function expectAllTextAA(pixel: string, label: string) {
  const measure = (name: string, text: string) =>
    expect(ratioOn(text, pixel), `${name} on ${label}`).toBeGreaterThanOrEqual(
      AA_NORMAL,
    );
  for (const [name, text] of Object.entries(TEXT_OVER_ANY_BACKGROUND)) {
    measure(name, text);
  }
  for (const [seed, text] of ACCENT_TEXT) {
    measure(`accent text (${seed})`, text);
  }
}

describe("chat backgrounds keep the new chat's text AA", () => {
  const paints = chatBackgroundPaints(color.ground);

  it("measures every chapter colour the engine is tested on", () => {
    expect(ACCENT_TEXT.length).toBeGreaterThan(10);
  });

  for (const key of Object.keys(paints) as ChatBackgroundBuiltInKey[]) {
    it(`on the ${key} built-in`, () => {
      for (const pixel of chatBackgroundPaintSamples(paints[key])) {
        expectAllTextAA(pixel, `${key} ${pixel}`);
      }
    });
  }

  it("on a photo under its scrim, at a pure white pixel", () => {
    expectAllTextAA(chatBackgroundPhotoWorstPixelOn(color.ground), "photo");
  });
});

/** Every distinct pixel under AA for `text`, as "holiday #473937 4.28". */
function underAA(text: string, fill?: string): string[] {
  const paints = chatBackgroundPaints(color.ground);
  const pixels = [
    ...(Object.keys(paints) as ChatBackgroundBuiltInKey[]).flatMap((key) =>
      [...new Set(chatBackgroundPaintSamples(paints[key]))].map(
        (pixel) => [key as string, pixel] as const,
      ),
    ),
    ["photo", chatBackgroundPhotoWorstPixelOn(color.ground)] as const,
  ];
  return pixels
    .map(([key, pixel]) => [key, pixel, ratioOn(text, pixel, fill)] as const)
    .filter(([, , ratio]) => ratio < AA_NORMAL)
    .map(([key, pixel, ratio]) => `${key} ${pixel} ${ratio.toFixed(2)}`);
}

describe("faint text, which steps up to muted over a background", () => {
  const paints = chatBackgroundPaints(color.ground);

  it("clears AA on plain, where it is drawn", () => {
    for (const pixel of chatBackgroundPaintSamples(paints.plain)) {
      expect(ratioOn(color.textFaint, pixel)).toBeGreaterThanOrEqual(AA_NORMAL);
      expect(
        ratioOn(color.textFaint, pixel, color.fillActive),
      ).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  // If this list empties, the step-up can go (`OverBackgroundContext`).
  it("is under AA only on Holiday's and Hanukkah's brightest pixels", () => {
    expect(underAA(color.textFaint)).toEqual([
      "holiday #3C3935 4.40",
      "holiday #473937 4.28",
      "holiday #443332 4.48",
      "hanukkah #313B55 4.30",
      "hanukkah #2F3749 4.49",
    ]);
  });
});

describe("a task's pill and code over a background", () => {
  it("clears AA on the opaque fill it paints there", () => {
    for (const [name, text] of Object.entries(TEXT_ON_A_PILL)) {
      expect(ratioOn(text, color.raised), name).toBeGreaterThanOrEqual(
        AA_NORMAL,
      );
    }
  });

  it("and so does code, and a link inside it in any chapter's colour", () => {
    expect(ratioOn(color.text, color.raised)).toBeGreaterThanOrEqual(AA_NORMAL);
    for (const [seed, text] of ACCENT_TEXT) {
      expect(ratioOn(text, color.raised), seed).toBeGreaterThanOrEqual(
        AA_NORMAL,
      );
    }
  });

  // Why it is opaque. If both lists empty, the see-through fill can return.
  it("would not on a see-through fill: its facts, and an overdue one", () => {
    expect(underAA(color.textFaint, color.fillActive)).toContain(
      "holiday #473937 3.52",
    );
    expect(underAA(color.bad, color.fillActive)).toContain(
      "holiday #3C3935 4.21",
    );
  });
});

describe("a name in its role's colour", () => {
  // Known and filed (#6971): the legacy look has the same gap. When the
  // pick lands, this becomes an empty list or the fallback's own test.
  it("is under AA only for Rose and Violet, on Holiday's and Hanukkah's brightest pixel", () => {
    const under = ROLE_COLOR_PALETTE.flatMap((swatch) =>
      underAA(swatch.hex).map((line) => `${swatch.label} on ${line}`),
    );
    expect(under).toEqual(ROLE_NAMES_UNDER_AA);
  });
});
