import { EMAIL_ACCENT, EMAIL_DARK } from "@repo/validation/email-look";
import { describe, expect, it } from "vitest";
import { accent, color } from "./tokens";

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

  it("draws a chapter with no colour of its own in Frapp's gold", () => {
    expect(EMAIL_ACCENT).toEqual({
      primary: accent.primary,
      onPrimary: accent.onPrimary,
    });
  });
});
