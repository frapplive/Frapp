import { EMAIL_DARK, HOUSE_PICTURE } from "@repo/validation/email-look";
import { describe, expect, it } from "vitest";
import { accent, color, house, radius, size, type } from "./tokens";

/**
 * The email's copies of the new look (`@repo/validation/email-look`, #6566)
 * are held to the tokens here, where both can be read: the API can't import
 * this package, so the email carries fixed values, and a token change has
 * to reach them.
 */
describe("email look", () => {
  it("draws the dark email in the app's colours", () => {
    for (const [name, value] of Object.entries(EMAIL_DARK)) {
      expect([name, value]).toEqual([name, color[name as keyof typeof color]]);
    }
  });

  it("draws the house picture at the house tokens' size", () => {
    for (const [name, value] of Object.entries(HOUSE_PICTURE.geometry)) {
      expect([name, value]).toEqual([name, house[name as keyof typeof house]]);
    }
    expect(HOUSE_PICTURE.face).toBe(size.faceSmall);
    expect(HOUSE_PICTURE.tileRadius).toBe(radius.tile);
    expect(HOUSE_PICTURE.captionSize).toBe(type.caption.size);
    expect(HOUSE_PICTURE.bodySize).toBe(type.body.size);
  });

  it("draws the house picture in the house's colours", () => {
    const { accentPrimary, accentOnPrimary, ...rest } = HOUSE_PICTURE.colors;
    for (const [name, value] of Object.entries(rest)) {
      expect([name, value]).toEqual([name, color[name as keyof typeof color]]);
    }
    expect(accentPrimary).toBe(accent.primary);
    expect(accentOnPrimary).toBe(accent.onPrimary);
  });
});
