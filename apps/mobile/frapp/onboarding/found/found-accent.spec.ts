import { describe, expect, it } from "vitest";
import { accent, color } from "../../theme";
import { previewAccent } from "./found-accent";

/** The colour step's live mark (`mf1`, #6562). */
describe("previewAccent", () => {
  it("fills the mark with the picked colour, its letters whichever reads on it", () => {
    const light = previewAccent("#f2c35b", accent);
    expect(light.primary.toLowerCase()).toBe("#f2c35b");
    expect(light.onPrimary.toLowerCase()).toBe(color.ground.toLowerCase());
    const dark = previewAccent("#1d2a6b", accent);
    expect(dark.primary.toLowerCase()).toBe("#1d2a6b");
    expect(dark.onPrimary.toLowerCase()).toBe(color.text.toLowerCase());
    expect(dark.text).toBe(accent.text);
  });

  it("leaves the colour as it is for one that isn't a colour", () => {
    expect(previewAccent("", accent)).toBe(accent);
    expect(previewAccent("not a colour", accent)).toBe(accent);
  });
});
