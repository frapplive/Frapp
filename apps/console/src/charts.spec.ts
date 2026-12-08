import { describe, expect, it } from "vitest";

import { barsInline, dayWord, meter, niceTop, statTile } from "./http/charts.js";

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

  it("draws a tile with its change, a meter, and a row's small bars", () => {
    expect(statTile({ value: "12", word: "Issues closed", delta: 3 })).toContain('<span class="dl up">+3 vs before</span>');
    expect(statTile({ value: "4 h", word: "Median", delta: 2, better: "down" })).toContain('<span class="dl dn">+2 vs before</span>');
    expect(statTile({ value: "0", word: "Issues closed", delta: 0 })).toContain("No change");
    expect(statTile({ value: "0", word: "Issues closed" })).not.toContain('class="dl');
    expect(meter({ used: 1000, of: 4000, said: "$10 of $40" })).toContain('role="img" aria-label="$10 of $40"');
    expect(meter({ used: 1000, of: 4000, said: "" })).toContain('<rect class="k1" x="0" y="0" width="25.00" height="6"/>');
    expect(meter({ used: 5000, of: 4000, said: "" })).toContain('<rect class="k4" x="0" y="0" width="100.00" height="6"/>');
    const inline = barsInline(days([0, 2]), { word: "tool calls", className: "ubar" });
    expect(inline).toContain('aria-label="2 tool calls over 2 days; most on Dec 2 (2)"');
    expect(inline).toContain('<tr><th scope="row">Dec 2</th><td>2</td></tr>');
  });
});
