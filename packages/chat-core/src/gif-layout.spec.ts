import { describe, expect, it } from "vitest";
import { gifColumns, gifTileHeight } from "./gif-layout";

const gif = (id: string, width: number, height: number) => ({
  id,
  preview: { width, height },
});
const bounds = { min: 52, max: 198, gap: 8 };

describe("the GIF picker's columns (#6995)", () => {
  it("holds a tile between its bounds at its own shape", () => {
    expect(gifTileHeight(gif("wide", 400, 10), 180, bounds)).toBe(52);
    expect(gifTileHeight(gif("tall", 10, 400), 180, bounds)).toBe(198);
    expect(gifTileHeight(gif("square", 100, 100), 180, bounds)).toBe(180);
    // A preview with no width doesn't divide by zero.
    expect(gifTileHeight(gif("odd", 0, 10), 10, bounds)).toBe(100);
  });

  it("puts each GIF in the shorter column, so the two stay level", () => {
    const columns = gifColumns(
      [gif("tall", 10, 400), gif("one", 1, 1), gif("two", 1, 1), gif("three", 1, 1)],
      120,
      bounds,
    );
    expect(columns.map((column) => column.map((g) => g.id))).toEqual([
      ["tall", "three"],
      ["one", "two"],
    ]);
  });
});
