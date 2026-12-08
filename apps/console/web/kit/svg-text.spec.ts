import { describe, expect, it } from "vitest";

import { fit, fitCount, tipWidth } from "./svg-text.js";

const REASON = "Ended without a pull request: Its pull request closed, not merged";

describe("chart text", () => {
  it("cuts words that would run past their room, and leaves short ones", () => {
    expect(fit("Approved", 100)).toBe("Approved");
    expect(fit(REASON, 100)).toBe("Ended without…");
  });

  it("cuts a tooltip line's words but never its number", () => {
    // A phone's tooltip: 302px wide, 282px of room.
    const line = fitCount(REASON, 12, 282);
    expect(line).toMatch(/… 12$/);
    expect(line.length * 6.8).toBeLessThanOrEqual(282);
    expect(fitCount("Building", 2, 282)).toBe("Building 2");
  });

  it("sizes a tooltip to its longest line, within the drawing", () => {
    expect(tipWidth(["Built 7"], 640)).toBe(120);
    expect(tipWidth([REASON], 640)).toBe(Math.ceil(REASON.length * 6.8) + 20);
    expect(tipWidth([REASON], 310)).toBe(302);
  });
});
