import { describe, expect, it } from "vitest";
import {
  emailReach,
  isApplePrivateRelay,
  isPlaceholderEmail,
} from "./email-reach";

describe("isApplePrivateRelay", () => {
  it("knows Apple's Hide My Email address (#5775)", () => {
    expect(isApplePrivateRelay("k7q2x9mz@privaterelay.appleid.com")).toBe(true);
    expect(isApplePrivateRelay("K7Q2@PrivateRelay.AppleID.com")).toBe(true);
  });

  it("is false for any other address, or none", () => {
    expect(isApplePrivateRelay("jordan@state.edu")).toBe(false);
    expect(isApplePrivateRelay("relay@appleid.com")).toBe(false);
    expect(isApplePrivateRelay(null)).toBe(false);
  });
});

describe("emailReach (#8922)", () => {
  it("tells an address that can be written to from Apple's and a stand-in", () => {
    expect(emailReach("jordan@state.edu")).toBe("ok");
    expect(emailReach("k7q2@privaterelay.appleid.com")).toBe("hidden");
    expect(emailReach("abc@users.invalid")).toBe("none");
    expect(isPlaceholderEmail("abc@USERS.invalid ")).toBe(true);
  });

  it("reads no address, and words that aren't one, as none", () => {
    for (const none of [null, undefined, "", "  ", "jordan", "jordan@"]) {
      expect(emailReach(none)).toBe("none");
    }
  });
});
