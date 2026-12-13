import { describe, expect, it } from "vitest";
import {
  chatBackgroundCss,
  chatBackgroundSnowTile,
} from "./chat-background-css";
import {
  chatBackgroundPaints,
  type ChatBackgroundLayer,
} from "./chat-backgrounds";

/** Any ground; only Plain reads it. */
const PAINTS = chatBackgroundPaints("#0B0A0D");

const snowOf = (layers: readonly ChatBackgroundLayer[]) =>
  layers.find(
    (layer): layer is Extract<ChatBackgroundLayer, { kind: "snow" }> =>
      layer.kind === "snow",
  )!;

describe("chatBackgroundCss", () => {
  it("draws Plain as its base alone", () => {
    expect(chatBackgroundCss(PAINTS.plain, "AB")).toEqual({
      backgroundColor: "#0B0A0D",
      backgroundImage: undefined,
      backgroundSize: undefined,
    });
  });

  it("stacks the layers top first, as CSS reads them", () => {
    const css = chatBackgroundCss(PAINTS["gold-glow"], "");
    const images = css.backgroundImage!.split(/, (?=(?:radial|linear))/);
    expect(images).toHaveLength(PAINTS["gold-glow"].layers.length);
    // The last layer the paint names is the first image CSS draws.
    const last = PAINTS["gold-glow"].layers.at(-1)!;
    expect(images[0]!.startsWith(`${last.kind}-gradient`)).toBe(true);
  });

  it("writes the chapter's letters twice on Letters' tile, and none while they are unknown", () => {
    expect(chatBackgroundCss(PAINTS.letters, "").backgroundImage).toBe(
      undefined,
    );
    const css = chatBackgroundCss(PAINTS.letters, "ΑΒ");
    const svg = decodeURIComponent(css.backgroundImage!);
    expect(svg.match(/>ΑΒ<\/text>/g)).toHaveLength(2);
    expect(svg).toContain('x="10" y="40"');
    expect(svg).toContain('x="85" y="88"');
    expect(svg).toContain('font-family="Georgia,serif"');
    expect(css.backgroundSize).toBe("150px 96px");
  });

  it("keeps markup out of the letters", () => {
    const svg = decodeURIComponent(
      chatBackgroundCss(PAINTS.letters, `<b>"A&B'`).backgroundImage!,
    );
    expect(svg).toContain(">bAB</text>");
  });

  it("leaves Holiday's snow out for a conversation, which moves it itself", () => {
    const still = chatBackgroundCss(PAINTS.holiday, "");
    const moving = chatBackgroundCss(PAINTS.holiday, "", { snow: false });
    const tile = chatBackgroundSnowTile(snowOf(PAINTS.holiday.layers));
    expect(still.backgroundImage!.startsWith(tile)).toBe(true);
    expect(moving.backgroundImage).not.toContain(tile);
    expect(still.backgroundSize!.startsWith("160px 160px")).toBe(true);
  });
});

describe("chatBackgroundSnowTile", () => {
  it("draws every flake on one tile", () => {
    const layer = snowOf(PAINTS.holiday.layers);
    const svg = decodeURIComponent(chatBackgroundSnowTile(layer));
    expect(svg.match(/<circle /g)).toHaveLength(layer.flakes.length);
    expect(svg).toContain(`width="${layer.tile}"`);
  });
});
