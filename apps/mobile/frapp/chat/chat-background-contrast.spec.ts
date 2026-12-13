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
import { AA_NORMAL, pairRatio, parseHex, relativeLuminance } from "@repo/color";
import { ROLE_COLOR_PALETTE, ROLE_COLOR_SURFACES } from "@repo/validation";
import { color } from "../theme";

/**
 * Chat backgrounds keep a message's text AA in the new look (#6851; Paul's
 * pick of 2026-12-03 on #6450 keeps backgrounds behind messages, and asks
 * for exactly this), on the phone and on web's new chat
 * (`apps/web/frapp/chat/chat-background.tsx`), which draws the same tokens
 * over the same ground. The text colours the phone's new chat draws straight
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
 * A sender's name is drawn in their role's colour, so every palette colour
 * is measured too. A custom colour can be any that `isPaintableRoleColor`
 * admits, which means AA on `cardHover`; it is covered by holding every
 * pixel at or under `cardHover`'s luminance (#6971, Paul's pick of
 * 2026-12-06 to dim Holiday and Hanukkah rather than drop the colour).
 *
 * A task's pill and code typed into a message sit on a see-through fill
 * (`fillActive`) on plain. Over a paint that fill does not hold: a pill's
 * faint facts measure 3.85:1 on Holiday's brightest pixel, and a link inside
 * code falls just under for some chapters. So over a background both paint
 * an opaque `raised` fill, as they do on the viewer's own bubble, and their
 * words are measured there.
 *
 * Calculations from the tokens, not readings from a screen.
 */
const TEXT_OVER_ANY_BACKGROUND = {
  text: color.text,
  textMuted: color.textMuted,
  textFaint: color.textFaint,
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
  for (const swatch of ROLE_COLOR_PALETTE) {
    measure(`a ${swatch.label} name`, swatch.hex);
  }
}

const luminance = (hex: string) => relativeLuminance(parseHex(hex)!);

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

  it("no brighter than cardHover anywhere, so a custom role colour stays AA", () => {
    const ceiling = luminance(ROLE_COLOR_SURFACES.cardHover);
    const pixels = [
      ...(Object.keys(paints) as ChatBackgroundBuiltInKey[]).flatMap((key) =>
        chatBackgroundPaintSamples(paints[key]),
      ),
      chatBackgroundPhotoWorstPixelOn(color.ground),
    ];
    for (const pixel of pixels) {
      expect(luminance(pixel), pixel).toBeLessThanOrEqual(ceiling);
    }
  });
});

/** Every distinct pixel under AA for `text`, as "holiday #36322E 3.85". */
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

  // Why each is opaque. If both lists empty, the see-through fill can
  // return: a pill's faint facts, and a chapter-coloured link inside code.
  it("would not on a see-through fill: a pill's faint facts, a link in code", () => {
    expect(underAA(color.textFaint, color.fillActive)).toContain(
      "holiday #36322E 3.85",
    );
    expect(
      ACCENT_TEXT.flatMap(([, text]) => underAA(text, color.fillActive)),
    ).not.toEqual([]);
  });
});

describe("a task's pill and code on plain", () => {
  it("clears AA on the see-through fill it keeps there", () => {
    const paints = chatBackgroundPaints(color.ground);
    for (const pixel of chatBackgroundPaintSamples(paints.plain)) {
      for (const [name, text] of Object.entries(TEXT_ON_A_PILL)) {
        expect(
          ratioOn(text, pixel, color.fillActive),
          name,
        ).toBeGreaterThanOrEqual(AA_NORMAL);
      }
    }
  });
});
