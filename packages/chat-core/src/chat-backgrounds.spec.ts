import { describe, expect, it } from "vitest";
import { parseHex, relativeLuminance } from "@repo/color";
import { ROLE_COLOR_SURFACES } from "@repo/validation";
import {
  chatBackgroundPaintSamples,
  chatBackgroundPaints,
  chatBackgroundPhotoWorstPixelOn,
  conversationBackgroundOf,
} from "./chat-backgrounds";

/**
 * The legacy look's ground (`signetDarkTokens.color.surface.background`),
 * written out because this package cannot read `@repo/theme`, which reads
 * it.
 */
const LEGACY_GROUND = "#0B0A0D";

/**
 * The pixel colours each built-in produces, so no edit can change what a
 * chapter's picked background looks like without this failing first. Taken
 * from the legacy look's AA guard the day before the paints moved here from
 * `@repo/theme` (#6851), with Holiday and Hanukkah dimmed on purpose on
 * 2026-12-06 so a role's colour stays AA over them (#6971).
 */
const SAMPLES = {
  plain: ["#0B0A0D"],
  "gold-glow": ["#0B0A08", "#2D2612", "#1C180D", "#3B3216"],
  midnight: ["#07080C", "#0F1730", "#0B0F1D", "#07080C"],
  "game-day": [
    "#0E1A10",
    "#0E1A10",
    "#0C170E",
    "#1F2A21",
    "#1F2A21",
    "#1D271F",
  ],
  letters: ["#0C0C0C", "#16150F"],
  holiday: [
    "#07130D",
    "#0E2219",
    "#0A1912",
    "#07130D",
    "#181512",
    "#1E231C",
    "#1B1A16",
    "#181512",
    "#111410",
    "#18221B",
    "#141A14",
    "#111410",
    "#211614",
    "#27231E",
    "#241B18",
    "#211614",
    "#18241E",
    "#1F3129",
    "#1B2923",
    "#18241E",
    "#282523",
    "#2E322C",
    "#2B2A26",
    "#282523",
    "#222421",
    "#28312B",
    "#242A24",
    "#222421",
    "#312624",
    "#36322E",
    "#332B28",
    "#312624",
  ],
  hanukkah: [
    "#060B1A",
    "#0C1734",
    "#091127",
    "#060B1A",
    "#0D1221",
    "#131E3A",
    "#10182D",
    "#0D1221",
    "#0A0F1E",
    "#101B38",
    "#0D152B",
    "#0A0F1E",
    "#111625",
    "#17223D",
    "#141C31",
    "#111625",
    "#171C2A",
    "#1D2742",
    "#1A2236",
    "#171C2A",
    "#1E2331",
    "#242E48",
    "#21283C",
    "#1E2331",
    "#1B202E",
    "#212B46",
    "#1E253A",
    "#1B202E",
    "#222634",
    "#27314B",
    "#242C3F",
    "#222634",
  ],
} as const;

describe("chat backgrounds", () => {
  const paints = chatBackgroundPaints(LEGACY_GROUND);

  it("draws every built-in as it is locked here", () => {
    expect(Object.keys(paints)).toEqual(Object.keys(SAMPLES));
    for (const [key, samples] of Object.entries(SAMPLES)) {
      expect(
        chatBackgroundPaintSamples(paints[key as keyof typeof paints]),
        key,
      ).toEqual(samples);
    }
    expect(chatBackgroundPhotoWorstPixelOn(LEGACY_GROUND)).toBe("#28272A");
  });

  // `isPaintableRoleColor` admits a role colour only if it reads at AA on
  // every role surface, the brightest being `cardHover`. Light text on a
  // pixel no brighter than that measures at least as high, so under this
  // ceiling every colour a role can wear, custom ones too, stays AA as a
  // sender's name over any built-in (#6971). The legacy look's pixels are
  // these (its ground is LEGACY_GROUND); the new look's guard checks its own
  // ground's Plain and photo pixels.
  it("keeps every built-in's brightest pixel at or under cardHover", () => {
    const luminance = (hex: string) => relativeLuminance(parseHex(hex)!);
    const ceiling = luminance(ROLE_COLOR_SURFACES.cardHover);
    for (const key of Object.keys(paints) as (keyof typeof paints)[]) {
      for (const pixel of chatBackgroundPaintSamples(paints[key])) {
        expect(luminance(pixel), `${key} ${pixel}`).toBeLessThanOrEqual(
          ceiling,
        );
      }
    }
    const photo = chatBackgroundPhotoWorstPixelOn(LEGACY_GROUND);
    expect(luminance(photo), `photo ${photo}`).toBeLessThanOrEqual(ceiling);
  });

  it("takes only Plain from the look: its window's colour", () => {
    const other = chatBackgroundPaints("#101010");
    expect(other.plain).toEqual({ base: "#101010", layers: [] });
    for (const key of Object.keys(paints) as (keyof typeof paints)[]) {
      if (key !== "plain") expect(other[key]).toBe(paints[key]);
    }
  });

  it("tints a photo's worst pixel with the look's ground", () => {
    expect(chatBackgroundPhotoWorstPixelOn("#000000")).toBe("#1F1F1F");
  });

  it("writes the letters twice on their tile, inside it", () => {
    const layer = paints.letters.layers[0];
    if (layer?.kind !== "letters") throw new Error("Letters has no letters");
    for (const mark of layer.marks) {
      expect(mark.x).toBeLessThan(layer.width);
      expect(mark.y).toBeLessThanOrEqual(layer.height);
    }
  });
});

describe("conversationBackgroundOf", () => {
  /** `useChatBackground`'s answer, as its `select` hands it on. */
  const read = (paint: string, photo_url: string | null = null) => ({
    background: paint,
    source: "channel",
    photo_url,
    paint,
  });

  it("draws nothing while the read is out, and for plain", () => {
    expect(conversationBackgroundOf(undefined)).toBeNull();
    expect(conversationBackgroundOf(read("plain"))).toBeNull();
  });

  it("draws a picked built-in, Hanukkah's blue too", () => {
    expect(conversationBackgroundOf(read("midnight"))).toEqual({
      kind: "paint",
      key: "midnight",
    });
    expect(conversationBackgroundOf(read("hanukkah"))).toEqual({
      kind: "paint",
      key: "hanukkah",
    });
  });

  it("draws plain for a key this build doesn't know", () => {
    expect(conversationBackgroundOf(read("aurora"))).toBeNull();
    expect(conversationBackgroundOf(read("toString"))).toBeNull();
  });

  it("draws a photo at its address, and plain without one", () => {
    expect(
      conversationBackgroundOf(read("photo", "https://cdn.example/bg.jpg")),
    ).toEqual({ kind: "photo", url: "https://cdn.example/bg.jpg" });
    expect(conversationBackgroundOf(read("photo"))).toBeNull();
  });
});
