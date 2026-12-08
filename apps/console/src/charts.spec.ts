import { describe, expect, it } from "vitest";

import { barsInline, dayWord, niceTop } from "./http/charts.js";

/**
 * The server pages' chart kit (#6949): each kind drawn from fixed rows, and the rules it
 * holds every page to. Account names here are made up.
 */

const days = (values: number[], from = 1) => values.map((value, index) => ({ day: `2026-12-${String(from + index).padStart(2, "0")}`, value }));

describe("the chart kit", () => {
  it("writes days out and rounds the axis top to 1, 2 or 5 times a power of ten", () => {
    expect(dayWord("2026-12-05")).toBe("Dec 5");
    expect([0, 1, 3, 7, 12, 40, 51, 999].map(niceTop)).toEqual([1, 1, 5, 10, 20, 50, 100, 1000]);
  });

  it("draws a row's small bars", () => {
    const inline = barsInline(days([0, 2]), { word: "tool calls", className: "ubar" });
    expect(inline).toContain('aria-label="2 tool calls over 2 days; most on Dec 2 (2)"');
    expect(inline).toContain('<tr><th scope="row">Dec 2</th><td>2</td></tr>');
  });
});
