import { HOUSE_MARK_INKS } from "@repo/validation/house";
import { describe, expect, it } from "vitest";
import { accent, color } from "../theme";
import { previewAccent } from "./picked-accent";

/** The colour step's live mark (`mf1`, #6562). */
describe("previewAccent", () => {
  it("fills the mark with the picked colour, its letters whichever reads on it", () => {
    const light = previewAccent("#f2c35b", accent);
    expect(light.primary.toLowerCase()).toBe("#f2c35b");
    expect(light.onPrimary).toBe(HOUSE_MARK_INKS.dark);
    const dark = previewAccent("#1d2a6b", accent);
    expect(dark.primary.toLowerCase()).toBe("#1d2a6b");
    expect(dark.onPrimary.toLowerCase()).toBe(color.text.toLowerCase());
    expect(dark.text).toBe(accent.text);
  });

  it("inks the letters with whichever contrasts more, as web does", () => {
    // A mid grey the ground passes 3:1 on, but the text reads better on.
    const grey = previewAccent("#6a6a6a", accent);
    expect(grey.onPrimary.toLowerCase()).toBe(color.text.toLowerCase());
  });

  it("letters the mark in the theme's own two inks", () => {
    expect(HOUSE_MARK_INKS).toEqual({
      light: color.text,
      dark: accent.onPrimary,
    });
  });

  it("leaves the colour as it is for one that isn't a colour", () => {
    expect(previewAccent("", accent)).toBe(accent);
    expect(previewAccent("not a colour", accent)).toBe(accent);
  });
});
