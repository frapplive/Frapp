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
import { color } from "../theme";

/**
 * Chat backgrounds keep a message's text AA in the new look (#6851; Paul's
 * pick of 2026-12-03 on #6450 keeps backgrounds behind messages, and asks
 * for exactly this). Every text colour the phone's new chat draws straight
 * on the conversation, measured against every pixel colour a built-in can
 * produce at its brightest (`chatBackgroundPaintSamples`) and against the
 * brightest pixel a photo can leave under its scrim (a pure white one), so
 * no pick and no upload can dim the words. The legacy look's guard is
 * `apps/web/components/chat/chat-background-contrast.spec.ts`; the paints
 * are the same, the text tokens are not.
 *
 * The text tokens are white at an alpha, so each is flattened over the
 * pixel it sits on (`pairRatio`). A chapter's own colour as text (a link, a
 * mention) varies by chapter, so it is measured for every seeded one.
 *
 * `textFaint` (a time, a day's line, a deleted message's words) is the one
 * colour that does not clear every background: 4.28:1 on Holiday's brightest
 * pixel and 4.30:1 on Hanukkah's, a flake where both glows meet. So over a
 * drawn background the conversation draws those words in `textMuted`
 * (`RowKit.overBackground`), and `textFaint` is held only to plain, where it
 * is drawn. The second half keeps that honest: it fails if `textFaint` comes
 * to clear everything (the step-up can then go) and names the pixels that
 * need it.
 *
 * Calculations from the tokens, not readings from a screen.
 */
const TEXT_OVER_ANY_BACKGROUND = {
  text: color.text,
  textMuted: color.textMuted,
  bad: color.bad,
} as const;

const ACCENT_TEXT = CHAPTER_SEED_CORPUS.map((seed) => {
  const roles = readChapterAccent(deriveChapterPalette(seed).palette);
  if (!roles) throw new Error(`No accent roles for ${seed}`);
  return [seed, roles.text] as const;
});

const ratioOn = (text: string, pixel: string) =>
  pairRatio({
    what: "a message",
    textToken: "text",
    text,
    on: pixel,
    stack: [pixel],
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

describe("faint text, which steps up to muted over a background", () => {
  const paints = chatBackgroundPaints(color.ground);

  it("clears AA on plain, where it is drawn", () => {
    for (const pixel of chatBackgroundPaintSamples(paints.plain)) {
      expect(ratioOn(color.textFaint, pixel)).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  it("is under AA only on Holiday's and Hanukkah's brightest pixels", () => {
    const under = (Object.keys(paints) as ChatBackgroundBuiltInKey[]).flatMap(
      (key) =>
        [...new Set(chatBackgroundPaintSamples(paints[key]))]
          .filter((pixel) => ratioOn(color.textFaint, pixel) < AA_NORMAL)
          .map((pixel) => `${key} ${pixel}`),
    );
    expect(under).toEqual([
      "holiday #3C3935",
      "holiday #473937",
      "holiday #443332",
      "hanukkah #313B55",
      "hanukkah #2F3749",
    ]);
  });
});
