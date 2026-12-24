import { describe, expect, it } from "vitest";

import { dayWord, daysFact } from "./http/charts.js";

/**
 * The server pages' chart kit (#6949): each kind drawn from fixed rows, and the rules it
 * holds every page to. Account names here are made up.
 */

const days = (values: number[], from = 1) => values.map((value, index) => ({ day: `2026-12-${String(from + index).padStart(2, "0")}`, value }));

describe("the chart kit", () => {
  it("writes days out", () => {
    expect(dayWord("2026-12-05")).toBe("Dec 5");
  });

  it("says a row's small bars in one sentence (an account's tool calls on Starting agents)", () => {
    expect(daysFact(days([0, 2]), "tool calls")).toBe("2 tool calls over 2 days; most on Dec 2 (2)");
    expect(daysFact(days([0, 0]), "tool calls")).toBe("No tool calls over 2 days");
  });
});
