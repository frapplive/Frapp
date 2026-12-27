import { describe, expect, it } from "vitest";
import { HOUSE_SEED } from "@repo/chapter-theme/accent-vars";
import { ACCENT_PRESETS } from "./chapter-identity";
import {
  CHAPTER_PROFILE_VIEW_TITLES,
  accentColorName,
  accentSwatchGroups,
  chapterProfileView,
  opensColor,
  chatBackgroundValue,
  customAccentHex,
  storedChapterAccent,
} from "./settings-chapter-profile";

/** Settings › Chapter profile's shared rules (3F4, #7446). */
describe("chapter profile settings", () => {
  it("reads only its own pages from an address", () => {
    expect(chapterProfileView("vocabulary")).toBe("vocabulary");
    expect(chapterProfileView("blocked")).toBeUndefined();
    expect(chapterProfileView(undefined)).toBeUndefined();
    // The color is picked on the page itself, which its address opens it at.
    expect(chapterProfileView("accent")).toBeUndefined();
    expect(opensColor("accent")).toBe(true);
    expect(opensColor("mark")).toBe(false);
    expect(Object.keys(CHAPTER_PROFILE_VIEW_TITLES)).toEqual([
      "mark",
      "background",
      "identity",
      "type",
      "vocabulary",
      "council-officers",
    ]);
  });

  it("offers every preset when the organization is unknown", () => {
    const groups = accentSwatchGroups("Made Up Society");
    expect(groups.organization).toEqual([]);
    expect(groups.more).toEqual(ACCENT_PRESETS);
  });

  it("leaves out a preset the organization already offers", () => {
    const groups = accentSwatchGroups("Phi Gamma Delta");
    expect(groups.organization.length).toBeGreaterThan(0);
    for (const swatch of groups.more) {
      expect(
        groups.organization.some(
          (own) => own.hex.toUpperCase() === swatch.hex.toUpperCase(),
        ),
      ).toBe(false);
    }
  });

  it("reads the stored accent from branding before its mirror", () => {
    expect(
      storedChapterAccent({
        accent_color: "#111111",
        branding: { colors: { accent: "#a6192e" } },
      }),
    ).toBe("#A6192E");
    expect(storedChapterAccent({ accent_color: "#1e4fa3" })).toBe("#1E4FA3");
    expect(storedChapterAccent(undefined)).toBe(HOUSE_SEED);
  });

  it("names an accent by its swatch, else by the color", () => {
    expect(accentColorName("#a6192e", null)).toBe("Crimson");
    expect(accentColorName("#123456", null)).toBe("#123456");
  });

  it("takes a typed color with or without its #", () => {
    expect(customAccentHex("#abc")).toBe("#AABBCC");
    expect(customAccentHex("1e4fa3")).toBe("#1E4FA3");
    expect(customAccentHex("blue")).toBeNull();
    expect(customAccentHex("  ")).toBeNull();
  });

  it("names the chat background, or nothing before it is read", () => {
    expect(chatBackgroundValue("midnight")).toBe("Midnight");
    expect(chatBackgroundValue("photo")).toBe("Photo");
    expect(chatBackgroundValue(undefined)).toBeNull();
  });
});
