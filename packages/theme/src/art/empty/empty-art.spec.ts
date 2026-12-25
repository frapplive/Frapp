import { describe, expect, it } from "vitest";
import { drawArt, type DrawnShape } from "../draw";
import { EMPTY_ART, type EmptyArtName } from "./index";
import { paint } from "../paint";
import type { Art } from "../shapes";

/** The empty screens' pictures (#9088): what every drawing has to hold. */
const names = Object.keys(EMPTY_ART) as EmptyArtName[];

/** How many + a layer carries. */
const pluses = (art: Art | undefined): number =>
  (art ?? []).reduce(
    (count, node) =>
      count +
      ("shape" in node
        ? (node.plus ? 1 : 0) + pluses(node.children)
        : pluses(node)),
    0,
  );
const flat = (shapes: readonly DrawnShape[]): DrawnShape[] =>
  shapes.flatMap((shape) => [shape, ...flat(shape.children)]);

describe.each(names)("the %s picture", (name) => {
  const art = EMPTY_ART[name];

  it("holds at most one +, in the piece that is missing", () => {
    expect(pluses(art.back)).toBe(0);
    expect(pluses(art.front)).toBe(0);
    expect(pluses(art.piece)).toBeLessThanOrEqual(1);
  });

  it("points every gradient a shape wears at one it brings, under its own name", () => {
    for (const layer of [art.back, art.piece, art.front]) {
      if (!layer) continue;
      const drawn = drawArt(layer, "here", true);
      const ids = drawn.gradients.map((gradient) => gradient.id);
      expect(new Set(ids).size).toBe(ids.length);
      const worn = flat(drawn.shapes)
        .map((shape) => String(shape.attributes.fill ?? ""))
        .filter((fill) => fill.startsWith("url("));
      expect(worn.sort()).toEqual(ids.map((id) => `url(#${id})`).sort());
      expect(ids.every((id) => id.startsWith("here-"))).toBe(true);
    }
  });
});

it("leaves the + out for someone who can't add it, and nothing else", () => {
  const { piece } = EMPTY_ART.polaroids;
  if (!piece) throw new Error("the polaroids have a missing one");
  const whole = flat(drawArt(piece, "a", true).shapes);
  const without = flat(drawArt(piece, "a", false).shapes);
  // The +: a group of its disc and its cross.
  expect(without).toHaveLength(whole.length - 3);
  // The gold outline stays.
  expect(without.some((shape) => shape.attributes.stroke === paint.gold)).toBe(
    true,
  );
});
