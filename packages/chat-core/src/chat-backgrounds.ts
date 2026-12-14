/**
 * How each built-in chat background looks (#3973), as data every renderer
 * reads: web turns it into CSS (`./chat-background-css`) and the phone into
 * SVG, in the legacy chat (`components/chat/chat-background.tsx` in each app)
 * and in the new look's (`frapp/chat/chat-background.tsx` in each app). The values come from
 * the chat concept page's backgrounds (Plain, Gold glow, Midnight, Game day,
 * Letters), and Holiday (#6149), which a channel that follows a Plain chapter
 * default shows from Dec 1 to 26 unless an officer turned the season off
 * (`withHolidaySeason` in `@repo/validation`), and Hanukkah's blue and silver
 * (#6521), which chapter Holiday draws on Hanukkah's dates (`withHanukkah`);
 * the keys are `CHAT_BACKGROUND_BUILT_INS` in `@repo/validation`.
 *
 * Here and not in `@repo/theme` since #6851: all of that package but its
 * tokens is fenced from the new tree (`spec/ui/cutover.md` § The fence), and
 * a background is something a chapter picked, not a look's chrome, so both
 * looks draw the same paints. Two values do belong to a look, and each is
 * handed in as `ground`, the colour of that look's window: Plain's base, and
 * the colour of the scrim over a photo. `@repo/theme/chat-backgrounds` binds
 * them to the legacy look's ground; the new tree passes its own.
 *
 * Every one is dark, because both looks are dark-only and a thread's text
 * tokens are tuned for a dark ground. Each look has an AA guard that measures
 * its text tokens against every pixel colour a background can produce
 * (`chatBackgroundPaintSamples`), so a new or brighter background fails there
 * rather than on a member's screen:
 * `apps/web/components/chat/chat-background-contrast.spec.ts` for the legacy
 * look and `apps/mobile/frapp/chat/chat-background-contrast.spec.ts` for the
 * new one.
 */
import { mixHex } from "@repo/color";

export type ChatBackgroundBuiltInKey =
  | "plain"
  | "gold-glow"
  | "midnight"
  | "game-day"
  | "letters"
  | "holiday"
  /**
   * Not a stored key or a picker swatch: what chapter Holiday draws on
   * Hanukkah's dates (#6521; `withHanukkah` in `@repo/validation`).
   */
  | "hanukkah";

export type ChatBackgroundLayer =
  /** A full-bleed gradient of opaque stops, at `angle` degrees (CSS convention). */
  | {
      kind: "linear";
      angle: number;
      stops: readonly { offset: number; color: string }[];
    }
  /**
   * A soft glow: `color` at `alpha` at the centre, fading to nothing at
   * `fade` of the radius. Centre and radii are fractions of the box.
   */
  | {
      kind: "radial";
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      color: string;
      alpha: number;
      fade: number;
    }
  /** Horizontal bands of two alternating colours, each `height` px tall. */
  | { kind: "bands"; height: number; colors: readonly [string, string] }
  /** A thin rule every `every` px, `thickness` px tall. */
  | {
      kind: "rules";
      every: number;
      thickness: number;
      color: string;
      alpha: number;
    }
  /**
   * The chapter's letters as a faint repeating tile: written twice on it,
   * at each of `marks` (the text's start and baseline, in px), the first at
   * `alphas[0]` and the second at `alphas[1]`, `tracking` px between
   * letters, in {@link CHAT_BACKGROUND_LETTERS_FACE}.
   * The new look's renderer reads `marks` and `tracking`; the two legacy
   * renderers keep the same numbers written out, and go at the sweep.
   */
  | {
      kind: "letters";
      width: number;
      height: number;
      fontSize: number;
      tracking: number;
      marks: readonly [{ x: number; y: number }, { x: number; y: number }];
      color: string;
      alphas: readonly [number, number];
    }
  /**
   * Snow: round flakes on a square `tile` px wide, repeated. In a thread it
   * drifts down one tile every `fallSeconds`, slowly enough to sit behind
   * the reading; it holds still under reduced motion, and in a swatch.
   */
  | {
      kind: "snow";
      tile: number;
      flakes: readonly { x: number; y: number; r: number }[];
      color: string;
      alpha: number;
      fallSeconds: number;
    };

export interface ChatBackgroundPaint {
  /** The colour under every layer. */
  base: string;
  layers: readonly ChatBackgroundLayer[];
}

/**
 * The face the Letters background is set in: a serif every phone and
 * browser carries, so the letters read as a crest's, not as interface text.
 */
export const CHAT_BACKGROUND_LETTERS_FACE = "Georgia";

const GOLD = "#DDB844";
const CRANBERRY = "#C4283F";
const SILVER = "#C9D3E0";

/**
 * Holiday's flakes on its 160px tile: sixteen, from 1 to 2.2px, spread so no
 * two clump and the repeat doesn't read as a grid.
 */
const SNOW_FLAKES = [
  { x: 12, y: 18, r: 1.6 },
  { x: 47, y: 6, r: 1 },
  { x: 83, y: 27, r: 2.2 },
  { x: 128, y: 11, r: 1.3 },
  { x: 150, y: 44, r: 1 },
  { x: 29, y: 58, r: 1.2 },
  { x: 66, y: 71, r: 1.8 },
  { x: 109, y: 62, r: 1 },
  { x: 140, y: 88, r: 1.6 },
  { x: 8, y: 97, r: 1 },
  { x: 44, y: 113, r: 2 },
  { x: 92, y: 104, r: 1.2 },
  { x: 121, y: 131, r: 1.4 },
  { x: 21, y: 142, r: 1.1 },
  { x: 71, y: 150, r: 1.5 },
  { x: 154, y: 151, r: 1 },
] as const;

/**
 * Every built-in but Plain: its colours are its own, the same in both looks.
 */
const PICKED_PAINTS: Record<
  Exclude<ChatBackgroundBuiltInKey, "plain">,
  ChatBackgroundPaint
> = {
  "gold-glow": {
    base: "#0B0A08",
    // The concept page's top glow was 0.20; where the two glows meet that put
    // the legacy look's `muted` text at 4.33:1, so it is 0.16 here (the AA guard measures it).
    layers: [
      {
        kind: "radial",
        cx: 0.85,
        cy: 0,
        rx: 1.2,
        ry: 0.7,
        color: GOLD,
        alpha: 0.16,
        fade: 0.6,
      },
      {
        kind: "radial",
        cx: 0,
        cy: 1,
        rx: 0.8,
        ry: 0.6,
        color: GOLD,
        alpha: 0.08,
        fade: 0.6,
      },
    ],
  },
  midnight: {
    base: "#07080C",
    layers: [
      {
        kind: "linear",
        angle: 170,
        stops: [
          { offset: 0, color: "#0F1730" },
          { offset: 0.45, color: "#0B0F1D" },
          { offset: 1, color: "#07080C" },
        ],
      },
    ],
  },
  "game-day": {
    base: "#0E1A10",
    layers: [
      { kind: "bands", height: 60, colors: ["#0E1A10", "#0C170E"] },
      {
        kind: "rules",
        every: 120,
        thickness: 2,
        color: "#FFFFFF",
        alpha: 0.07,
      },
    ],
  },
  letters: {
    base: "#0C0C0C",
    layers: [
      {
        kind: "letters",
        width: 150,
        height: 96,
        fontSize: 30,
        tracking: 2,
        marks: [
          { x: 10, y: 40 },
          { x: 85, y: 88 },
        ],
        color: GOLD,
        alphas: [0.05, 0.035],
      },
    ],
  },
  // Deep evergreen, a soft cranberry glow from the top right and a fainter
  // one from the bottom left, and light snow (#6149). A flake at its peak, on
  // both glows on the gradient's top stop, is the brightest pixel. Every
  // built-in keeps that pixel no brighter than `cardHover`, the brightest
  // surface a role's colour must read on (`ROLE_COLOR_SURFACES` in
  // `@repo/validation`), so a sender's name stays AA in any colour a role can
  // wear (#6971, Paul's pick of 2026-12-06). Snow at 0.10 and glows at
  // 0.13/0.08 put Rose at 4.41:1 and Violet at 4.34:1 there; at 0.07 and
  // 0.09/0.055 they measure 5.09:1 and 5.01:1 (the paints' spec and both
  // looks' AA guards measure it).
  holiday: {
    base: "#07130D",
    layers: [
      {
        kind: "linear",
        angle: 170,
        stops: [
          { offset: 0, color: "#0E2219" },
          { offset: 0.5, color: "#0A1912" },
          { offset: 1, color: "#07130D" },
        ],
      },
      {
        kind: "radial",
        cx: 0.9,
        cy: 0,
        rx: 1.1,
        ry: 0.7,
        color: CRANBERRY,
        alpha: 0.09,
        fade: 0.6,
      },
      {
        kind: "radial",
        cx: 0,
        cy: 1,
        rx: 0.8,
        ry: 0.5,
        color: CRANBERRY,
        alpha: 0.055,
        fade: 0.6,
      },
      {
        kind: "snow",
        tile: 160,
        flakes: SNOW_FLAKES,
        color: "#FFFFFF",
        alpha: 0.07,
        fallSeconds: 24,
      },
    ],
  },
  // Hanukkah (#6521): Holiday's layout in deep blue, a soft silver glow from
  // the top right and a fainter one from the bottom left, and the same light
  // snow, falling the same way. Silver is far brighter than cranberry, so its
  // glows are fainter than Holiday's. Held to the same `cardHover` ceiling on
  // its brightest pixel (a flake on both glows on the top stop; #6971): snow
  // at 0.10 and glows at 0.05/0.03 put Rose at 4.46:1 and Violet at 4.39:1
  // there; at 0.07 and 0.035/0.021 they measure 5.17:1 and 5.09:1.
  hanukkah: {
    base: "#060B1A",
    layers: [
      {
        kind: "linear",
        angle: 170,
        stops: [
          { offset: 0, color: "#0C1734" },
          { offset: 0.5, color: "#091127" },
          { offset: 1, color: "#060B1A" },
        ],
      },
      {
        kind: "radial",
        cx: 0.9,
        cy: 0,
        rx: 1.1,
        ry: 0.7,
        color: SILVER,
        alpha: 0.035,
        fade: 0.6,
      },
      {
        kind: "radial",
        cx: 0,
        cy: 1,
        rx: 0.8,
        ry: 0.5,
        color: SILVER,
        alpha: 0.021,
        fade: 0.6,
      },
      {
        kind: "snow",
        tile: 160,
        flakes: SNOW_FLAKES,
        color: "#FFFFFF",
        alpha: 0.07,
        fallSeconds: 24,
      },
    ],
  },
};

/**
 * Every built-in's paint in one look. `ground` is that look's window colour,
 * which is all Plain is.
 */
export function chatBackgroundPaints(
  ground: string,
): Record<ChatBackgroundBuiltInKey, ChatBackgroundPaint> {
  return { plain: { base: ground, layers: [] }, ...PICKED_PAINTS };
}

/**
 * A photo background sits under the look's own ground at this opacity, and
 * blurred. The opacity is chosen for the worst pixel a photo can hold, pure
 * white, so every text token stays AA whatever was uploaded; each look's
 * guard proves it. It reads as a tint of the photo, which is the point: the
 * messages are the content (#3826).
 */
export const CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA = 0.88;
export const CHAT_BACKGROUND_PHOTO_BLUR_PX = 24;

/**
 * Every pixel colour a background can produce at its brightest, for the AA
 * guard. Glows are stacked at full strength over every colour under them
 * (their peaks could overlap, and could sit on a gradient's brightest stop),
 * and a rule, a letter or a flake is laid over everything beneath it.
 */
export function chatBackgroundPaintSamples(
  paint: ChatBackgroundPaint,
): string[] {
  const samples = [paint.base];
  for (const layer of paint.layers) {
    switch (layer.kind) {
      case "linear":
        samples.push(...layer.stops.map((s) => s.color));
        break;
      case "radial":
        samples.push(
          ...samples.map((s) => mixHex(s, layer.color, layer.alpha)),
        );
        break;
      case "bands":
        samples.push(...layer.colors);
        break;
      case "rules":
        samples.push(
          ...samples.map((s) => mixHex(s, layer.color, layer.alpha)),
        );
        break;
      case "letters":
        samples.push(
          mixHex(paint.base, layer.color, Math.max(...layer.alphas)),
        );
        break;
      case "snow":
        samples.push(
          ...samples.map((s) => mixHex(s, layer.color, layer.alpha)),
        );
        break;
    }
  }
  return samples;
}

/**
 * The brightest pixel a photo can produce once the scrim, in the look's
 * `ground`, is over it.
 */
export function chatBackgroundPhotoWorstPixelOn(ground: string): string {
  return mixHex("#FFFFFF", ground, CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA);
}

/** A built-in a chapter can pick: every one but Plain, which draws nothing. */
export type ChatBackgroundPickedKey = Exclude<
  ChatBackgroundBuiltInKey,
  "plain"
>;

/** What a conversation draws behind its messages, when it is not plain. */
export type ConversationBackground =
  | { kind: "paint"; key: ChatBackgroundPickedKey }
  | { kind: "photo"; url: string };

/**
 * What a conversation in the new look draws behind its messages, from the
 * resolved read (`useChatBackground` in `@repo/hooks`: the channel's own,
 * else the chapter default, Holiday in season, Hanukkah's blue on its
 * dates). `null` is plain: nothing to draw, so the conversation's own
 * surface shows. That is also the answer until the read resolves, for a key
 * this build doesn't know (a newer API), and for a photo with no address.
 * Web's and the phone's new chat both read it.
 */
export function conversationBackgroundOf(
  read: { paint?: string | null; photo_url?: string | null } | undefined,
): ConversationBackground | null {
  const stored = read?.paint ?? "plain";
  if (stored === "photo") {
    return read?.photo_url ? { kind: "photo", url: read.photo_url } : null;
  }
  if (stored === "plain" || !Object.hasOwn(PICKED_PAINTS, stored)) return null;
  return { kind: "paint", key: stored as ChatBackgroundPickedKey };
}
