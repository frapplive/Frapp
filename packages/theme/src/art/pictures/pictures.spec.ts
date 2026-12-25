import { describe, expect, it } from "vitest";
import { drawArt, type DrawnShape } from "../draw";
import { PICTURES } from "./index";

const every = (shapes: readonly DrawnShape[]): DrawnShape[] =>
  shapes.flatMap((shape) => [shape, ...every(shape.children)]);

describe("the pictures beside a name and on a card", () => {
  it.each(Object.entries(PICTURES))("draws the %s", (name, art) => {
    const { shapes, gradients } = drawArt(art, name, false);
    expect(shapes.length).toBeGreaterThan(0);
    const values = every(shapes).flatMap((shape) =>
      Object.values(shape.attributes),
    );
    // A place or a size that isn't a number is a part nobody sees.
    expect(values.filter((value) => Number.isNaN(value))).toEqual([]);
    expect(values.filter((value) => /NaN|undefined/.test(`${value}`))).toEqual(
      [],
    );
    // One gradient to each shape that wears one.
    expect(
      values.filter((value) => `${value}`.startsWith("url(")),
    ).toHaveLength(gradients.length);
  });
});
